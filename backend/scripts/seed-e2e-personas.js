const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const password = process.env.E2E_ROLE_PASSWORD || process.env.DEMO_ADMIN_PASSWORD;
  if (!password) throw new Error('E2E_ROLE_PASSWORD or DEMO_ADMIN_PASSWORD is required');
  const tenant = await prisma.tenants.findFirst({ orderBy: { id: 'asc' } });
  if (!tenant) throw new Error('No tenant found; run baseline seed first');
  const role = await prisma.roles.findFirst({ where: { tenant_id: tenant.id, name: 'Viewer' } });
  if (!role) throw new Error('Viewer role not found; run RBAC seed first');
  const user = await prisma.users.upsert({
    where: { email: 'viewer.matrix@acme.local' },
    update: { tenant_id: tenant.id, password_hash: await bcrypt.hash(password, 10), role: 'viewer', status: 'active', full_name: 'E2E Viewer Matrix' },
    create: { tenant_id: tenant.id, email: 'viewer.matrix@acme.local', password_hash: await bcrypt.hash(password, 10), role: 'viewer', status: 'active', full_name: 'E2E Viewer Matrix' },
  });
  await prisma.user_roles.deleteMany({ where: { user_id: user.id } });
  await prisma.user_roles.create({ data: { user_id: user.id, role_id: role.id } });
  console.log('[seed-e2e-personas] viewer.matrix ready');
}

main().finally(() => prisma.$disconnect());
