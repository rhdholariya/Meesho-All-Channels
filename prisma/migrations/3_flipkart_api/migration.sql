-- Credentials for the Flipkart Seller API, made at Manage Profile > Developer Access.
-- Flipkart approves an access by phone or email before it works, so a key can sit unusable
-- for days after it is created; the status column records what the last call made of it.

ALTER TABLE "Business"
  ADD COLUMN "flipkartApiKey"          TEXT,
  ADD COLUMN "flipkartApiSecret"       TEXT,
  ADD COLUMN "flipkartAccessToken"     TEXT,
  ADD COLUMN "flipkartTokenExpiresAt"  TIMESTAMP(3),
  ADD COLUMN "flipkartAutoSyncEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "flipkartLastSyncAt"      TIMESTAMP(3),
  ADD COLUMN "flipkartApiStatus"       TEXT NOT NULL DEFAULT 'NOT_CONNECTED',
  ADD COLUMN "flipkartApiMessage"      TEXT;

ALTER TABLE "Business"
  ADD CONSTRAINT "Business_flipkart_api_status_valid"
    CHECK ("flipkartApiStatus" IN ('NOT_CONNECTED','PENDING_APPROVAL','ACTIVE','ERROR')),
  -- Only a Flipkart business can hold Flipkart credentials.
  ADD CONSTRAINT "Business_flipkart_api_platform" CHECK (
    "platform" = 'FLIPKART' OR ("flipkartApiKey" IS NULL AND "flipkartApiSecret" IS NULL)
  );
