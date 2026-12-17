import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

test("DOCX preview and generated artifacts expose an explicit non-official purpose", () => {
  const backendRoot = path.resolve(__dirname, "..", "..");
  const controller = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/dynamicFormsAdmin.controller.ts"), "utf8");
  const templatePreview = controller.slice(controller.indexOf("async previewDocumentTemplateVersion"), controller.indexOf("async generateFormDraftFromTemplate"));
  const artifact = controller.slice(controller.indexOf("async formInstanceGenerationArtifact"), controller.indexOf("async retryFormInstanceGeneration"));
  assert.match(templatePreview, /Cache-Control", "no-store"/);
  assert.match(templatePreview, /X-Artifact-Purpose", "PREVIEW"/);
  assert.match(artifact, /data\.purpose === "PREVIEW"/);
  assert.match(artifact, /X-Artifact-Purpose", "OFFICIAL"/);
});
