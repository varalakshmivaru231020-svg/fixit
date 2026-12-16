// Shell-agnostic build: typecheck, then bundle. (pnpm's script-shell may be PowerShell 5.1, where `&&` is invalid.)
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
function bin(pkg, name) {
  const pkgPath = require.resolve(`${pkg}/package.json`);
  const b = require(pkgPath).bin;
  return join(dirname(pkgPath), typeof b === 'string' ? b : b[name]);
}
const steps = [[bin('typescript', 'tsc'), ['-p', 'tsconfig.json']], [bin('vite', 'vite'), ['build']]];
for (const [file, args] of steps) {
  const r = spawnSync(process.execPath, [file, ...args], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
