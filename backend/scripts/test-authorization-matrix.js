const assert = require("node:assert/strict");
const axios = require("axios");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env"), override: false });
dotenv.config({ path: path.resolve(__dirname, "../../.env.compose"), override: false });
if (process.env.E2E_USE_LOCAL_DB === "1" && process.env.DATABASE_URL && process.env.DATABASE_URL.includes("@db:")) {
  process.env.DATABASE_URL = process.env.DATABASE_URL.replace("@db:", "@localhost:");
}

const prisma = new PrismaClient();
const API_BASE = process.env.E2E_API_BASE || "http://localhost:4000/api/v1";
const PASSWORD = process.env.E2E_ROLE_PASSWORD;
if (!PASSWORD) {
  throw new Error("E2E_ROLE_PASSWORD is required; this test must not use a shared default password");
}

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required to issue isolated E2E test tokens");
}

async function issueAccessToken(email) {
  const user = await prisma.users.findUnique({ where: { email } });
  if (!user) throw new Error(`User not found for token issuance: ${email}`);
  return jwt.sign(
    { sub: user.id.toString(), tenantId: user.tenant_id, role: user.role ?? null },
    JWT_SECRET,
    { expiresIn: "15m" }
  );
}

async function ensureRoleUser(tenantId, roleName, email, displayRole) {
  const role = await prisma.roles.findFirst({
    where: { tenant_id: tenantId, name: roleName },
  });
  if (!role) {
    throw new Error(`Role ${roleName} not found`);
  }

  const hash = bcrypt.hashSync(PASSWORD, 10);
  const user = await prisma.users.upsert({
    where: { email },
    update: {
      tenant_id: tenantId,
      password_hash: hash,
      role: displayRole,
      status: "active",
    },
    create: {
      tenant_id: tenantId,
      email,
      password_hash: hash,
      role: displayRole,
      status: "active",
      full_name: `${roleName} E2E`,
    },
  });

  // Ensure test user has only the target role for deterministic authorization checks
  await prisma.user_roles.deleteMany({ where: { user_id: user.id } });
  await prisma.user_roles.create({
    data: {
      user_id: user.id,
      role_id: role.id,
    },
  });

  return user;
}

async function ensureTenantAdmin(tenantName, email) {
  const tenant = await prisma.tenants.create({
    data: {
      name: tenantName,
      domain: `${tenantName.toLowerCase().replace(/\s+/g, '-')}.local`,
      plan: "saas-starter",
      status: "active",
    },
  });

  let adminRole = await prisma.roles.findFirst({
    where: { tenant_id: tenant.id, name: "Admin" },
  });
  if (!adminRole) {
    adminRole = await prisma.roles.create({
      data: {
        tenant_id: tenant.id,
        name: "Admin",
        description: "Cross-tenant isolation test administrator",
        is_system: true,
      },
    });
  }

  const permissions = await prisma.permissions.findMany({ select: { id: true } });
  await prisma.role_permissions.createMany({
    data: permissions.map((permission) => ({ role_id: adminRole.id, permission_id: permission.id })),
    skipDuplicates: true,
  });

  const hash = bcrypt.hashSync(PASSWORD, 10);
  const user = await prisma.users.upsert({
    where: { email },
    update: {
      tenant_id: tenant.id,
      password_hash: hash,
      role: "admin",
      status: "active",
    },
    create: {
      tenant_id: tenant.id,
      email,
      password_hash: hash,
      role: "admin",
      status: "active",
      full_name: "Cross Tenant Admin",
    },
  });

  await prisma.user_roles.deleteMany({ where: { user_id: user.id } });
  await prisma.user_roles.create({
    data: {
      user_id: user.id,
      role_id: adminRole.id,
    },
  });

  return { tenant, user };
}

