/**
 * pnpm --filter @fixit/api bootstrap
 *
 * Initialises an empty database for real use: roles, default settings and one super admin.
 * Reads BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD and optionally BOOTSTRAP_ADMIN_NAME from the
 * environment. The same production configuration rules as the server apply (DATABASE_URL, JWT_SECRET, ...).
 * Fails without changing anything if an admin already exists.
 */
process.env.TZ ??= 'Asia/Kolkata';
const { loadConfig } = await import('./config');
const { openDatabase } = await import('./db/driver');
const { migrate } = await import('./db/schema');
const { bootstrapDatabase } = await import('./bootstrap');

const cfg = loadConfig({ seedOnEmpty: false });
const input = {
  email: process.env.BOOTSTRAP_ADMIN_EMAIL ?? '',
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '',
  name: process.env.BOOTSTRAP_ADMIN_NAME,
};

const db = await openDatabase(cfg);
try {
  await migrate(db);
  const admin = await bootstrapDatabase(db, input);
  console.log(`Database initialised (${db.kind}, ${cfg.env}). Super admin: ${admin.email}. Sign in to the admin panel and complete Settings > Business.`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await db.close();
}

export {};
