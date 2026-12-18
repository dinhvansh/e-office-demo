// EX10 read-only cost probe. No tables, extension, seed data or live business rows.
const { PrismaClient, Prisma } = require("@prisma/client");
const assert = require("node:assert/strict");
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1", "Use an isolated loopback PostgreSQL instance");
const client = new PrismaClient();
const modes = {
  typed: Prisma.sql`amount`,
  jsonb: Prisma.sql`(payload->>'amount')::numeric`,
};
async function run() {
  for (const size of [10000, 100000, 1000000]) {
    const results = {};
    for (const [mode, term] of Object.entries(modes)) {
      const times = [];
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        const rows = await client.$queryRaw`
          WITH synthetic AS (
            SELECT n, n % 11 AS tenant, n % 3 AS environment, n % 13 AS owner,
              (n::numeric / 100) AS amount, jsonb_build_object('amount', (n::numeric / 100)::text) AS payload
            FROM generate_series(1, ${size}::int) AS t(n)
          )
          SELECT n, ${term}::text AS value FROM synthetic
          WHERE tenant=1 AND environment=2 AND owner=7 AND (${term}, n) > (5.00, 500)
          ORDER BY ${term}, n LIMIT 20`;
        times.push(performance.now() - start);
        assert.ok(rows.length && rows.every(row => row.n % 11 === 1 && row.n % 3 === 2 && row.n % 13 === 7));
        results[mode] = rows;
      }
      console.log(size, mode, "median ms", times.sort((a,b) => a-b)[2].toFixed(2));
    }
    assert.deepEqual(results.typed, results.jsonb);
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => client.$disconnect());
