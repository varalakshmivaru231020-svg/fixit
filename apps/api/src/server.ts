/** Process entry point. */
// Day boundaries (slots, "today" metrics) follow the business timezone unless TZ is set explicitly.
process.env.TZ ??= 'Asia/Kolkata';

const { buildApp } = await import('./app');

const built = await buildApp();
const { app, cfg } = built;

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  try { await built.close(); process.exit(0); } catch (e) { app.log.error(e); process.exit(1); }
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: cfg.port, host: cfg.host });
app.log.info(`FixiT API ready on ${cfg.publicUrl}/api/v1 (${built.db.kind}, ${cfg.env})`);

export {};
