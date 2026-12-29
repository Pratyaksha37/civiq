import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const root = new URL('../apps/web/', import.meta.url);
const bundle = new URL('.next/standalone/apps/web/', root);
await mkdir(new URL('.next/', bundle), { recursive: true });
await cp(new URL('public/', root), new URL('public/', bundle), {
  recursive: true,
});
await cp(new URL('.next/static/', root), new URL('.next/static/', bundle), {
  recursive: true,
});
const child = spawn(
  process.execPath,
  [fileURLToPath(new URL('server.js', bundle))],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      HOSTNAME: '127.0.0.1',
      PORT: process.env.PORT ?? '3000',
    },
  },
);
process.once('SIGINT', () => child.kill('SIGINT'));
process.once('SIGTERM', () => child.kill('SIGTERM'));
child.once('exit', (code) => {
  process.exitCode = code ?? 1;
});
