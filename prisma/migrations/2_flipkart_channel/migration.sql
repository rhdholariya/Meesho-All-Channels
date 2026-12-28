-- Flipkart seller IDs are hexadecimal, for example 79d12fe82de943fb, while Meesho supplier
-- IDs are numbers. Each platform keeps its own shape, so neither can take the other's.

ALTER TABLE "Business" DROP CONSTRAINT "Business_supplier_valid";

ALTER TABLE "Business"
  ADD CONSTRAINT "Business_supplier_valid" CHECK (
    "supplierId" IS NULL
    OR ("platform" = 'MEESHO' AND "supplierId" ~ '^\d{1,15}$')
    OR ("platform" = 'FLIPKART' AND "supplierId" ~ '^[A-Za-z0-9]{6,32}$')
  );
