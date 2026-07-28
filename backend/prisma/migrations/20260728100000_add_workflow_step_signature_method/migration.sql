ALTER TABLE "workflow_steps"
ADD COLUMN "signature_method" TEXT NOT NULL DEFAULT 'electronic';

ALTER TABLE "workflow_steps"
ADD CONSTRAINT "workflow_steps_signature_method_check"
CHECK ("signature_method" IN ('electronic', 'usb_token'));
