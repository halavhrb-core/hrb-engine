-- Apply after drizzle/0067_owner_maintenance.sql. Only the event log is new.
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS hrb_order_tenant_key ON public.factory_maintenance_work_orders(tenant_id,id);
CREATE TABLE IF NOT EXISTS public.hrb_maintenance_events(
  tenant_id varchar(64) NOT NULL,
  request_id text NOT NULL,
  order_id uuid NOT NULL,
  actor_id integer NOT NULL,
  status text NOT NULL CHECK(status IN ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  digest char(64) NOT NULL CHECK(digest~'^[a-f0-9]{64}$'),
  details jsonb NOT NULL,
  PRIMARY KEY(tenant_id,request_id),
  UNIQUE(tenant_id,order_id,status),
  FOREIGN KEY(tenant_id,order_id) REFERENCES public.factory_maintenance_work_orders(tenant_id,id)
);
ALTER TABLE public.hrb_maintenance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hrb_maintenance_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scoped_events ON public.hrb_maintenance_events;
CREATE POLICY scoped_events ON public.hrb_maintenance_events
  USING(tenant_id=current_setting('hrb.maintenance_tenant',true))
  WITH CHECK(tenant_id=current_setting('hrb.maintenance_tenant',true));
REVOKE ALL ON public.hrb_maintenance_events FROM PUBLIC;
COMMIT;
