-- Install as the owner of a dedicated private schema, in a single transaction.
-- Grant the internal n8n role USAGE on the schema and EXECUTE on admit(jsonb) only.
CREATE SCHEMA IF NOT EXISTS hrb_n8n_guard;
REVOKE ALL ON SCHEMA hrb_n8n_guard FROM PUBLIC;

CREATE TABLE IF NOT EXISTS hrb_n8n_guard.admissions (
    tenant_id text NOT NULL,
    action text NOT NULL,
    operation_id text NOT NULL,
    accepted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (tenant_id, action, operation_id)
);

CREATE TABLE IF NOT EXISTS hrb_n8n_guard.daily (
    tenant_id text NOT NULL,
    local_day date NOT NULL,
    total integer NOT NULL CHECK (total > 0),
    PRIMARY KEY (tenant_id, local_day)
);

-- Only a trusted, authenticated upstream may provide scope and operation IDs.
-- One statement commits the whole batch. Lock keys in a consistent order.
CREATE OR REPLACE FUNCTION hrb_n8n_guard.admit(batch jsonb)
RETURNS TABLE (idx integer, status text, daily_count integer, over_limit boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $guard$
WITH input_rows AS (
    SELECT (pos - 1)::integer AS i, v->>'tenant_id' AS tenant_id,
           v->>'action' AS action, v->>'operation_id' AS operation_id,
           jsonb_typeof(v->'tenant_id') = 'string'
           AND jsonb_typeof(v->'action') = 'string'
           AND jsonb_typeof(v->'operation_id') = 'string' AS typed
    FROM jsonb_array_elements(batch) WITH ORDINALITY AS items(v, pos)
), valid AS (
    SELECT * FROM input_rows
    WHERE typed AND octet_length(tenant_id) BETWEEN 1 AND 256
        AND octet_length(action) BETWEEN 1 AND 256
        AND octet_length(operation_id) BETWEEN 1 AND 512
        AND tenant_id ~ '[^[:space:]]' AND action ~ '[^[:space:]]'
        AND operation_id ~ '[^[:space:]]'
), first_occurrence AS (
    SELECT tenant_id, action, operation_id, min(i) AS i
    FROM valid GROUP BY tenant_id, action, operation_id
), won AS (
    INSERT INTO hrb_n8n_guard.admissions (tenant_id, action, operation_id)
    SELECT tenant_id, action, operation_id FROM first_occurrence
    ORDER BY tenant_id, action, operation_id
    ON CONFLICT (tenant_id, action, operation_id) DO NOTHING
    RETURNING tenant_id, action, operation_id
), totals AS (
    INSERT INTO hrb_n8n_guard.daily AS d (tenant_id, local_day, total)
    SELECT tenant_id, (statement_timestamp() AT TIME ZONE 'Asia/Riyadh')::date,
           count(*)::integer
    FROM won GROUP BY tenant_id ORDER BY tenant_id
    ON CONFLICT (tenant_id, local_day) DO UPDATE SET total = d.total + EXCLUDED.total
    RETURNING tenant_id, total
), receipts AS (
    SELECT f.i, (t.total + 1::bigint - row_number() OVER (
        PARTITION BY w.tenant_id ORDER BY f.i DESC
    ))::integer AS n
    FROM won w JOIN first_occurrence f USING (tenant_id, action, operation_id)
    JOIN totals t USING (tenant_id)
)
SELECT r.i, CASE WHEN a.n IS NOT NULL THEN 'accepted'
                 WHEN v.i IS NULL THEN 'needs_identity' ELSE 'duplicate' END,
       a.n, coalesce(a.n > 250, false)
FROM input_rows r LEFT JOIN valid v USING (i) LEFT JOIN receipts a USING (i)
ORDER BY r.i
$guard$;
REVOKE ALL ON FUNCTION hrb_n8n_guard.admit(jsonb) FROM PUBLIC;
