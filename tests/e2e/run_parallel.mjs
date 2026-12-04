#!/usr/bin/env node
/**
 * Driver E2E parallèle : lance N instances de run_e2e.mjs (--shard=i/N, round-robin)
 * en concurrence sur la même machine, préfixe leurs logs, fusionne leurs rapports et
 * sert de point d'entrée unique (code de sortie != 0 dès qu'un test échoue).
 *
 * Usage :
 *   E2E_GPU=1 node tests/e2e/run_parallel.mjs --workers=3 [--tier=all] [--mode=final]
 *        [--filter=<substr>] [--timeout=<ms>] [--screenshots=<dir>] [--report=<jsonPath>]
 *
 * Chaque shard démarre son propre serveur statique éphémère + ses propres Chromium :
 * aucun conflit de port. Les workers héritent de E2E_GPU (vrai GPU D3D11 recommandé).
 *
 * Guide workers : 3 = bon compromis sur GPU intégré (6 cœurs logiques, Intel UHD) ;
 * le rendu D3D11 est partagé entre les Chromium, le gain réel est ~2-2.5x, pas Nx.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUNNER = path.join(__dirname, 'run_e2e.mjs');

const HELP = `Usage: node tests/e2e/run_parallel.mjs [--workers=N] [--deadline-min=M] [autres args run_e2e.mjs]
  --workers=N       Nombre de shards en parallèle (défaut: 3)
  --deadline-min=M  Watchdog global en minutes, tue les shards au-delà (défaut: 90)
  --report=<path>   Rapport JSON fusionné (écrit par le driver, pas par les shards)
  Les autres arguments (--tier=, --mode=, --filter=, --timeout=, --screenshots=)
  sont transmis tels quels à chaque shard. --shard est refusé (géré par le driver).`;

function parseArgs(argv) {
  const opts = { workers: 3, deadlineMin: 90, report: null, passthrough: [] };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      console.log(HELP);
      process.exit(0);
    } else if (arg.startsWith('--workers=')) {
      const n = Number(arg.slice('--workers='.length));
      if (!Number.isInteger(n) || n < 1 || n > 16) {
        throw new Error(`Invalid --workers value (expected integer 1-16): ${arg}`);
      }
      opts.workers = n;
    } else if (arg.startsWith('--deadline-min=')) {
      const m = Number(arg.slice('--deadline-min='.length));
      if (!Number.isFinite(m) || m <= 0) {
        throw new Error(`Invalid --deadline-min value: ${arg}`);
      }
      opts.deadlineMin = m;
    } else if (arg.startsWith('--report=')) {
      // Intercepté : chaque shard écrit son rapport dans un tmpdir, le driver fusionne.
      opts.report = path.resolve(arg.slice('--report='.length));
    } else if (arg.startsWith('--shard=')) {
      throw new Error('--shard is managed by run_parallel.mjs itself; remove it from the command line');
    } else {
      opts.passthrough.push(arg);
    }
  }
  return opts;
}

function trackShard(index, child, reportPath) {
  const prefix = `[W${index}] `;
  const pipe = (stream, write) => {
    const rl = readline.createInterface({ input: stream });
    rl.on('line', (line) => write(prefix + line));
  };
  pipe(child.stdout, (line) => process.stdout.write(line + '\n'));
  pipe(child.stderr, (line) => process.stderr.write(line + '\n'));
  return new Promise((resolve) => {
    child.once('error', (err) => resolve({ index, code: null, error: err?.message || String(err), reportPath }));
    child.once('close', (code) => resolve({ index, code, reportPath }));
  });
}

function readShardReport(reportPath) {
  try {
    return JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch {
    return null;
  }
}

function mergeShards(outcomes) {
  const results = [];
  for (const outcome of outcomes) {
    const report = readShardReport(outcome.reportPath);
    if (report && Array.isArray(report.results)) {
      results.push(...report.results);
    } else if (outcome.code === 0) {
      // Shard vide (aucun test dans ce round-robin) : rapport déjà écrit ou rien à faire.
    } else {
      // Crash du shard avant écriture du rapport (ex: erreur fatale du harness).
      results.push({
        id: `SHARD-${outcome.index}-CRASHED`,
        tier: 0,
        feature: 'HARNESS',
        status: 'FAIL',
        error: `Shard ${outcome.index} exited with code ${outcome.code} without writing a report${outcome.error ? ` (${outcome.error})` : ''}`,
        durationMs: 0,
      });
    }
  }
  results.sort((a, b) => (a.tier || 0) - (b.tier || 0) || String(a.id).localeCompare(String(b.id)));
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-e2e-shards-'));
  const startedAt = Date.now();
  console.log(
    `[E2E-PAR] Starting ${opts.workers} parallel shard(s) of run_e2e.mjs` +
      (opts.passthrough.length ? ` | passthrough: ${opts.passthrough.join(' ')}` : '') +
      (opts.report ? ` | merged report: ${opts.report}` : '')
  );

  const children = [];
  const tracked = [];
  for (let i = 1; i <= opts.workers; i++) {
    const shardReport = path.join(tmpDir, `shard-${i}.json`);
    const child = spawn(
      process.execPath,
      [RUNNER, `--shard=${i}/${opts.workers}`, `--report=${shardReport}`, ...opts.passthrough],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    children.push(child);
    tracked.push(trackShard(i, child, shardReport));
  }

  const killAll = (reason) => {
    console.error(`[E2E-PAR] ${reason} — killing all shard processes`);
    for (const child of children) {
      try {
        child.kill();
      } catch {}
    }
  };
  const onSigint = () => {
    killAll('SIGINT received');
    process.exit(130);
  };
  process.on('SIGINT', onSigint);

  let watchdogFired = false;
  const watchdog = setTimeout(() => {
    watchdogFired = true;
    killAll(`Global deadline of ${opts.deadlineMin} min exceeded`);
  }, opts.deadlineMin * 60_000);

  let outcomes;
  try {
    outcomes = await Promise.all(tracked);
  } finally {
    clearTimeout(watchdog);
    process.removeListener('SIGINT', onSigint);
  }

  const results = mergeShards(outcomes);
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIPPED').length;
  const modes = new Set(outcomes.map((o) => readShardReport(o.reportPath)?.summary?.mode).filter(Boolean));
  const modeLabel = modes.size === 1 ? [...modes][0] : opts.passthrough.find((a) => a.startsWith('--mode='))?.slice(7) || 'final';

  const summary = {
    mode: modeLabel,
    workers: opts.workers,
    totalSelected: results.length,
    passed,
    failed,
    skipped,
    wallMs: Date.now() - startedAt,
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

  console.log(`\n[E2E-PAR] Summary (workers=${opts.workers}, wall=${(summary.wallMs / 1000).toFixed(1)}s):`);
  for (const t of summary.byTier) {
    if (t.total > 0) {
      console.log(`  Tier ${t.tier}: ${t.passed} passed, ${t.failed} failed, ${t.skipped} skipped (total ${t.total})`);
    }
  }
  console.log(`  TOTAL : ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped (selected ${summary.totalSelected})`);

  const failures = results.filter((r) => r.status === 'FAIL');
  if (failures.length > 0) {
    console.log('  Failures:');
    for (const f of failures) {
      const msg = (f.error || '').split('\n')[0].slice(0, 160);
      console.log(`   - ${f.id} [T${f.tier}/${f.feature}] ${msg}`);
    }
  }
  if (watchdogFired) {
    console.error('  WARNING: results are partial (global deadline exceeded)');
  }

  try {
    if (opts.report) {
      fs.mkdirSync(path.dirname(opts.report), { recursive: true });
      fs.writeFileSync(opts.report, JSON.stringify({ summary, results }, null, 2), 'utf8');
      console.log(`[E2E-PAR] Merged report written to ${opts.report}`);
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }

  if (summary.failed > 0 || watchdogFired) process.exit(1);
  if (summary.mode === 'final' && summary.skipped > 0) {
    console.error('[E2E-PAR] ERROR: Skipped tests are forbidden in --mode=final');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[E2E-PAR] Fatal harness error:', err?.stack || err);
  process.exit(1);
});
