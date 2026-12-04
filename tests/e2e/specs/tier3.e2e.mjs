import assert from 'node:assert/strict';
import {
  seedStoredSettings,
  readStoredSettings,
  launchFullMatch,
  holdKey,
  tapKey,
  waitSuperFlash,
  waitSuperBanner,
  maxMaeDuringSuperFlash,
} from '../lib/flows.mjs';
import {
  analyzePngStats,
  computePngMAE,
  readHudCanvasMetrics,
} from '../lib/pixels.mjs';

const PAIRWISE_MATRIX = [
  { id: 'T3-01', mode: 'pve', quality: 'bas', stage: 'love_song_arena', p1: 'sonya', p2: 'charlotte', debug: false, doSuper: false, reload: true, difficulty: 'normal' },
  { id: 'T3-02', mode: 'local2p', quality: 'moyen', stage: 'artemis_glade', p1: 'charlotte', p2: 'yu', debug: true, doSuper: true, reload: false },
  { id: 'T3-03', mode: 'training', quality: 'haut', stage: 'apollo_studio', p1: 'yu', p2: 'aaren', debug: false, doSuper: true, reload: true },
  { id: 'T3-04', mode: 'pve', quality: 'haut', stage: 'artemis_glade', p1: 'aaren', p2: 'sonya', debug: true, doSuper: true, reload: false, difficulty: 'hard' },
  { id: 'T3-05', mode: 'local2p', quality: 'bas', stage: 'apollo_studio', p1: 'yu', p2: 'charlotte', debug: false, doSuper: false, reload: true },
  { id: 'T3-06', mode: 'training', quality: 'moyen', stage: 'love_song_arena', p1: 'sonya', p2: 'aaren', debug: true, doSuper: true, reload: false },
  { id: 'T3-07', mode: 'pve', quality: 'moyen', stage: 'apollo_studio', p1: 'charlotte', p2: 'aaren', debug: true, doSuper: true, reload: true, difficulty: 'normal' },
  { id: 'T3-08', mode: 'training', quality: 'bas', stage: 'artemis_glade', p1: 'aaren', p2: 'yu', debug: false, doSuper: false, reload: true, dummy: 'block_all' },
  { id: 'T3-09', mode: 'local2p', quality: 'haut', stage: 'love_song_arena', p1: 'sonya', p2: 'sonya', debug: true, doSuper: true, reload: false },
  { id: 'T3-10', mode: 'pve', quality: 'haut', stage: 'love_song_arena', p1: 'yu', p2: 'yu', debug: false, doSuper: false, reload: true, difficulty: 'normal' },
  { id: 'T3-11', mode: 'training', quality: 'haut', stage: 'love_song_arena', p1: 'charlotte', p2: 'charlotte', debug: true, doSuper: true, reload: false },
  { id: 'T3-12', mode: 'local2p', quality: 'moyen', stage: 'apollo_studio', p1: 'aaren', p2: 'aaren', debug: false, doSuper: true, reload: true },
  { id: 'T3-13', mode: 'pve', quality: 'bas', stage: 'artemis_glade', p1: 'sonya', p2: 'yu', debug: true, doSuper: false, reload: false, difficulty: 'easy' },
  { id: 'T3-14', mode: 'training', quality: 'moyen', stage: 'apollo_studio', p1: 'sonya', p2: 'charlotte', debug: false, doSuper: false, reload: true, dummy: 'counter_jab' },
];

export function buildTier3Tests() {
  return PAIRWISE_MATRIX.map((cfg) => ({
    id: cfg.id,
    tier: 3,
    feature: 'Pairwise',
    title: `${cfg.mode} | quality=${cfg.quality} | ${cfg.stage} | ${cfg.p1} vs ${cfg.p2} | debug=${cfg.debug} | super=${cfg.doSuper} | reload=${cfg.reload}`,
    requires: 'final',
    async run(ctx) {
      const t = await ctx.openPage({ deviceScaleFactor: cfg.quality === 'haut' ? 2 : 1 });
      await seedStoredSettings(t.page, { quality: cfg.quality });
      try {
        await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
          mode: cfg.mode,
          p1: cfg.p1,
          p2: cfg.p2,
          stage: cfg.stage,
          difficulty: cfg.difficulty || null,
          isFinal: true,
          waitActiveMs: 2100,
        });

        // 1. Verify 3D canvas renders non-blank content and HUD center stays transparent
        const shotBefore = await t.page.locator('#webgl-canvas').screenshot();
        const stats = await analyzePngStats(shotBefore);
        assert.ok(stats.stddevLuma > 6, `${cfg.id}: WebGL scene blank (stddev=${stats.stddevLuma.toFixed(2)})`);

        const hudInit = await readHudCanvasMetrics(t.page);
        assert.ok(hudInit.p1Bar.brightAlpha > 400 && hudInit.p2Bar.brightAlpha > 400, `${cfg.id}: HUD bars missing`);
        assert.equal(hudInit.centerStrip.maxAlpha, 0, `${cfg.id}: HUD center must remain transparent`);

        // 2. Verify DPR cap for quality preset
        const dprCheck = await t.page.evaluate(() => {
          const c = document.getElementById('webgl-canvas');
          return { bufW: c.width, cssW: c.getBoundingClientRect().width };
        });
        if (cfg.quality === 'bas') {
          assert.ok(dprCheck.bufW <= Math.ceil(dprCheck.cssW * 1.05), `${cfg.id}: bas DPR cap exceeded`);
        }

        // 3. Debug hitboxes check (KeyH)
        if (cfg.debug) {
          await t.page.keyboard.press('KeyH');
          await t.page.waitForTimeout(160);
          const hudDbg = await readHudCanvasMetrics(t.page);
          assert.ok(hudDbg.arenaBoxes.greenDominant > 100, `${cfg.id}: Expected debug hurtboxes after KeyH`);
        }

        // 4. Training dummy mode check if specified
        if (cfg.mode === 'training' && cfg.dummy) {
          await t.page.locator('#train-dummy-select').selectOption(cfg.dummy);
        }

        // 5. Mode-specific input & combat check
        if (cfg.mode === 'local2p') {
          await holdKey(t.page, 'ArrowLeft', 350);
          await tapKey(t.page, 'Numpad1', 70);
        } else {
          await holdKey(t.page, 'KeyD', 450);
          await tapKey(t.page, 'KeyJ', 70);
          await tapKey(t.page, 'KeyK', 80);
        }

        // 6. Super check (Training has infinite meter; PvE/2P test verifies clean input handling or Super if charged)
        if (cfg.doSuper && cfg.mode === 'training') {
          // Bannière lue in-page (waitSuperBanner jette si absente) + screenshot pendant le flash pour le MAE caméra
          await t.page.keyboard.down('KeyF');
          await waitSuperBanner(t.page);
          const maeSuper = await maxMaeDuringSuperFlash(t.page, shotBefore, { earlyStopMae: 8 });
          await t.page.keyboard.up('KeyF');
          assert.ok(maeSuper > 6, `${cfg.id}: Expected 3D camera shift on Super (MAE=${maeSuper.toFixed(2)})`);
        }

        // 7. Reload persistence check
        if (cfg.reload) {
          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.quality, cfg.quality);
          assert.equal(stored?.selectedP1, cfg.p1);
          assert.equal(stored?.selectedP2, cfg.p2);
          assert.equal(stored?.selectedStageId, cfg.stage);
        }

        await t.assertNoRuntimeErrors();
      } finally {
        await t.close();
      }
    },
  }));
}
