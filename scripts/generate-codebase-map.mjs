import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outputDir = path.join(root, 'docs', 'generated');
const ignoredDirs = new Set([
  '.git', '.next', '.nyc_output', '.playwright-cli', '.test-dist',
  'artifacts', 'backups', 'bin', 'blob-report', 'build', 'coverage',
  'dist', 'evidence', 'node_modules', 'obj', 'output', 'playwright-report',
  'reports', 'temp', 'test-results', 'tmp', 'uploads',
]);
const binaryExtensions = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.pdf', '.docx', '.zip', '.jar', '.dll', '.exe', '.pdb', '.woff', '.woff2', '.ttf']);
const rel = (value) => path.relative(root, value).split(path.sep).join('/');
const compare = (a, b) => a.localeCompare(b, 'en');

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => compare(a.name, b.name))) {
    if (entry.isDirectory() && ignoredDirs.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(absolute));
    else if (entry.isFile()
      && !binaryExtensions.has(path.extname(entry.name).toLowerCase())
      && !entry.name.endsWith('.tsbuildinfo')
      && entry.name !== '.env') files.push(rel(absolute));
  }
  return files;
}

const heading = (title, note) => `# ${title}\n\n${note}\n\n`;
const bullets = (items) => items.length ? `${items.map((item) => `- \`${item}\``).join('\n')}\n` : '_None found._\n';
const routeFromPage = (file) => {
  const route = file.replace(/^frontend\/app/, '').replace(/\/page\.(tsx|ts|jsx|js)$/, '').split('/').filter((part) => !/^\(.+\)$/.test(part)).join('/');
  return route || '/';
};

const files = await walk(root);
const routes = files.filter((file) => /^frontend\/app\/.+\/page\.(tsx|ts|jsx|js)$/.test(file) || /^frontend\/app\/page\.(tsx|ts|jsx|js)$/.test(file));
const modules = [...new Set(files.filter((file) => file.startsWith('backend/src/modules/')).map((file) => file.split('/')[3]))].sort(compare);
const tests = files.filter((file) => /(^|\/)(tests?|__tests__)(\/|$)/i.test(file) || /\.(test|spec)\.[^.]+$/i.test(file));

const schema = await readFile(path.join(root, 'backend', 'prisma', 'schema.prisma'), 'utf8');
const models = [...schema.matchAll(/^model\s+([A-Za-z0-9_]+)\s*\{/gm)].map((match) => match[1]).sort(compare);

const composeFiles = files.filter((file) => /^docker-compose(?:\.[^/]+)?\.ya?ml$/.test(file));
const services = [];
for (const composeFile of composeFiles) {
  const content = await readFile(path.join(root, ...composeFile.split('/')), 'utf8');
  let inServices = false;
  for (const line of content.split(/\r?\n/)) {
    if (/^services:\s*$/.test(line)) { inServices = true; continue; }
    if (inServices && /^\S/.test(line) && line.trim()) break;
    const match = inServices ? line.match(/^  ([A-Za-z0-9_-]+):\s*$/) : null;
    if (match) services.push(`${composeFile}: ${match[1]}`);
  }
}

const tree = files.filter((file) => !file.startsWith('docs/generated/'));
const outputs = new Map([
  ['file-tree.md', heading('File tree', 'Source inventory; generated files and local build, report, evidence, backup, temporary, and test-output artifacts are omitted.') + bullets(tree)],
  ['frontend-routes.md', heading('Frontend routes', 'Routes are derived from current Next.js App Router page source.') + routes.sort(compare).map((file) => `- \`${routeFromPage(file)}\` — \`${file}\``).join('\n') + '\n'],
  ['backend-modules.md', heading('Backend modules', 'Module directories present under `backend/src/modules`.') + bullets(modules)],
  ['prisma-models.md', heading('Prisma models', 'Model declarations parsed from `backend/prisma/schema.prisma`; fields and environment values are not copied.') + bullets(models)],
  ['test-inventory.md', heading('Test inventory', 'Test sources detected by directory and filename conventions.') + bullets(tests.sort(compare))],
  ['docker-services.md', heading('Docker services', 'Top-level service keys parsed from Compose files; environment values are intentionally excluded.') + bullets([...new Set(services)].sort(compare))],
]);

await mkdir(outputDir, { recursive: true });
for (const [name, content] of outputs) await writeFile(path.join(outputDir, name), content.replace(/\r\n/g, '\n'), 'utf8');
