import { spawnSync } from 'node:child_process';
import { API_URL } from '../support/env.ts';

function run(args: string[], env: Record<string, string> = {}): void {
  const result = spawnSync('pnpm', args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(['--filter', 'backend', 'build']);
run(['--filter', 'frontend', 'build'], { NEXT_DIST_DIR: '.next-e2e', API_URL });
