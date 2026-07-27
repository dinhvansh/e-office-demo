ALTER TABLE "signers"
ADD CONSTRAINT "signers_signing_method_check"
CHECK ("signing_method" IS NULL OR "signing_method" IN ('electronic', 'usb_token'));
