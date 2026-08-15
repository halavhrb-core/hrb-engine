-- Structured shipment details accepted by the API must survive persistence.
-- Additive only: legacy origin/destination/value columns remain for compatibility.
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS origin_city VARCHAR(100);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS origin_address TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS origin_lat NUMERIC(9,6);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS origin_lng NUMERIC(9,6);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_city VARCHAR(100);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_address TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_lat NUMERIC(9,6);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination_lng NUMERIC(9,6);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS cargo_description TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS pieces_count INTEGER;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS price NUMERIC(12,2);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='shipments_pieces_count_nonnegative') THEN
    ALTER TABLE shipments ADD CONSTRAINT shipments_pieces_count_nonnegative CHECK (pieces_count IS NULL OR pieces_count >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='shipments_price_nonnegative') THEN
    ALTER TABLE shipments ADD CONSTRAINT shipments_price_nonnegative CHECK (price IS NULL OR price >= 0);
  END IF;
END $$;