async function run() {
  try {
    console.log("== Authorization Matrix Regression ==");
    const tenant = await prisma.tenants.findFirst({ where: { domain: "acme.local" } });
    if (!tenant) {
      throw new Error("Tenant not found");
    }

    await ensureRoleUser(tenant.id, "Admin", "admin.matrix@acme.local", "admin");
    await ensureRoleUser(tenant.id, "User", "user.matrix@acme.local", "user");
    await ensureRoleUser(tenant.id, "Viewer", "viewer.matrix@acme.local", "viewer");

    const adminToken = await issueAccessToken("admin.matrix@acme.local");
    const userToken = await issueAccessToken("user.matrix@acme.local");
    const viewerToken = await issueAccessToken("viewer.matrix@acme.local");

    // Prepare existing resources for update/delete permission checks
    const deptCode = `SEC${Date.now()}`.slice(-6);
    const createdDept = await axios.post(
      `${API_BASE}/departments`,
      { code: deptCode, name: `Security Dept ${deptCode}` },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const departmentId = createdDept.data?.data?.id;

    const createdPosition = await axios.post(
      `${API_BASE}/positions`,
      { code: `POS${Date.now()}`.slice(-6), name: "Security Position", level: 1 },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const positionId = createdPosition.data?.data?.position?.id;

    const createdDocType = await axios.post(
      `${API_BASE}/document-types`,
      { code: `DT${Date.now()}`.slice(-6), name: "Security Doc Type" },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const documentTypeId = createdDocType.data?.data?.id;

    const createdExternalOrg = await axios.post(
      `${API_BASE}/external-orgs`,
      { name: `Security Partner ${Date.now()}`, code: `ORG${Date.now()}`.slice(-10), email: `matrix-${Date.now()}@example.test` },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const externalOrgId = createdExternalOrg.data?.data?.id;

    const crossTenantDoc = await axios.post(
      `${API_BASE}/documents`,
      {
        file_name: `cross-tenant-${Date.now()}.txt`,
        file_base64: Buffer.from("cross tenant isolation doc").toString("base64"),
        mime_type: "text/plain",
      },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const crossTenantDocumentId = crossTenantDoc.data?.data?.document?.id;

    const foreignVersion = await prisma.document_versions.create({
      data: { document_id: crossTenantDocumentId, version_no: 999999, file_path: `matrix/${crossTenantDocumentId}/v999999.txt` },
    });
    const foreignAttachment = await prisma.document_attachments.create({
      data: { document_id: crossTenantDocumentId, file_name: "foreign-attachment.txt", file_path: `matrix/${crossTenantDocumentId}/attachment.txt`, file_type: "text/plain" },
    });
    const foreignSignRequest = await prisma.sign_requests.create({
      data: { tenant_id: tenant.id, document_id: crossTenantDocumentId, title: "Cross-tenant matrix request", status: "draft" },
    });
    const foreignSigner = await prisma.signers.create({
      data: { sign_request_id: foreignSignRequest.id, email: "foreign-signer@example.test", name: "Foreign Signer", status: "pending", signing_order: 1 },
    });
    const foreignWorkflow = await prisma.workflows.create({
      data: { tenant_id: tenant.id, name: `Cross-tenant matrix workflow ${Date.now()}`, description: "original" },
    });

    const { user: crossTenantUser } = await ensureTenantAdmin(
      `Matrix Tenant ${Date.now()}`,
      `viewer.cross.${Date.now()}@acme.local`
    );
    const crossTenantToken = jwt.sign(
      { sub: crossTenantUser.id.toString(), tenantId: crossTenantUser.tenant_id, role: crossTenantUser.role ?? null },
      process.env.JWT_SECRET || "replace-me-jwt-secret-with-32-chars-minimum",
      { expiresIn: "15m" }
    );

    // Exercise the same file before and after revoking only DOWNLOAD.
    const fixture = await prisma.documents.findFirstOrThrow({
      where: { id: crossTenantDocumentId, tenant_id: tenant.id },
      select: { status: true, visibility_scope: true, confidential_level: true, document_type_id: true },
    });
    const policyKey = { tenant_id: tenant.id, setting_key: `doc_type_policy:${documentTypeId}` };
    const originalPolicy = await prisma.tenant_settings.findFirst({ where: policyKey });
    const policy = { advanced_policies: [{
      name: "Restricted download", is_active: true, effect: "DENY",
      condition_json: { security_level: "confidential" }, permission_json: { permissions: ["DOWNLOAD"] },
    }] };
    const request = async (path, expected, token = viewerToken, data) => {
      const response = await axios({
        url: API_BASE + "/documents" + path, method: data ? "POST" : "GET", data,
        headers: { Authorization: "Bearer " + token }, validateStatus: () => true,
      });
      assert.equal(response.status, expected, "Unexpected HTTP status for documents" + path);
      return response.data;
    };
    const prefix = "/" + crossTenantDocumentId;
    const where = { id: crossTenantDocumentId, tenant_id: tenant.id };
    try {
      await prisma.documents.updateMany({ where, data: {
        document_type_id: documentTypeId, status: "active", visibility_scope: "company", confidential_level: "confidential",
      } });
      await request("", 403, viewerToken, { file_name: "viewer.txt", file_base64: "dGVzdA==", mime_type: "text/plain" });
      await request(prefix + "/download", 403, crossTenantToken);
      assert.equal(await request(prefix + "/download", 200), "cross tenant isolation doc");
      await prisma.tenant_settings.upsert({
        where: { tenant_id_setting_key: policyKey }, create: { ...policyKey, setting_value: policy }, update: { setting_value: policy },
      });
      assert.equal(await request(prefix + "/view", 200), "cross tenant isolation doc");
      const list = await request("?page=1&limit=10&current_only=true&document_type_id=" + documentTypeId, 200);
      assert.equal(list.data.documents.find(item => item.id === crossTenantDocumentId)?.can_download, false);
      for (const path of ["/download", "/download-signed", "/dossier/download", "/attachments/" + foreignAttachment.id + "/download"]) {
        const denied = await request(prefix + path, 403);
        assert.equal(denied.code, "DOCUMENT_ACCESS_DENIED");
      }
      console.log("PASS document library create, view, download revocation and tenant isolation");
    } finally {
      if (originalPolicy) {
        await prisma.tenant_settings.update({ where: { id: originalPolicy.id }, data: { setting_value: originalPolicy.setting_value } });
      } else {
        await prisma.tenant_settings.deleteMany({ where: policyKey });
      }
      await prisma.documents.updateMany({ where, data: fixture });
    }

    const cases = [
      {
        name: "Admin can create department",
        fn: () =>
          axios.post(
            `${API_BASE}/departments`,
            { code: `QA${Date.now()}`.slice(-4), name: "QA Dept" },
            { headers: { Authorization: `Bearer ${adminToken}` } }
          ),
        expectOk: true,
      },
      {
        name: "Viewer cannot create document",
        fn: () =>
          axios.post(
            `${API_BASE}/documents`,
            {
              file_name: `viewer-${Date.now()}.txt`,
              file_base64: Buffer.from("viewer should fail").toString("base64"),
              mime_type: "text/plain",
            },
            { headers: { Authorization: `Bearer ${viewerToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "User can create document",
        fn: () =>
          axios.post(
            `${API_BASE}/documents`,
            {
              file_name: `user-${Date.now()}.txt`,
              file_base64: Buffer.from("user can create").toString("base64"),
              mime_type: "text/plain",
            },
            { headers: { Authorization: `Bearer ${userToken}` } }
          ),
        expectOk: true,
      },
      {
        name: "Viewer can read documents list",
        fn: () =>
          axios.get(`${API_BASE}/documents`, {
            headers: { Authorization: `Bearer ${viewerToken}` },
          }),
        expectOk: true,
      },
      {
        name: "Viewer cannot create department",
        fn: () =>
          axios.post(
            `${API_BASE}/departments`,
            { code: `VW${Date.now()}`.slice(-6), name: "Viewer Dept" },
            { headers: { Authorization: `Bearer ${viewerToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "Admin can update department",
        fn: () =>
          axios.put(
            `${API_BASE}/departments/${departmentId}`,
            { description: "Updated by admin" },
            { headers: { Authorization: `Bearer ${adminToken}` } }
          ),
        expectOk: true,
      },
      {
        name: "Viewer can read document types",
        fn: () =>
          axios.get(`${API_BASE}/document-types`, {
            headers: { Authorization: `Bearer ${viewerToken}` },
          }),
        expectOk: true,
      },
      {
        name: "Viewer can read roles",
        fn: () =>
          axios.get(`${API_BASE}/roles`, {
            headers: { Authorization: `Bearer ${viewerToken}` },
          }),
        expectOk: true,
      },
      {
        name: "Viewer cannot create role",
        fn: () =>
          axios.post(
            `${API_BASE}/roles`,
            { name: `Viewer Role ${Date.now()}` },
            { headers: { Authorization: `Bearer ${viewerToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "User cannot create document type",
        fn: () =>
          axios.post(
            `${API_BASE}/document-types`,
            { code: `UDT${Date.now()}`.slice(-6), name: "User Doc Type" },
            { headers: { Authorization: `Bearer ${userToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "Admin can update document type",
        fn: () =>
          axios.put(
            `${API_BASE}/document-types/${documentTypeId}`,
            { description: "Updated by admin" },
            { headers: { Authorization: `Bearer ${adminToken}` } }
          ),
        expectOk: true,
      },
      {
        name: "Viewer cannot update position",
        fn: () =>
          axios.put(
            `${API_BASE}/positions/${positionId}`,
            { name: "Viewer Update" },
            { headers: { Authorization: `Bearer ${viewerToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "Viewer cannot update tenant profile",
        fn: () =>
          axios.put(
            `${API_BASE}/tenants/me`,
            { name: "Viewer must not update tenant" },
            { headers: { Authorization: `Bearer ${viewerToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "Admin can update position",
        fn: () =>
          axios.put(
            `${API_BASE}/positions/${positionId}`,
            { name: "Admin Update" },
            { headers: { Authorization: `Bearer ${adminToken}` } }
          ),
        expectOk: true,
      },
      {
        name: "User cannot create external organization",
        fn: () =>
          axios.post(
            `${API_BASE}/external-orgs`,
            { name: "User external organization", code: `UORG${Date.now()}`.slice(-10) },
            { headers: { Authorization: `Bearer ${userToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "Viewer cannot update external organization",
        fn: () =>
          axios.put(
            `${API_BASE}/external-orgs/${externalOrgId}`,
            { name: "Viewer should not update" },
            { headers: { Authorization: `Bearer ${viewerToken}` } }
          ),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot read foreign external organization",
        fn: () =>
          axios.get(`${API_BASE}/external-orgs/${externalOrgId}`, {
            headers: { Authorization: `Bearer ${crossTenantToken}` },
          }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot read foreign document",
        fn: () =>
          axios.get(`${API_BASE}/documents/${crossTenantDocumentId}`, {
            headers: { Authorization: `Bearer ${crossTenantToken}` },
          }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot view foreign document bytes",
        fn: () => axios.get(`${API_BASE}/documents/${crossTenantDocumentId}/view`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot download foreign document bytes",
        fn: () => axios.get(`${API_BASE}/documents/${crossTenantDocumentId}/download`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot list foreign document versions",
        fn: () => axios.get(`${API_BASE}/documents/${crossTenantDocumentId}/versions`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot download a foreign attachment",
        fn: () => axios.get(`${API_BASE}/documents/${crossTenantDocumentId}/attachments/${foreignAttachment.id}/download`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot mutate foreign document tags",
        fn: () => axios.post(`${API_BASE}/documents/${crossTenantDocumentId}/tags`, { tags: ["tampered"] }, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot read foreign workflow",
        fn: () => axios.get(`${API_BASE}/workflows/${foreignWorkflow.id}`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot mutate foreign workflow",
        fn: () => axios.put(`${API_BASE}/workflows/${foreignWorkflow.id}`, { description: "tampered" }, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot read foreign sign request",
        fn: () => axios.get(`${API_BASE}/sign-requests/${foreignSignRequest.id}`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot read foreign sign-request editor",
        fn: () => axios.get(`${API_BASE}/sign-requests/${foreignSignRequest.id}/editor`, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
      {
        name: "Cross-tenant admin cannot mutate a foreign signer",
        fn: () => axios.put(`${API_BASE}/sign-requests/${foreignSignRequest.id}/signers/${foreignSigner.id}`, { name: "Tampered" }, { headers: { Authorization: `Bearer ${crossTenantToken}` } }),
        expectOk: false,
      },
    ];

    for (const testCase of cases) {
      let ok = false;
      try {
        const response = await testCase.fn();
        ok = response.status >= 200 && response.status < 300;
      } catch (error) {
        ok = false;
      }

      if (ok !== testCase.expectOk) {
        throw new Error(`Case failed: ${testCase.name} (expected ${testCase.expectOk}, got ${ok})`);
      }
      console.log(`PASS: ${testCase.name}`);
    }

    const [unchangedWorkflow, unchangedRequest, unchangedSigner, tamperedTagCount] = await Promise.all([
      prisma.workflows.findUniqueOrThrow({ where: { id: foreignWorkflow.id }, select: { description: true } }),
      prisma.sign_requests.findUniqueOrThrow({ where: { id: foreignSignRequest.id }, select: { status: true } }),
      prisma.signers.findUniqueOrThrow({ where: { id: foreignSigner.id }, select: { name: true } }),
      prisma.document_tags.count({ where: { document_id: crossTenantDocumentId, tag: "tampered" } }),
    ]);
    if (unchangedWorkflow.description !== "original" || unchangedRequest.status !== "draft" || unchangedSigner.name !== "Foreign Signer" || tamperedTagCount !== 0) {
      throw new Error("Cross-tenant tampering caused a database side effect");
    }
    if (!foreignVersion.id) throw new Error("Cross-tenant version fixture was not created");

    console.log("Authorization matrix regression: PASSED");
  } catch (error) {
    console.error(`Authorization matrix regression: FAILED - ${error.message}`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

run();
