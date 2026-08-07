const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const demoUsers = [
  {
    email: 'manager@acme.local',
    full_name: 'Nguyen Van Manager',
    // Manager is an organization relationship, not an RBAC role. The User
    // role carries the minimum read/action permissions for assigned tasks.
    role: 'user',
    roleName: 'User',
    departmentCode: 'IT',
    positionCode: 'TP',
    positionName: 'Truong phong',
    positionLevel: 80,
  },
  {
    email: 'staff.it@acme.local',
    full_name: 'Tran Thi IT',
    role: 'user',
    roleName: 'User',
    departmentCode: 'IT',
    positionCode: 'NV',
    positionName: 'Nhan vien',
    positionLevel: 30,
    managerEmail: 'manager@acme.local',
  },
  {
    email: 'legal@acme.local',
    full_name: 'Le Van Phap Che',
    role: 'user',
    roleName: 'User',
    departmentCode: 'HR',
    positionCode: 'CVCC',
    positionName: 'Chuyen vien cao cap',
    positionLevel: 50,
    managerEmail: 'manager@acme.local',
  },
  {
    email: 'finance@acme.local',
    full_name: 'Pham Thi Tai Chinh',
    role: 'user',
    roleName: 'User',
    departmentCode: 'FIN',
    positionCode: 'KT',
    positionName: 'Ke toan vien',
    positionLevel: 35,
    managerEmail: 'manager@acme.local',
  },
];

async function getTenant() {
  const tenant = await prisma.tenants.findFirst({ where: { domain: 'acme.local' } });
  if (!tenant) throw new Error('Acme tenant not found. Run seed.js first.');
  return tenant;
}

async function upsertDepartment(tenantId, code, name) {
  return prisma.departments.upsert({
    where: { departments_tenant_id_code_key: { tenant_id: tenantId, code } },
    update: { name },
    create: { tenant_id: tenantId, code, name },
  });
}

async function upsertPosition(tenantId, code, name, level) {
  return prisma.positions.upsert({
    where: { tenant_id_code: { tenant_id: tenantId, code } },
    update: { name, level, is_active: true },
    create: { tenant_id: tenantId, code, name, level, is_active: true },
  });
}

async function assignRole(userId, roleId) {
  if (!roleId) return;
  await prisma.user_roles.upsert({
    where: { user_id_role_id: { user_id: userId, role_id: roleId } },
    update: {},
    create: { user_id: userId, role_id: roleId },
  });
}

async function main() {
  const tenant = await getTenant();
  const privatePassword = process.env.DEMO_ADMIN_PASSWORD;
  if (!privatePassword) throw new Error('DEMO_ADMIN_PASSWORD is required');
  const publicEmails = (process.env.DEMO_PUBLIC_USER_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  const publicPassword = process.env.DEMO_PUBLIC_USER_PASSWORD;
  if ((publicEmails.length > 0 && !publicPassword) || (publicEmails.length === 0 && publicPassword)) {
    throw new Error('DEMO_PUBLIC_USER_EMAILS and DEMO_PUBLIC_USER_PASSWORD must be configured together');
  }
  if (publicPassword && publicPassword.length < 16) {
    throw new Error('DEMO_PUBLIC_USER_PASSWORD must be at least 16 characters');
  }
  const supportedPublicEmails = new Set(['admin@acme.local', ...demoUsers.map((user) => user.email)]);
  if (publicEmails.some((email) => !supportedPublicEmails.has(email))) {
    throw new Error('DEMO_PUBLIC_USER_EMAILS contains an unsupported demo account');
  }
  const privatePasswordHash = await bcrypt.hash(privatePassword, 10);
  const publicPasswordHash = publicPassword ? await bcrypt.hash(publicPassword, 10) : undefined;

  const departments = {
    IT: await upsertDepartment(tenant.id, 'IT', 'Phong IT'),
    HR: await upsertDepartment(tenant.id, 'HR', 'Phong Nhan su'),
    FIN: await upsertDepartment(tenant.id, 'FIN', 'Phong Tai chinh'),
  };

  const roleMap = new Map(
    (await prisma.roles.findMany({ where: { tenant_id: tenant.id } })).map((role) => [role.name, role.id])
  );

  const createdUsers = new Map();

  for (const item of demoUsers) {
    const department = departments[item.departmentCode];
    const position = await upsertPosition(tenant.id, item.positionCode, item.positionName, item.positionLevel);
    const passwordHash = publicEmails.includes(item.email) && publicPasswordHash
      ? publicPasswordHash
      : privatePasswordHash;

    const user = await prisma.users.upsert({
      where: { email: item.email },
      update: {
        tenant_id: tenant.id,
        full_name: item.full_name,
        role: item.role,
        status: 'active',
        department_id: department?.id,
        position_id: position.id,
        password_hash: passwordHash,
      },
      create: {
        tenant_id: tenant.id,
        email: item.email,
        password_hash: passwordHash,
        full_name: item.full_name,
        role: item.role,
        status: 'active',
        department_id: department?.id,
        position_id: position.id,
      },
    });

    await assignRole(user.id, roleMap.get(item.roleName));
    createdUsers.set(item.email, user);
  }

  for (const item of demoUsers) {
    if (!item.managerEmail) continue;
    const user = createdUsers.get(item.email) || await prisma.users.findUnique({ where: { email: item.email } });
    const manager = createdUsers.get(item.managerEmail) || await prisma.users.findUnique({ where: { email: item.managerEmail } });
    if (user && manager) {
      await prisma.users.update({ where: { id: user.id }, data: { manager_id: manager.id } });
    }
  }

  const manager = createdUsers.get('manager@acme.local');
  if (manager) {
    await prisma.departments.update({ where: { id: departments.IT.id }, data: { manager_id: manager.id } });
  }

  if (publicEmails.includes('admin@acme.local') && publicPasswordHash) {
    await prisma.users.update({
      where: { email: 'admin@acme.local' },
      data: { password_hash: publicPasswordHash },
    });
  }

  console.log(`Demo internal users seeded: ${demoUsers.map((user) => user.email).join(', ')}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
