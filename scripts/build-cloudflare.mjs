import { spawnSync } from 'node:child_process';
const result = spawnSync(process.execPath, ['node_modules/astro/bin/astro.mjs','build'], {stdio:'inherit',env:{...process.env,BUILD_TARGET:'cloudflare'}});
process.exitCode = result.status ?? 1;
