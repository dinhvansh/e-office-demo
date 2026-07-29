import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("OPTIONAL LT mode accepts Compose empty TSA values", () => {
  const result = spawnSync(process.execPath, ["-e", "require('./.test-dist/src/config/env.js')"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PADES_LT_ENRICHMENT_MODE: "OPTIONAL",
      PADES_TARGET_LEVEL: "B",
      PADES_TSA_URL: "",
      PADES_TSA_POLICY_OID: "",
      PADES_TRUSTSTORE_PATH: "",
    },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
});
