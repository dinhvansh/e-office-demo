import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { archiveService } from "../src/modules/archive/archive.service";

test("archive projections never load storage or signer credentials", async (t) => {
  const original = { findMany: prisma.documents.findMany, findFirst: prisma.documents.findFirst };
  t.after(() => { Object.assign(prisma.documents, original); });
  const list = t.mock.fn(async (_query: import("@prisma/client").Prisma.documentsFindManyArgs) => []);
  const detail = t.mock.fn(async (_query: import("@prisma/client").Prisma.documentsFindFirstArgs) => null);
  Object.assign(prisma.documents, { findMany: list, findFirst: detail });
  await archiveService.list(2);
  await assert.rejects(archiveService.get(2, 7), { code: "ARCHIVE_NOT_FOUND" });
  for (const call of [list.mock.calls[0], detail.mock.calls[0]]) {
    const query = call.arguments[0];
    assert.equal(query.where.tenant_id, 2);
    assert.equal(query.where.status, "archived");
    assert.equal(query.select.title, true);
    for (const key of ["file_path", "signed_file_path", "hash", "artifact_metadata"]) {
      assert.equal(key in query.select, false);
    }
  }
  const request = detail.mock.calls[0].arguments[0].select.sign_request;
  assert.ok(request && typeof request === "object");
  const signers = request.select.signers;
  assert.ok(signers && typeof signers === "object");
  const signer = signers.select;
  assert.equal(signer.signed_at, true);
  for (const key of ["otp", "otp_hash", "otp_code", "signing_token", "signature_data", "ip_address", "user_agent"]) {
    assert.equal(key in signer, false);
  }
});
