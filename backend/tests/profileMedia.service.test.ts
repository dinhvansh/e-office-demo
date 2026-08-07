import assert from 'node:assert/strict';
import test from 'node:test';
import { usersRepository } from '../src/modules/users/users.repository';
import { usersService } from '../src/modules/users/users.service';
import { storageService } from '../src/core/storage/storage.service';
import sharp from 'sharp';
import { Readable } from 'node:stream';

const transparentPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('directory avatar lookup remains scoped to the requested tenant', async () => {
  const originalFind = usersRepository.findById;
  const originalGet = storageService.get;
  try {
    usersRepository.findById = async (id: number, tenantId: number | null) =>
      id === 22 && tenantId === 7 ? { id, tenant_id: tenantId, avatar_url: 'storage/7/profiles/22/avatar.webp' } as any : null;
    storageService.get = async (key) => {
      assert.equal(key, 'storage/7/profiles/22/avatar.webp');
      return Readable.from(Buffer.from('avatar-bytes'));
    };

    const media = await usersService.getAvatar(22, 7);
    assert.equal(media.bytes.toString(), 'avatar-bytes');
    await assert.rejects(usersService.getAvatar(22, 8));
  } finally {
    usersRepository.findById = originalFind;
    storageService.get = originalGet;
  }
});

test('profile avatar is validated, transformed, swapped and old object is deleted after DB update', async () => {
  const originalFind = usersRepository.findById;
  const originalUpdate = usersRepository.update;
  const originalPut = storageService.put;
  const originalDelete = storageService.delete;
  const deleted: string[] = [];
  let storedContentType = '';
  let current: any = {
    id: 7, tenant_id: 3, email: 'user@example.test', full_name: 'User', phone: null,
    avatar_url: 'storage/3/profiles/7/avatar-old.webp', signature_image_path: null,
    signature_type: null, signature_updated_at: null, password_hash: 'secret',
  };
  try {
    usersRepository.findById = async () => ({ ...current });
    usersRepository.update = async (_id: number, data: any) => {
      current = { ...current, ...data };
      return { ...current };
    };
    storageService.put = async (input) => {
      storedContentType = input.contentType || '';
      assert.ok(input.key.startsWith('storage/3/profiles/7/avatar-'));
      assert.ok(input.body.byteLength > 0);
      return { key: input.key, sizeBytes: input.body.byteLength, contentType: input.contentType };
    };
    storageService.delete = async (key) => { deleted.push(key); };

    const result = await usersService.uploadAvatar(7, 3, transparentPng);
    assert.equal(storedContentType, 'image/webp');
    assert.equal(result.avatar_url, '/users/profile/avatar');
    assert.equal((result as any).password_hash, undefined);
    assert.equal((result as any).signature_image_path, undefined);
    assert.deepEqual(deleted, ['storage/3/profiles/7/avatar-old.webp']);
  } finally {
    usersRepository.findById = originalFind;
    usersRepository.update = originalUpdate;
    storageService.put = originalPut;
    storageService.delete = originalDelete;
  }
});

test('default signature is stored as a PNG profile object without changing signing history', async () => {
  const originalFind = usersRepository.findById;
  const originalUpdate = usersRepository.update;
  const originalPut = storageService.put;
  const originalDelete = storageService.delete;
  const deleted: string[] = [];
  let current: any = {
    id: 8, tenant_id: 4, email: 'signer@example.test', full_name: 'Signer', phone: null,
    avatar_url: null, signature_image_path: 'storage/4/profiles/8/signature-old.png',
    signature_type: 'drawn', signature_updated_at: new Date(), password_hash: 'secret',
  };
  try {
    usersRepository.findById = async () => ({ ...current });
    usersRepository.update = async (_id: number, data: any) => {
      current = { ...current, ...data };
      return { ...current };
    };
    storageService.put = async (input) => {
      assert.ok(input.key.startsWith('storage/4/profiles/8/signature-'));
      assert.equal(input.contentType, 'image/png');
      return { key: input.key, sizeBytes: input.body.byteLength, contentType: input.contentType };
    };
    storageService.delete = async (key) => { deleted.push(key); };

    const result = await usersService.uploadSignature(8, 4, transparentPng, 'typed');
    assert.equal(result.signature_type, 'typed');
    assert.equal(result.signature_image_url, '/users/profile/signature');
    assert.deepEqual(deleted, ['storage/4/profiles/8/signature-old.png']);
  } finally {
    usersRepository.findById = originalFind;
    usersRepository.update = originalUpdate;
    storageService.put = originalPut;
    storageService.delete = originalDelete;
  }
});

