const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const testDir = path.join(__dirname, 'test');
fs.rmSync(path.join(__dirname, 'dist-test'), { recursive: true, force: true });
const entryPoints = fs
  .readdirSync(testDir)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => path.join(testDir, f));

esbuild
  .build({
    entryPoints,
    bundle: true,
    outdir: 'dist-test',
    format: 'cjs',
    platform: 'node',
    target: 'node18',
    sourcemap: 'inline',
    logLevel: 'warning',
  })
  .catch(() => process.exit(1));
