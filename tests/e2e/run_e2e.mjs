import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from './lib/server.mjs';
import { launchChromium, openTrackedPage } from './lib/browser.mjs';
import { buildTier1Tests } from './specs/tier1.e2e.mjs';
import { buildTier2Tests } from './specs/tier2.e2e.mjs';
import { buildTier3Tests } from './specs/tier3.e2e.mjs';
import { buildTier4Tests } from './specs/tier4.e2e.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    mode: 'final',
    screenshots: null,
    filter: null,
    timeout: 90000,
    report: null,
    shard: null,
  };

  for (const arg of argv) {
    if (arg.startsWith('--tier=')) opts.tier = arg.slice('--tier='.length).toLowerCase();
    else if (arg.startsWith('--mode=')) opts.mode = arg.slice('--mode='.length).toLowerCase();
    else if (arg.startsWith('--screenshots=')) opts.screenshots = path.resolve(arg.slice('--screenshots='.length));
    else if (arg.startsWith('--filter=')) opts.filter = arg.slice('--filter='.length).toLowerCase();
    else if (arg.startsWith('--timeout=')) opts.timeout = Math.max(2000, Number(arg.slice('--timeout='.length)) || 35000);
    else if (arg.startsWith('--report=')) opts.report = path.resolve(arg.slice('--report='.length));
    else if (arg.startsWith('--shard=')) opts.shard = arg.slice('--shard='.length);
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node tests/e2e/run_e2e.mjs [--tier=1|2|3|4|all] [--mode=final|m1] [--screenshots=<dir>] [--filter=<substr>] [--timeout=<ms>] [--report=<jsonPath>] [--shard=<i/N>]'
      );
      console.log('  --shard=i/N ne garde que les tests d\'index i-1 modulo N (round-robin) — utilisé par run_parallel.mjs');
      process.exit(0);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (!['1', '2', '3', '4', 'all'].includes(opts.tier)) {
    throw new Error(`Invalid --tier="${opts.tier}" (expected 1|2|3|4|all)`);
  }
  if (!['final', 'm1'].includes(opts.mode)) {
    throw new Error(`Invalid --mode="${opts.mode}" (expected final|m1)`);
  }
  if (opts.shard !== null) {
    const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(opts.shard);
    if (!m || Number(m[1]) > Number(m[2])) {
      throw new Error(`Invalid --shard="${opts.shard}" (expected i/N with 1 <= i <= N)`);
    }
    opts.shardIndex = Number(m[1]);
    opts.shardCount = Number(m[2]);
  }
  return opts;
}

function validateSuiteRegistry(allTests) {
  const seen = new Set();
  for (const test of allTests) {
    if (!test.id || typeof test.run !== 'function') {
      throw new Error(`Invalid test definition: ${JSON.stringify(test)}`);
    }
    if (seen.has(test.id)) {
      throw new Error(`Duplicate test ID detected: ${test.id}`);
    }
    seen.add(test.id);
  }
}

