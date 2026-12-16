/**
 * Starts the real API as a child process for another package's tests (the web apps render their
 * pages against it). In-memory PGlite with the demo seed, fixed OTP, random port. Import as
 * `@fixit/api/testing`. Node only.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface SpawnedApi {
  /** e.g. http://127.0.0.1:51234 */
  origin: string;
  /** e.g. http://127.0.0.1:51234/api/v1 */
  baseUrl: string;
  /** Everything the process wrote so far, for failure messages. */
  logs(): string;
  close(): Promise<void>;
}

export interface SpawnOptions {
  /** Extra environment for the API process. */
  env?: Record<string, string>;
  /** How long to wait for the process to report its address. Default 60 s (first PGlite start is slow). */
  timeoutMs?: number;
}

/** Demo logins loaded by the seed (same as the frontend mock). */
export const DEMO = { customerPhone: '9876543210', technicianPhone: '9876501234', otp: '123456', adminEmail: 'admin@fixit.in', superAdminEmail: 'super_admin@fixit.in', adminPassword: 'Admin@123' };

export async function spawnApi(opts: SpawnOptions = {}): Promise<SpawnedApi> {
  const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const require = createRequire(path.join(apiDir, 'package.json'));
  const tsxCli = path.join(path.dirname(require.resolve('tsx/package.json')), 'dist', 'cli.mjs');
  const timeoutMs = opts.timeoutMs ?? 60_000;

  const child = spawn(process.execPath, [tsxCli, 'src/server.ts'], {
    cwd: apiDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'development', HOST: '127.0.0.1', PORT: '0',
      DATABASE_URL: '', PGLITE_DIR: 'memory://', TEST_DATABASE_URL: '',
      SEED_ON_EMPTY: 'true', OTP_MODE: 'fixed', JWT_SECRET: '', CORS_ORIGINS: '*', LOG_LEVEL: 'info',
      ...opts.env,
    },
  });

  let out = '';
  const origin = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`API did not start within ${timeoutMs} ms. Output:\n${out}`)); }, timeoutMs);
    const onData = (chunk: Buffer) => {
      out += chunk.toString();
      const m = out.match(/listening on (http:\/\/[^\s"\\;]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]!); }
    };
    child.stdout!.on('data', onData);
    child.stderr!.on('data', onData);
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`API exited with code ${code} before it was ready. Output:\n${out}`)); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
  child.stdout!.on('data', (c: Buffer) => { out += c.toString(); });
  child.stderr!.on('data', (c: Buffer) => { out += c.toString(); });

  return {
    origin,
    baseUrl: `${origin}/api/v1`,
    logs: () => out,
    close: () => new Promise<void>((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 5_000).unref();
    }),
  };
}
