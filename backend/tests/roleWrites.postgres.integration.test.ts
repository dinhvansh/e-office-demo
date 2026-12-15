import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../src/config/prisma';
import { env } from '../src/config/env';
import { rolesService } from '../src/modules/roles/roles.service';
import router from '../src/modules/roles/roles.routes';

const options = { skip: process.env.RUN_POSTGRES_INTEGRATION !== '1' };

async function fixture(t: TestContext) {
  const key = randomUUID();
  const { id } = await prisma.tenants.create({ data: { name: key, status: 'active' } });
  t.after(async () => {
    await prisma.users.deleteMany({ where: { tenant_id: id } });
    await prisma.roles.deleteMany({ where: { tenant_id: id } });
    await prisma.permissions.deleteMany({ where: { resource: key } });
    await prisma.tenants.delete({ where: { id } });
  });
  const permissions = await Promise.all(['a', 'b', 'c'].map(action =>
    prisma.permissions.create({ data: { resource: key, action } })));
  const create = (name: string, permission_ids: number[]) => rolesService.createRole(id, { name, permission_ids });
  return { id, create, ids: permissions.map(p => p.id) };
}

test('failed creation and replacement leave no partial role or changed grants', options, async t => {
  const { id, create, ids } = await fixture(t);
  const unknown = 2147483647;
  await assert.rejects(create('invalid', [unknown]));
  assert.equal(await prisma.roles.count({ where: { tenant_id: id } }), 0);
  const role = await create('original', ids);
  await assert.rejects(rolesService.updateRole(role.id, id, { name: 'changed', permission_ids: [unknown] }));
  const current = await rolesService.getRoleById(role.id, id);
  assert.equal(current.name, 'original');
  assert.deepEqual(current.role_permissions.map(p => p.permission_id).sort(), ids.sort());
});

test('concurrent replacements keep one complete set and matching metadata', options, async t => {
  const { id, create, ids } = await fixture(t);
  const role = await create('base', []);
  const choices = [{ name: 'first', permission_ids: ids.slice(0, 2) }, { name: 'second', permission_ids: ids.slice(2) }];
  await Promise.all(choices.map(data => rolesService.updateRole(role.id, id, data)));
  const current = await rolesService.getRoleById(role.id, id);
  const expected = choices.find(c => c.name === current.name);
  assert.ok(expected);
  assert.deepEqual(current.role_permissions.map(p => p.permission_id).sort(), expected.permission_ids.sort());
});

test('omitted permissions are preserved, empty lists clear, invalid lists cannot clear', options, async t => {
  const { id, create, ids } = await fixture(t);
  const role = await create('base', [ids[0], ids[0]]);
  assert.equal(role.role_permissions.length, 1);
  await assert.rejects(rolesService.updateRole(role.id, id, { permission_ids: null }), /Invalid permission/);
  const renamed = await rolesService.updateRole(role.id, id, { name: 'renamed' });
  assert.equal(renamed.role_permissions.length, 1);
  const cleared = await rolesService.updateRole(role.id, id, { permission_ids: [] });
  assert.equal(cleared.role_permissions.length, 0);
});

test('AT16 protected roles and assigned roles retain existing restrictions', options, async t => {
  const { id, create, ids } = await fixture(t);
  const other = await fixture(t);
  const system = await prisma.roles.create({ data: { tenant_id: id, name: 'System', is_system: true } });
  await assert.rejects(rolesService.updateRole(system.id, id, { name: 'new' }), /system role/);
  await assert.rejects(rolesService.deleteRole(system.id, id), /system role/);
  await assert.rejects(rolesService.removePermission(system.id, ids[0], id), /system role/);
  const role = await create('member', ids);
  await assert.rejects(rolesService.updateRole(role.id, other.id, { permission_ids: [] }), /not found/);
  await prisma.users.create({ data: { tenant_id: id, email: randomUUID() + '@example.test',
    password_hash: 'unused', user_roles: { create: [{ role_id: role.id }] } } });
  await assert.rejects(rolesService.deleteRole(role.id, id), /assigned users/);
  assert.equal((await rolesService.getRoleById(role.id, id)).role_permissions.length, ids.length);
});

test('AT17 the next HTTP request rechecks revoked RBAC permission in the same session', options, async t => {
  const { id, create } = await fixture(t);
  const permission = await prisma.permissions.upsert({
    where: { resource_action: { resource: 'roles', action: 'read' } },
    create: { resource: 'roles', action: 'read' }, update: {},
  });
  const role = await create('reader', [permission.id]);
  const user = await prisma.users.create({ data: { tenant_id: id, email: randomUUID() + '@example.test',
    password_hash: 'unused', role: 'user', status: 'active', user_roles: { create: [{ role_id: role.id }] } } });
  const token = jwt.sign({ sub: user.id, tenantId: id, role: 'user' }, env.JWT_SECRET, { expiresIn: '2m' });
  const app = express();
  app.use('/roles', router);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const read = async () => {
    const response = await fetch('http://127.0.0.1:' + address.port + '/roles', {
      headers: { Authorization: 'Bearer ' + token },
    });
    await response.text();
    return response.status;
  };
  const response = await fetch('http://127.0.0.1:' + address.port + '/roles/' + role.id + '/users', {
    headers: { Authorization: 'Bearer ' + token },
  });
  assert.equal(response.status, 200);
  const body = await response.json() as { data: { users: unknown[] } };
  assert.deepEqual(body.data.users, [{
    id: user.id, email: user.email, full_name: null, status: 'active', department: null, position: null,
  }]);
  assert.equal(await read(), 200);
  await rolesService.updateRole(role.id, id, { permission_ids: [] });
  assert.equal(await read(), 403);
  await rolesService.updateRole(role.id, id, { permission_ids: [permission.id] });
  assert.equal(await read(), 200);
  await rolesService.removePermission(role.id, permission.id, id);
  assert.equal(await read(), 403);
});

test('legacy mismatched bindings confer no permissions and do not expose foreign accounts', options, async t => {
  const first = await fixture(t);
  const second = await fixture(t);
  const role = await first.create('local', first.ids);
  const member = await prisma.users.create({ data: {
    tenant_id: second.id, email: randomUUID() + '@example.test', password_hash: 'fixture',
  } });
  await prisma.user_roles.create({ data: { role_id: role.id, user_id: member.id } });
  assert.deepEqual(await rolesService.getUserPermissions(member.id), []);
  assert.deepEqual((await rolesService.getRoleById(role.id, first.id)).user_roles, []);
  assert.equal((await rolesService.getRoles(first.id))[0]._count.user_roles, 0);
  assert.deepEqual(await rolesService.getRoleUsers(role.id, first.id), []);
});
