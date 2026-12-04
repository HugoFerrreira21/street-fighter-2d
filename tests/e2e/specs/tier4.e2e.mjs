import assert from 'node:assert/strict';
import {
  STAGE_INFO,
  gotoFreshApp,
  seedStoredSettings,
  readStoredSettings,
  clickModeFromHome,
  selectFighters,
  advanceToStageSelect,
  selectStageCard,
  startFight,
  launchFullMatch,
  openSettingsModal,
  closeSettingsModal,
  holdKey,
  tapKey,
  openYuMaskWheel,
  driveMatchToEnd,
  captureArtifactScreenshot,
  waitSuperFlash,
  waitSuperBanner,
  maxMaeDuringSuperFlash,
  maxSuperCameraDelta,
  waitForFightReady,
} from '../lib/flows.mjs';
import {
  analyzePngStats,
  computePngMAE,
  analyzeCropWhiteSaturation,
  readHudCanvasMetrics,
} from '../lib/pixels.mjs';

export function buildTier4Tests() {
  return [
    {
      id: 'T4-01',
      tier: 4,
      feature: 'Scenario',
      title: 'Full PvE Session & Rematch: Home -> Sonya vs Aaren (Hard) -> Love Song Arena -> Match End -> Rematch -> Home',
      requires: 'final',
      timeoutMs: 160000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          assert.equal(await t.page.locator('#home-online-btn').isVisible(), false);
          assert.equal(await t.page.locator('#hud-online-btn').isVisible(), false);

          await clickModeFromHome(t.page, 'pve');
          await t.page.locator('#char-difficulty-select').selectOption('hard');
          await selectFighters(t.page, 'sonya', 'aaren');
          await advanceToStageSelect(t.page);
          await selectStageCard(t.page, 'love_song_arena');
          await startFight(t.page, { isFinal: true, waitActiveMs: 1800 });

          await driveMatchToEnd(t.page, { maxMs: 125000 });
          await t.page.locator('#end-rematch-btn').click();
          await t.page.waitForFunction(() => document.getElementById('match-end-overlay')?.hidden === true);
          await t.page.waitForTimeout(350);
          const hudReset = await readHudCanvasMetrics(t.page);
          assert.ok(hudReset.p1FillCols > 320 && hudReset.p2FillCols > 320);

          await t.page.locator('#hud-pause-btn').click();
          await t.page.locator('#pause-home-btn').click();
          assert.equal(await t.page.locator('#screen-home').isVisible(), true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T4-02',
      tier: 4,
      feature: 'Scenario',
      title: '2P Local Versus + Pause Menu Flow: Charlotte vs Yu -> Artemis Glade -> Dual Input -> Restart -> Stage Switch',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'local2p',
            p1: 'charlotte',
            p2: 'yu',
            stage: 'artemis_glade',
            isFinal: true,
            waitActiveMs: 1900,
          });
          await holdKey(t.page, 'KeyD', 500);
          await holdKey(t.page, 'ArrowLeft', 500);
          await tapKey(t.page, 'KeyJ', 80);
          await tapKey(t.page, 'Numpad1', 80);

          await t.page.keyboard.press('Escape');
          await t.page.waitForSelector('#pause-modal[open]');
          await t.page.locator('#pause-restart-btn').click();
          await t.page.waitForTimeout(350);

          await t.page.locator('#hud-pause-btn').click();
          await t.page.locator('#pause-stage-btn').click();
          await selectStageCard(t.page, 'apollo_studio');
          await startFight(t.page, { isFinal: true, waitActiveMs: 1000 });

          const webglStats = await analyzePngStats(await t.page.locator('#webgl-canvas').screenshot());
          assert.ok(webglStats.stddevLuma > 6);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T4-03',
      tier: 4,
      feature: 'Scenario',
      title: 'Training Lab: Yu vs Aaren -> Debug Hitboxes (H) -> Mask Wheel Bear -> Dummy Modes -> Toggles -> Reset',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'yu',
            p2: 'aaren',
            stage: 'artemis_glade',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await t.page.keyboard.press('KeyH');
          await t.page.waitForTimeout(150);
          await openYuMaskWheel(t.page);
          await captureArtifactScreenshot(t.page, ctx.screenshotDir, '06_yu_mask_wheel_hitboxes.png');
          await tapKey(t.page, 'KeyW', 80);

          for (const dummy of ['stand', 'crouch', 'block_all', 'counter_jab']) {
            await t.page.locator('#train-dummy-select').selectOption(dummy);
            await holdKey(t.page, 'KeyD', 250);
            await tapKey(t.page, 'KeyJ', 70);
          }

          await t.page.locator('#train-framedata-btn').click();
          await t.page.locator('#train-inputs-btn').click();
          await t.page.locator('#train-reset-btn').click();
          const hud = await readHudCanvasMetrics(t.page);
          assert.ok(hud.arenaBoxes.greenDominant > 100, 'Hitboxes should remain active');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T4-04',
      tier: 4,
      feature: 'Scenario',
      title: '3-Arena Visual Showcase & Screenshot Grid (Home, Char, Stage, Settings, 3 Arenas at quality=haut)',
      requires: 'final',
      timeoutMs: 90000,
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 1280, height: 720 } });
        await seedStoredSettings(t.page, { quality: 'haut' });
        const stageShots = {};
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await captureArtifactScreenshot(t.page, ctx.screenshotDir, '01_home.png');

          await openSettingsModal(t.page);
          await captureArtifactScreenshot(t.page, ctx.screenshotDir, '04_settings_quality.png');
          await closeSettingsModal(t.page);

          await clickModeFromHome(t.page, 'training');
          await selectFighters(t.page, 'sonya', 'charlotte');
          await captureArtifactScreenshot(t.page, ctx.screenshotDir, '02_char_select.png');

          await advanceToStageSelect(t.page);
          await captureArtifactScreenshot(t.page, ctx.screenshotDir, '03_stage_select.png');

          for (let i = 0; i < STAGE_INFO.length; i++) {
            const st = STAGE_INFO[i];
            if (i > 0) {
              await t.page.locator('#hud-pause-btn').click();
              await t.page.locator('#pause-stage-btn').click();
            }
            await selectStageCard(t.page, st.id);
            await startFight(t.page, { isFinal: true, waitActiveMs: 1400 });
            await captureArtifactScreenshot(t.page, ctx.screenshotDir, `05_arena_${st.id}.png`);

            const canvasPng = await t.page.locator('#webgl-canvas').screenshot();
            stageShots[st.id] = canvasPng;
            const stats = await analyzePngStats(canvasPng);
            assert.ok(stats.stddevLuma > 6, `${st.id} rendered blank`);

            const faceBand = await analyzeCropWhiteSaturation(canvasPng, {
              leftFrac: 0.25,
              topFrac: 0.28,
              widthFrac: 0.5,
              heightFrac: 0.32,
            });
            assert.ok(faceBand.highWhiteRatio < 0.12, `${st.id} bloom blowout (${faceBand.highWhiteRatio.toFixed(3)})`);
          }

          assert.ok((await computePngMAE(stageShots.love_song_arena, stageShots.artemis_glade)) > 12);
          assert.ok((await computePngMAE(stageShots.artemis_glade, stageShots.apollo_studio)) > 12);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T4-05',
      tier: 4,
      feature: 'Scenario',
      title: 'Super Cinematic & Camera Recovery Across All 4 Fighters (Sonya, Charlotte+Charles, Yu, Aaren Koglog)',
      requires: 'final',
      timeoutMs: 120000,
      async run(ctx) {
        const fighters = ['sonya', 'charlotte', 'yu', 'aaren'];
        const t = await ctx.openPage();
        try {
          for (let i = 0; i < fighters.length; i++) {
            const p1 = fighters[i];
            // Match frais par fighter (gotoFreshApp) : fiable et isolé, comme les sondes de validation
            await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
              mode: 'training',
              p1,
              p2: 'aaren',
              stage: 'love_song_arena',
              isFinal: true,
              waitActiveMs: 1200,
            });
            const pre = await t.page.locator('#webgl-canvas').screenshot();
            await t.page.keyboard.down('KeyF');
            await waitSuperBanner(t.page); // lève un timeout si la bannière Super n'est jamais dessinée
            if (p1 === 'charlotte') {
              await captureArtifactScreenshot(t.page, ctx.screenshotDir, '07_super_cinematic_charlotte.png');
            }
            const camDelta = await maxSuperCameraDelta(t.page); // échantillon pendant le flash
            const maeMid = await maxMaeDuringSuperFlash(t.page, pre, { earlyStopMae: 8 });
            await t.page.keyboard.up('KeyF');
            assert.ok(
              maeMid > 6 || camDelta > 0.1,
              `${p1} Super camera shift missing (MAE=${maeMid.toFixed(2)}, camDelta=${camDelta.toFixed(3)})`
            );

            // Recovery : après le flash, la caméra doit revenir vers sa position 2.5D calibrée (delta ~ 0)
            await t.page.waitForTimeout(2200);
            const camDeltaAfter = await t.page.evaluate(() => {
              const g = window.__sfGame;
              const dir = g?.cameraDirector;
              const cam = dir?.camera;
              if (!cam || !dir) return 1;
              const baseZ = dir.baseZ || 1;
              return Math.abs(cam.position.z - baseZ) / Math.abs(baseZ) + Math.abs(cam.rotation.z);
            });
            assert.ok(
              camDeltaAfter < Math.max(0.08, camDelta * 0.5),
              `${p1} camera should recover after Super (camDelta=${camDelta.toFixed(3)} -> camDeltaAfter=${camDeltaAfter.toFixed(3)})`
            );
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T4-06',
      tier: 4,
      feature: 'Scenario',
      title: 'Settings, Quality Round-Trip, Keybind Remap & Legacy Storage Migration Recovery',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, {
          selectedP1: 'ryu',
          selectedP2: 'alivia',
          selectedStageId: 'yu_forest',
          quality: 'bas',
        });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const migrated = await readStoredSettings(t.page);
          assert.equal(migrated?.selectedP1, 'sonya');
          assert.equal(migrated?.selectedP2, 'charlotte');
          assert.equal(migrated?.selectedStageId, 'artemis_glade');

          await openSettingsModal(t.page);
          await t.page.locator('#setting-quality').selectOption('haut');
          await t.page.locator('#set-sfx-vol').fill('40');
          await t.page.locator('#set-sfx-vol').dispatchEvent('input');
          await t.page.locator('#remap-grid .remap-btn').filter({ hasText: /light|léger/i }).first().click();
          await t.page.keyboard.press('KeyU');
          await closeSettingsModal(t.page);

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          const reloaded = await readStoredSettings(t.page);
          assert.equal(reloaded?.quality, 'haut');
          assert.equal(reloaded?.keybinds?.p1?.light, 'KeyU');

          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#setting-quality').inputValue(), 'haut');
          assert.equal(await t.page.locator('#set-sfx-vol').inputValue(), '40');
          assert.equal(await t.page.locator('#set-sfx-vol-val').textContent(), '40%');
          await closeSettingsModal(t.page);

          await clickModeFromHome(t.page, 'training');
          await advanceToStageSelect(t.page);
          await startFight(t.page, { isFinal: true, waitActiveMs: 1200 });
          await holdKey(t.page, 'KeyD', 650);
          const before = await readHudCanvasMetrics(t.page);
          await tapKey(t.page, 'KeyU', 80);
          await t.page.waitForTimeout(200);
          const after = await readHudCanvasMetrics(t.page);
          assert.ok(after.p2FillCols < before.p2FillCols || after.trainingFrameData.hash !== before.trainingFrameData.hash);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T4-07',
      tier: 4,
      feature: 'Scenario',
      title: 'No-WebGL2 Explicit Error & Hardware Recovery: block WebGL2 -> verify #webgl-error-overlay -> restore -> Retry boots cleanly',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({
          initScript: () => {
            if (!window.sessionStorage.getItem('__e2e_webgl2_restored')) {
              const orig = HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext = function (type, attrs) {
                if (type === 'webgl2' || type === 'experimental-webgl2') return null;
                return orig.call(this, type, attrs);
              };
            }
          },
        });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const blocked = await t.page.evaluate(() => ({
            errHidden: document.getElementById('webgl-error-overlay')?.hidden,
            errVisible: document.getElementById('webgl-error-overlay')?.classList.contains('visible'),
            rosterLen: document.querySelectorAll('#p1-roster .char-btn').length,
          }));
          assert.equal(blocked.errHidden, false);
          assert.equal(blocked.errVisible, true);
          assert.equal(blocked.rosterLen, 0);

          await t.page.evaluate(() => window.sessionStorage.setItem('__e2e_webgl2_restored', '1'));
          await Promise.all([
            t.page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
            t.page.locator('#webgl-retry-btn').click(),
          ]);
          await t.page.waitForSelector('#screen-home:not([hidden])');
          assert.equal(await t.page.locator('#webgl-error-overlay').evaluate((el) => el.hidden), true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
  ];
}
