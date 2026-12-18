// Dedicated loopback schema only. The fixture rolls back, but PostgreSQL still writes WAL.
const { PrismaClient, Prisma } = require('@prisma/client');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.searchParams.get('schema'), 'wave5bench');
const db = new PrismaClient();
const rollback = new Error('Rehearsal complete');
async function exercise(tx) {
  const tenant = await tx.tenants.create({ data: { name: 'Synthetic storage benchmark' } });
  const ids = [];
  for (let n = 0; n < 3; n++) {
    const user = await tx.users.create({ data: { tenant_id: tenant.id, email: randomUUID()+'@example.invalid', password_hash: 'disabled' } });
    ids.push(user.id);
  }
  const scope = Prisma.sql`${tenant.id}, ${randomUUID()}::uuid`;
  const app = await tx.$queryRaw`INSERT INTO platform_applications (tenant_id,id,code,name,owner_id)
    VALUES (${scope}, 'BENCH','Synthetic',${ids[0]}) RETURNING id`;
  const id = app[0].id;
  await tx.$executeRaw`INSERT INTO platform_app_environments (tenant_id,app_id,environment) VALUES (${scope},'TEST')`;
  const [release] = await tx.$queryRaw`INSERT INTO platform_app_releases
    (tenant_id,app_id,environment,version,hash,manifest,pins,author_id,reviewer_id,published_by)
    VALUES (${scope},'TEST',1,'benchmark','{}','[]',${ids[0]},${ids[1]},${ids[2]}) RETURNING id`;
  const condition = Prisma.sql`r.tenant_id=${tenant.id} AND r.app_id=${id}::uuid AND r.environment='TEST'
    AND r.entity_key='orders' AND r.owner_id=${ids[0]} AND r.state='DRAFT'`;
  const queries = {
    jsonb: Prisma.sql`SELECT r.id FROM platform_records r WHERE ${condition}
      AND (input_json->>'amount')::numeric >= 50 ORDER BY (input_json->>'amount')::numeric, r.id LIMIT 25`,
    typed: Prisma.sql`SELECT r.id FROM platform_record_indexes i JOIN platform_records r
      ON (r.tenant_id,r.app_id,r.environment,r.entity_key,r.id) = (i.tenant_id,i.app_id,i.environment,i.entity_key,i.record_id)
      WHERE ${condition} AND i.field_key='amount' AND i.decimal_value >= 50 ORDER BY i.decimal_value, i.record_id LIMIT 25`,
  };
  let previous = 0;
  for (const n of [10000,100000]) {
    const start = performance.now();
    await tx.$executeRaw`INSERT INTO platform_records
      (tenant_id,app_id,environment,entity_key,release_id,owner_id,input_json,computed_json)
      SELECT ${scope},'TEST','orders',${release.id}::uuid,${ids[0]},jsonb_build_object('amount',(x/100.0)::text,'line',x),'{}'
      FROM generate_series(${previous+1}::int,${n}::int) x`;
    const projected = performance.now();
    await tx.$executeRaw`INSERT INTO platform_record_indexes
      (tenant_id,app_id,environment,entity_key,record_id,field_key,decimal_value)
      SELECT tenant_id,app_id,environment,entity_key,id,'amount',(input_json->>'amount')::numeric
      FROM platform_records r WHERE ${condition} AND (input_json->>'line')::int > ${previous}`;
    const end = performance.now();
    await tx.$executeRaw`ANALYZE platform_records`;
    await tx.$executeRaw`ANALYZE platform_record_indexes`;
    const sizes = await tx.$queryRaw`SELECT pg_total_relation_size('platform_records')::int AS records,
      pg_total_relation_size('platform_record_indexes')::int AS projections`;
    console.log({n, added:n-previous, insertMs:Math.round(projected-start), projectionMs:Math.round(end-projected), bytes:sizes[0]});
    let baseline;
    for (const [mode, sql] of Object.entries(queries)) {
      const plan = await tx.$queryRaw(Prisma.sql`EXPLAIN (FORMAT JSON) ${sql}`);
      const ms = [];
      for (let i=0; i<7; i++) {
        const t = performance.now();
        const rows = await tx.$queryRaw(sql);
        ms.push(performance.now()-t);
        assert.equal(rows.length,25);
        baseline ??= rows;
        assert.deepEqual(rows,baseline);
      }
      console.log(mode,'median ms',ms.sort((a,b)=>a-b)[3].toFixed(2),'uses typed index',JSON.stringify(plan).includes('platform_lookup_decimal'));
    }
    previous = n;
  }
  throw rollback;
}
db.$transaction(exercise,{timeout:180000}).catch(e => {
  if (e !== rollback) {console.error(e);process.exitCode=1;}
}).finally(()=>db.$disconnect());
