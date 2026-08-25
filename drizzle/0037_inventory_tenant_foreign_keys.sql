-- 0037: Make inventory/customer foreign keys tenant-aware.
--
-- The former single-column keys proved that a referenced numeric id existed,
-- but did not prove that it belonged to the same tenant. This migration refuses
-- to proceed if historical cross-tenant references exist, then installs
-- composite keys that make the isolation invariant a database property.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM inventory_items item
    JOIN warehouses warehouse ON warehouse.id = item.warehouse_id
    WHERE item.warehouse_id IS NOT NULL
      AND item.tenant_id <> warehouse.tenant_id
  ) THEN
    RAISE EXCEPTION 'CROSS_TENANT_INVENTORY_WAREHOUSE_REFERENCE';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM inventory_movements movement
    JOIN inventory_items item ON item.id = movement.item_id
    WHERE movement.tenant_id <> item.tenant_id
  ) THEN
    RAISE EXCEPTION 'CROSS_TENANT_INVENTORY_MOVEMENT_REFERENCE';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM shipments shipment
    JOIN customers customer ON customer.id = shipment.customerid
    WHERE shipment.customerid IS NOT NULL
      AND shipment.tenant_id <> customer.tenant_id
  ) THEN
    RAISE EXCEPTION 'CROSS_TENANT_SHIPMENT_CUSTOMER_REFERENCE';
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS warehouses_tenant_id_id_uq
  ON warehouses (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_items_tenant_id_id_uq
  ON inventory_items (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS customers_tenant_id_id_uq
  ON customers (tenant_id, id);

-- Remove the old id-only references before installing their tenant-aware
-- replacements. Both historical Drizzle and hand-written migrations are
-- supported because they generated different default constraint names.
ALTER TABLE inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_warehouse_id_fkey;
ALTER TABLE inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_warehouse_id_warehouses_id_fk;
ALTER TABLE inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_item_id_fkey;
ALTER TABLE inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_item_id_inventory_items_id_fk;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_tenant_warehouse_fk') THEN
    ALTER TABLE inventory_items
      ADD CONSTRAINT inventory_items_tenant_warehouse_fk
      FOREIGN KEY (tenant_id, warehouse_id)
      REFERENCES warehouses (tenant_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_movements_tenant_item_fk') THEN
    ALTER TABLE inventory_movements
      ADD CONSTRAINT inventory_movements_tenant_item_fk
      FOREIGN KEY (tenant_id, item_id)
      REFERENCES inventory_items (tenant_id, id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shipments_tenant_customer_fk') THEN
    ALTER TABLE shipments
      ADD CONSTRAINT shipments_tenant_customer_fk
      FOREIGN KEY (tenant_id, customerid)
      REFERENCES customers (tenant_id, id)
      ON DELETE RESTRICT;
  END IF;
END
$$;

COMMIT;
