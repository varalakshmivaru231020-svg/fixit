/**
 * pnpm --filter @fixit/api seed              load demo data into an empty database
 * pnpm --filter @fixit/api seed --reproject  rewrite projected columns after changing collections.ts
 */
process.env.TZ ??= 'Asia/Kolkata';
const { loadConfig } = await import('./config');
const { openDatabase } = await import('./db/driver');
const { migrate } = await import('./db/schema');
const { isEmpty, reprojectAll, seedDatabase } = await import('./seed');

const cfg = loadConfig({ seedOnEmpty: false });
const db = await openDatabase(cfg);
await migrate(db);
if (process.argv.includes('--reproject')) {
  console.log('Reprojected rows:', await reprojectAll(db));
} else if (!(await isEmpty(db))) {
  console.error('Database already has data. Nothing was changed.');
  process.exitCode = 1;
} else {
  await seedDatabase(db, cfg);
  console.log('Demo data loaded. Admin login: admin@fixit.in / Admin@123. OTP in fixed mode: 123456.');
}
await db.close();

export {};
