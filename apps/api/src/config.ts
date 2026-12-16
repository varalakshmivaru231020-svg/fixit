/** Environment configuration. Read once at startup; tests pass overrides to buildApp(). */
export interface Config {
  env: 'development' | 'test' | 'production';
  port: number;
  host: string;
  /** Empty string = embedded PGlite. */
  databaseUrl: string;
  /** PGlite data directory; 'memory://' for tests. */
  pgliteDir: string;
  jwtSecret: string;
  accessTokenMinutes: number;
  refreshTokenDays: number;
  otpMode: 'fixed' | 'sms';
  fixedOtp: string;
  paymentGateway: 'mock';
  corsOrigins: string[];
  publicUrl: string;
  uploadDir: string;
  seedOnEmpty: boolean;
  /** Background jobs (timeouts, expiry). Off in tests so they are driven explicitly. */
  runJobs: boolean;
  /** How long an unpaid prepaid booking or order holds its slot or stock before it is cancelled (decision D-18). */
  unpaidHoldMinutes: number;
  logLevel: string;
}

const DEV_SECRET = 'dev-only-secret-change-me-dev-only-secret-change-me';

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const e = process.env;
  const env = (e.NODE_ENV === 'production' ? 'production' : e.NODE_ENV === 'test' ? 'test' : 'development') as Config['env'];
  const cfg: Config = {
    env,
    port: Number(e.PORT ?? 3000),
    host: e.HOST ?? '0.0.0.0',
    databaseUrl: e.DATABASE_URL ?? '',
    pgliteDir: e.PGLITE_DIR ?? './var/pgdata',
    jwtSecret: e.JWT_SECRET || DEV_SECRET,
    accessTokenMinutes: Number(e.ACCESS_TOKEN_MINUTES ?? 60),
    refreshTokenDays: Number(e.REFRESH_TOKEN_DAYS ?? 30),
    otpMode: e.OTP_MODE === 'sms' ? 'sms' : 'fixed',
    fixedOtp: '123456',
    paymentGateway: 'mock',
    corsOrigins: (e.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174').split(',').map((s) => s.trim()).filter(Boolean),
    publicUrl: (e.PUBLIC_URL ?? `http://localhost:${e.PORT ?? 3000}`).replace(/\/$/, ''),
    uploadDir: e.UPLOAD_DIR ?? './var/uploads',
    seedOnEmpty: (e.SEED_ON_EMPTY ?? (env === 'development' ? 'true' : 'false')) === 'true',
    runJobs: env !== 'test',
    unpaidHoldMinutes: Math.max(1, Number(e.UNPAID_HOLD_MINUTES ?? 30) || 30),
    logLevel: e.LOG_LEVEL ?? (env === 'test' ? 'silent' : 'info'),
    ...overrides,
  };
  if (cfg.env === 'production') {
    const problems: string[] = [];
    if (cfg.jwtSecret === DEV_SECRET || cfg.jwtSecret.length < 32) problems.push('JWT_SECRET must be set to at least 32 characters');
    if (!cfg.databaseUrl) problems.push('DATABASE_URL must point at PostgreSQL');
    if (cfg.otpMode === 'fixed') problems.push('OTP_MODE=fixed is not allowed in production');
    if (cfg.seedOnEmpty) problems.push('SEED_ON_EMPTY must be false in production');
    if (problems.length) throw new Error(`Invalid production configuration:\n- ${problems.join('\n- ')}`);
  }
  return cfg;
}