async function runWithTimeout(promise, ms, label) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms in ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  const tierMap = {
    1: buildTier1Tests(DIST_DIR),
    2: buildTier2Tests(),
    3: buildTier3Tests(),
    4: buildTier4Tests(),
  };

  const fullSuite = [...tierMap[1], ...tierMap[2], ...tierMap[3], ...tierMap[4]];
  validateSuiteRegistry(fullSuite);

  let selected = opts.tier === 'all' ? fullSuite : tierMap[Number(opts.tier)];
  if (opts.filter) {
    selected = selected.filter(
      (t) => t.id.toLowerCase().includes(opts.filter) || t.title.toLowerCase().includes(opts.filter)
    );
  }

  if (opts.shard !== null) {
    // Round-robin : répartition équilibrée des tiers entre shards (les tests d'un même
    // feature restent contigus, on les étale plutôt que de couper en tranches contiguës).
    const { shardIndex, shardCount } = opts;
    selected = selected.filter((_, idx) => idx % shardCount === shardIndex - 1);
    if (selected.length === 0) {
      // Un shard peut être vide (ex: moins de tests que de workers) : ce n'est pas un échec.
      console.log(
        `[E2E] Shard ${shardIndex}/${shardCount}: no tests matched (tier=${opts.tier}, filter=${opts.filter || 'none'}) — nothing to do`
      );
      if (opts.report) {
        fs.mkdirSync(path.dirname(opts.report), { recursive: true });
        fs.writeFileSync(
          opts.report,
          JSON.stringify(
            {
              summary: { mode: opts.mode, tier: opts.tier, shard: opts.shard, totalSelected: 0, passed: 0, failed: 0, skipped: 0, byTier: [] },
              results: [],
            },
            null,
            2
          ),
          'utf8'
        );
      }
      process.exit(0);
    }
  }

  if (selected.length === 0) {
    console.error(`No E2E tests matched (tier=${opts.tier}, filter=${opts.filter || 'none'})`);
    process.exit(1);
  }

  const shardLabel = opts.shard !== null ? ` | shard=${opts.shard}` : '';
  console.log(
    `[E2E] Starting suite: ${selected.length} test(s) selected | tier=${opts.tier} | mode=${opts.mode}${shardLabel} | dist=${DIST_DIR}`
  );

  const server = await startStaticServer(DIST_DIR);
  let browserOn = null;
  let browserOff = null;
  const results = [];

  try {
    const getBrowserOn = async () => {
      if (!browserOn) browserOn = await launchChromium({ webgl2: true });
      return browserOn;
    };
    const getBrowserOff = async () => {
      if (!browserOff) browserOff = await launchChromium({ webgl2: false });
      return browserOff;
    };
    // Chrome limite le nombre de contextes WebGL actifs (~16) : au-dela, le navigateur crash.
    // On recycle les instances browser tous les 12 tests pour rester sous la limite.
    let testsSinceRecycle = 0;
    const recycleBrowsers = async () => {
      if (browserOn) { await browserOn.close().catch(() => {}); browserOn = null; }
      if (browserOff) { await browserOff.close().catch(() => {}); browserOff = null; }
      testsSinceRecycle = 0;
    };

    const ctx = {
      baseUrl: server.baseUrl,
      server,
      mode: opts.mode,
      screenshotDir: opts.screenshots,
      async openPage(options) {
        const b = await getBrowserOn();
        return openTrackedPage(b, options);
      },
      async openPageOff(options) {
        const b = await getBrowserOff();
        return openTrackedPage(b, options);
      },
    };

    for (const test of selected) {
      testsSinceRecycle++;
      if (testsSinceRecycle > 12) await recycleBrowsers();

      if (opts.mode === 'm1' && test.requires === 'final') {
        console.log(`SKIP  ${test.id} [T${test.tier}/${test.feature}] ${test.title} — SKIPPED (requires M3+M4)`);
        results.push({ id: test.id, tier: test.tier, feature: test.feature, status: 'SKIPPED', reason: 'requires M3+M4', durationMs: 0 });
        continue;
      }

      // Pre-warm the required browser instance before starting the per-test timeout clock
      if (test.webgl2 === false) {
        await getBrowserOff();
      } else {
        await getBrowserOn();
      }

      const timeoutMs = test.timeoutMs ?? opts.timeout;
      const start = Date.now();
      try {
        await runWithTimeout(test.run(ctx), timeoutMs, test.id);
        const durationMs = Date.now() - start;
        console.log(`PASS  ${test.id} [T${test.tier}/${test.feature}] (${durationMs}ms) ${test.title}`);
        results.push({ id: test.id, tier: test.tier, feature: test.feature, status: 'PASS', durationMs });
      } catch (err) {
        const durationMs = Date.now() - start;
        const msg = err?.message || String(err);
        console.error(`FAIL  ${test.id} [T${test.tier}/${test.feature}] (${durationMs}ms) ${test.title}\n      -> ${msg}`);
        results.push({ id: test.id, tier: test.tier, feature: test.feature, status: 'FAIL', error: msg, durationMs });
      }
    }
  } finally {
    if (browserOn) await browserOn.close().catch(() => {});
    if (browserOff) await browserOff.close().catch(() => {});
    await server.close().catch(() => {});
  }

  const summary = {
    mode: opts.mode,
    tier: opts.tier,
    totalSelected: results.length,
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    skipped: results.filter((r) => r.status === 'SKIPPED').length,
    byTier: [1, 2, 3, 4].map((tierNum) => {
      const items = results.filter((r) => r.tier === tierNum);
      return {
        tier: tierNum,
        total: items.length,
        passed: items.filter((r) => r.status === 'PASS').length,
        failed: items.filter((r) => r.status === 'FAIL').length,
        skipped: items.filter((r) => r.status === 'SKIPPED').length,
      };
    }),
  };

  console.log('\n[E2E] Summary:');
  for (const t of summary.byTier) {
    if (t.total > 0) {
      console.log(`  Tier ${t.tier}: ${t.passed} passed, ${t.failed} failed, ${t.skipped} skipped (total ${t.total})`);
    }
  }
  console.log(
    `  TOTAL : ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped (selected ${summary.totalSelected})`
  );

  if (opts.report) {
    fs.mkdirSync(path.dirname(opts.report), { recursive: true });
    fs.writeFileSync(opts.report, JSON.stringify({ summary, results }, null, 2), 'utf8');
  }

  if (summary.failed > 0) {
    process.exit(1);
  }
  if (opts.mode === 'final' && summary.skipped > 0) {
    console.error('[E2E] ERROR: Skipped tests are forbidden in --mode=final');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[E2E] Fatal harness error:', err?.stack || err);
  process.exit(1);
});
