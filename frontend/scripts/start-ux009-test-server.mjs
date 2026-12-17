import { rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const distDir = '.next-ux009';
await rm(distDir, { recursive: true, force: true });
const child = spawn(process.execPath, ['./node_modules/next/dist/bin/next', 'dev', '--webpack', '-p', '3016'], { env: { ...process.env, NEXT_DIST_DIR: distDir, NEXT_PUBLIC_API_BASE_URL: 'http://localhost:3016/api/v1', NEXT_PUBLIC_API_URL: 'http://localhost:3016/api/v1', PORT: '3016' }, stdio: 'inherit' });
const stop = async () => { child.kill('SIGTERM'); await rm(distDir, { recursive: true, force: true }); };
process.on('SIGTERM', () => void stop().finally(() => process.exit(0)));
process.on('SIGINT', () => void stop().finally(() => process.exit(0)));
child.on('exit', async (code) => { await rm(distDir, { recursive: true, force: true }); process.exit(code ?? 0); });