test('profile media rejects unsupported image content before writing storage', async () => {
  const originalFind = usersRepository.findById;
  const originalPut = storageService.put;
  let putCalled = false;
  try {
    usersRepository.findById = async () => ({ id: 9, tenant_id: 5, avatar_url: null } as any);
    storageService.put = async (input) => {
      putCalled = true;
      return { key: input.key, sizeBytes: input.body.byteLength };
    };
    await assert.rejects(
      usersService.uploadAvatar(9, 5, Buffer.from('not an image').toString('base64')),
      (error: any) => error?.code === 'PROFILE_IMAGE_INVALID',
    );
    assert.equal(putCalled, false);
  } finally {
    usersRepository.findById = originalFind;
    storageService.put = originalPut;
  }
});

test('organization seal is sanitized into a tenant-owned PNG object', async () => {
  const originalFind = usersRepository.findById;
  const originalUpdate = usersRepository.update;
  const originalPut = storageService.put;
  const originalDelete = storageService.delete;
  let current: any = {
    id: 10, tenant_id: 6, avatar_url: null, signature_image_path: null,
    seal_image_path: null, password_hash: 'secret',
  };
  try {
    usersRepository.findById = async (id: number, tenantId: number | null) =>
      id === 10 && tenantId === 6 ? { ...current } : null;
    usersRepository.update = async (_id: number, data: any) => {
      current = { ...current, ...data };
      return { ...current };
    };
    storageService.put = async (input) => {
      assert.match(input.key, /^storage\/6\/profiles\/10\/seal-/);
      assert.equal(input.contentType, 'image/png');
      return { key: input.key, sizeBytes: input.body.byteLength, contentType: input.contentType };
    };
    storageService.delete = async () => undefined;

    const result = await usersService.uploadSeal(10, 6, transparentPng);
    assert.equal(result.seal_image_url, '/users/profile/seal');
    assert.equal((result as any).seal_image_path, undefined);
    await assert.rejects(usersService.uploadSeal(10, 7, transparentPng));
  } finally {
    usersRepository.findById = originalFind;
    usersRepository.update = originalUpdate;
    storageService.put = originalPut;
    storageService.delete = originalDelete;
  }
});

test('signature profile accepts JPEG bytes and stores only a sanitized PNG', async () => {
  const originalFind = usersRepository.findById;
  const originalUpdate = usersRepository.update;
  const originalPut = storageService.put;
  const originalDelete = storageService.delete;
  let storedBytes: Buffer | undefined;
  try {
    usersRepository.findById = async () => ({
      id: 11, tenant_id: 8, signature_image_path: null, password_hash: 'secret',
    } as any);
    usersRepository.update = async (_id: number, data: any) => ({
      id: 11, tenant_id: 8, ...data,
    } as any);
    storageService.put = async (input) => {
      storedBytes = Buffer.from(input.body);
      assert.equal(input.contentType, 'image/png');
      return { key: input.key, sizeBytes: input.body.byteLength, contentType: input.contentType };
    };
    storageService.delete = async () => undefined;

    const jpeg = await sharp({
      create: { width: 4, height: 2, channels: 3, background: '#ffffff' },
    }).jpeg().toBuffer();
    await usersService.uploadSignature(11, 8, jpeg.toString('base64'), 'uploaded');
    assert.equal((await sharp(storedBytes!).metadata()).format, 'png');
  } finally {
    usersRepository.findById = originalFind;
    usersRepository.update = originalUpdate;
    storageService.put = originalPut;
    storageService.delete = originalDelete;
  }
});

test('signature profile rejects oversized input before storage', async () => {
  const originalFind = usersRepository.findById;
  const originalPut = storageService.put;
  let putCalled = false;
  try {
    usersRepository.findById = async () => ({
      id: 12, tenant_id: 8, signature_image_path: null,
    } as any);
    storageService.put = async (input) => {
      putCalled = true;
      return { key: input.key, sizeBytes: input.body.byteLength };
    };
    await assert.rejects(
      usersService.uploadSignature(12, 8, Buffer.alloc(1024 * 1024 + 1).toString('base64'), 'uploaded'),
      (error: any) => error?.code === 'PROFILE_IMAGE_TOO_LARGE',
    );
    assert.equal(putCalled, false);
  } finally {
    usersRepository.findById = originalFind;
    storageService.put = originalPut;
  }
});
