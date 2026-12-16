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
  /** console logs OTPs (development); msg91 sends them (decision D-04). */
  smsProvider: 'console' | 'msg91';
  msg91: { authKey: string; templateId: string };
  /** mock = test gateway (development); razorpay = real provider (decision D-02); disabled = online payment refused. */
  paymentGateway: 'mock' | 'razorpay' | 'disabled';
  razorpay: { keyId: string; keySecret: string; webhookSecret: string };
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
    smsProvider: e.SMS_PROVIDER === 'msg91' ? 'msg91' : 'console',
    msg91: { authKey: e.MSG91_AUTH_KEY ?? '', templateId: e.MSG91_OTP_TEMPLATE_ID ?? '' },
    paymentGateway: e.PAYMENT_GATEWAY === 'razorpay' ? 'razorpay' : e.PAYMENT_GATEWAY === 'disabled' ? 'disabled' : 'mock',
    razorpay: { keyId: e.RAZORPAY_KEY_ID ?? '', keySecret: e.RAZORPAY_KEY_SECRET ?? '', webhookSecret: e.RAZORPAY_WEBHOOK_SECRET ?? '' },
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
    if (cfg.paymentGateway === 'mock') problems.push('PAYMENT_GATEWAY must be razorpay or disabled in production (mock accepts forged payments)');
    if (cfg.paymentGateway === 'razorpay' && (!cfg.razorpay.keyId || !cfg.razorpay.keySecret || !cfg.razorpay.webhookSecret)) problems.push('PAYMENT_GATEWAY=razorpay needs RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET');
    if (cfg.otpMode === 'sms' && cfg.smsProvider === 'console') problems.push('OTP_MODE=sms needs SMS_PROVIDER=msg91 (the console provider sends nothing, so nobody could sign in)');
    if (cfg.smsProvider === 'msg91' && (!cfg.msg91.authKey || !cfg.msg91.templateId)) problems.push('SMS_PROVIDER=msg91 needs MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID');
    if (problems.length) throw new Error(`Invalid production configuration:\n- ${problems.join('\n- ')}`);
  }
  return cfg;
}
