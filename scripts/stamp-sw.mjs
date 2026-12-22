// Post-build: stamp dist/sw.js with a build ID derived from the build output.
// Same output => same ID (no needless SW updates); any change => new sw.js bytes => clients update.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const swPath = join(dist, 'sw.js');
const PLACEHOLDER = '__LERNI_BUILD_ID__';
const PRECACHE_PLACEHOLDER = '/*__LERNI_PRECACHE__*/';

if (!existsSync(swPath)) {
  console.error('[stamp-sw] dist/sw.js not found — did the build run?');
  process.exit(1);
}

const hash = createHash('sha256');
const walk = (dir) => {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (full !== swPath) {
      hash.update(relative(dist, full));
      hash.update(readFileSync(full));
    }
  }
};
walk(dist);
const buildId = hash.digest('hex').slice(0, 12);

const assetsDir = join(dist, 'assets');
const assets = existsSync(assetsDir)
  ? readdirSync(assetsDir)
      .filter((name) => /\.(js|css|woff2?|svg|png|jpe?g|webp|avif)$/.test(name))
      .sort()
      .map((name) => `assets/${name}`)
  : [];

const sw = readFileSync(swPath, 'utf8');
for (const ph of [PLACEHOLDER, PRECACHE_PLACEHOLDER]) {
  if (!sw.includes(ph)) {
    console.error(`[stamp-sw] placeholder ${ph} missing from dist/sw.js`);
    process.exit(1);
  }
}
writeFileSync(
  swPath,
  sw.replaceAll(PLACEHOLDER, buildId).replace(PRECACHE_PLACEHOLDER, assets.map((a) => JSON.stringify(a)).join(','))
);
console.log(`[stamp-sw] dist/sw.js stamped with build ${buildId}, ${assets.length} precached assets`);
