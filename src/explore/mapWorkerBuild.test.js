import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';

test('production map uses the original MapLibre worker', { timeout: 120000 }, () => {
  const output = mkdtempSync(join(tmpdir(), 'tripsplit-map-build-'));
  try {
    execFileSync(process.execPath, [
      resolve('node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', output
    ], { cwd: process.cwd(), stdio: 'pipe' });
    const assets = join(output, 'assets');
    const files = readdirSync(assets);
    const worker = files.find((name) => /^maplibre-gl-worker-.*\.mjs$/.test(name));
    const wrapper = files.find((name) => /^maplibre-gl-worker-.*\.js$/.test(name));
    const map = files.find((name) => /^ExploreMap-.*\.js$/.test(name));
    assert.ok(worker && wrapper && map, 'Production map worker assets must exist');
    assert.deepEqual(readFileSync(join(assets, worker)), readFileSync(resolve('node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs')));
    assert.ok(readFileSync(join(assets, wrapper), 'utf8').includes(worker));
    assert.ok(readFileSync(join(assets, map), 'utf8').includes(wrapper));
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});
