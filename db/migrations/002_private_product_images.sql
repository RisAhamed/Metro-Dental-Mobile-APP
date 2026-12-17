-- Store private shop image object keys. Existing image_url values remain readable for compatibility.
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_key VARCHAR(500);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS image_key VARCHAR(500);
