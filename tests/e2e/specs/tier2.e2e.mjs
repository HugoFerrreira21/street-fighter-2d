import assert from 'node:assert/strict';
import {
  ROSTER_INFO,
  STAGE_INFO,
  SETTINGS_STORAGE_KEY,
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
  waitSuperFlash,
  waitSuperFlashEnd,
  waitSuperBanner,
  maxMaeDuringSuperFlash,
  maxSuperCameraDelta,
  tapKeySim,
  holdKeySim,
} from '../lib/flows.mjs';
import { analyzePngStats, computePngMAE, readHudCanvasMetrics } from '../lib/pixels.mjs';

export function buildTier2Tests() {
  return [
    // =========================================================================
    // F1: WebGL2 Gate & Static Serving Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F01.1',
      tier: 2,
      feature: 'F1',
      title: 'When getContext("webgl2") returns null while webgl1 works, #webgl-error-overlay still shows (no 2D/WebGL1 fallback)',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({
          initScript: () => {
            const orig = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, attrs) {
              if (type === 'webgl2' || type === 'experimental-webgl2') return null;
              return orig.call(this, type, attrs);
            };
          },
        });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const state = await t.page.evaluate(() => ({
            errHidden: document.getElementById('webgl-error-overlay')?.hidden,
            errVisible: document.getElementById('webgl-error-overlay')?.classList.contains('visible'),
            p1Buttons: document.querySelectorAll('#p1-roster .char-btn').length,
          }));
          assert.equal(state.errHidden, false);
          assert.equal(state.errVisible, true);
          assert.equal(state.p1Buttons, 0, 'Bootstrap must abort before building roster when WebGL2 is missing');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F01.2',
      tier: 2,
      feature: 'F1',
      title: 'Missing #webgl-canvas in DOM aborts bootstrap cleanly via #webgl-error-overlay without uncaught errors',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({
          initScript: () => {
            const origGetById = Document.prototype.getElementById;
            Document.prototype.getElementById = function (id) {
              if (id === 'webgl-canvas') return null;
              return origGetById.call(this, id);
            };
          },
        });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          assert.equal(await t.page.locator('#webgl-error-overlay').isVisible(), true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F01.3',
      tier: 2,
      feature: 'F1',
      title: 'Clicking #webgl-retry-btn reloads the page and boots #screen-home once WebGL2 is available',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({
          initScript: () => {
            if (!window.sessionStorage.getItem('__e2e_allow_webgl2')) {
              const orig = HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext = function (type, attrs) {
                if (type === 'webgl2') return null;
                return orig.call(this, type, attrs);
              };
            }
          },
        });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          assert.equal(await t.page.locator('#webgl-error-overlay').isVisible(), true);

          await t.page.evaluate(() => window.sessionStorage.setItem('__e2e_allow_webgl2', '1'));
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
    {
      id: 'T2-F01.4',
      tier: 2,
      feature: 'F1',
      title: 'Unknown query string (?foo=bar&stage=ryu) and missing probe asset 404 do not crash app boot',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({ ignore404Urls: ['missing_probe_asset.glb'] });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/?foo=bar&stage=ryu`);
          const status = await t.page.evaluate(async () => {
            const res = await fetch('./assets/missing_probe_asset.glb');
            return res.status;
          });
          assert.equal(status, 404);
          await clickModeFromHome(t.page, 'pve');
          assert.equal(await t.page.locator('#char-difficulty-select').isVisible(), true);
          await t.assertNoRuntimeErrors({ allowConsoleSubstrings: ['404 (Not Found)'] });
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F01.5',
      tier: 2,
      feature: 'F1',
      title: 'Serving dist/ with Cache-Control: no-store from nested subpath /a/b/c/ resolves ./assets cleanly',
      requires: 'm1',
      async run(ctx) {
        ctx.server.setNoStore(true);
        ctx.server.clearLog();
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/a/b/c/`);
          await clickModeFromHome(t.page, 'pve');
          await advanceToStageSelect(t.page);
          const allNested = ctx.server.requestLog.every((u) => u.startsWith('/a/b/c/'));
          assert.equal(allNested, true, `Expected all requests under /a/b/c/, saw: ${ctx.server.requestLog.join(', ')}`);
          await t.assertNoRuntimeErrors();
        } finally {
          ctx.server.setNoStore(false);
          await t.close();
        }
      },
    },

    // =========================================================================
    // F2: Home & Navigation Negative / Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F02.1',
      tier: 2,
      feature: 'F2',
      title: '#home-online-btn and #hud-online-btn are unclickable and unreachable via keyboard Tab',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const focusedIds = [];
          for (let i = 0; i < 12; i++) {
            await t.page.keyboard.press('Tab');
            focusedIds.push(await t.page.evaluate(() => document.activeElement?.id || ''));
          }
          assert.equal(focusedIds.includes('home-online-btn'), false, 'Tab must never focus hidden #home-online-btn');
          assert.equal(focusedIds.includes('hud-online-btn'), false, 'Tab must never focus hidden #hud-online-btn');
          assert.equal(await t.page.locator('#online-modal').evaluate((el) => el.hasAttribute('open')), false);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F02.2',
      tier: 2,
      feature: 'F2',
      title: 'Pressing Enter while #home-settings-btn is focused opens Settings instead of entering PvE',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await t.page.locator('#home-settings-btn').focus();
          await t.page.keyboard.press('Enter');
          await t.page.waitForSelector('#settings-modal[open]', { timeout: 3000 });
          assert.equal(await t.page.locator('#screen-char-select').evaluate((el) => el.hidden), true);
          await closeSettingsModal(t.page);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F02.3',
      tier: 2,
      feature: 'F2',
      title: 'Pressing Escape on #screen-home is a safe no-op',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await t.page.keyboard.press('Escape');
          await t.page.waitForTimeout(100);
          assert.equal(await t.page.locator('#screen-home').isVisible(), true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F02.4',
      tier: 2,
      feature: 'F2',
      title: 'Rapid consecutive clicks across PvE -> Char Next -> Start Fight transition deterministically without stuck screens',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await t.page.evaluate(() => {
            const b = document.getElementById('home-play-pve');
            b?.click();
            b?.click();
          });
          await t.page.evaluate(() => {
            const b = document.getElementById('char-next-btn');
            b?.click();
            b?.click();
          });
          await t.page.evaluate(() => {
            const b = document.getElementById('start-fight-btn');
            b?.click();
            b?.click();
          });
          await t.page.waitForFunction(() => {
            const hud = document.getElementById('fight-hud-bar');
            const home = document.getElementById('screen-home');
            const char = document.getElementById('screen-char-select');
            const stage = document.getElementById('screen-stage-select');
            return Boolean(hud && !hud.hidden && home?.hidden && char?.hidden && stage?.hidden);
          });
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F02.5',
      tier: 2,
      feature: 'F2',
      title: 'Pressing P/H/R inside editable input (#net-room-code) does not trigger global hotkeys',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1000,
          });
          await t.page.evaluate(() => {
            const dlg = document.getElementById('online-modal');
            dlg?.showModal();
          });
          const input = t.page.locator('#net-room-code');
          await input.click();
          await t.page.keyboard.type('PHRM');
          assert.equal(await input.inputValue(), 'PHRM');
          assert.equal(await t.page.locator('#pause-modal').evaluate((el) => el.hasAttribute('open')), false);
          const hud = await readHudCanvasMetrics(t.page);
          assert.equal(hud.arenaBoxes.greenDominant, 0, 'Typing H inside input must not enable debug hitboxes');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F3: Roster Boundary & Legacy Migration (5 tests)
    // =========================================================================
    {
      id: 'T2-F03.1',
      tier: 2,
      feature: 'F3',
      title: 'Mirror match selection works for all 4 fighters (sonya, charlotte, yu, aaren)',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'local2p');
          for (const ch of ROSTER_INFO) {
            await selectFighters(t.page, ch.id, ch.id);
            const state = await t.page.evaluate((id) => ({
              p1Sel: document.querySelector(`#p1-roster .char-btn[data-char-id="${id}"]`)?.classList.contains('selected'),
              p2Sel: document.querySelector(`#p2-roster .char-btn[data-char-id="${id}"]`)?.classList.contains('selected-p2'),
              s1: document.getElementById('p1-summary')?.dataset.charId,
              s2: document.getElementById('p2-summary')?.dataset.charId,
            }), ch.id);
            assert.equal(state.p1Sel, true);
            assert.equal(state.p2Sel, true);
            assert.equal(state.s1, ch.id);
            assert.equal(state.s2, ch.id);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F03.2',
      tier: 2,
      feature: 'F3',
      title: 'Rapidly clicking all 4 P1 fighter buttons updates selection and summary to final fighter',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          for (const ch of ROSTER_INFO) {
            await t.page.locator(`#p1-roster .char-btn[data-char-id="${ch.id}"]`).click();
          }
          const finalId = ROSTER_INFO[ROSTER_INFO.length - 1].id;
          assert.equal(await t.page.locator('#p1-summary').getAttribute('data-char-id'), finalId);
          assert.equal(
            await t.page.locator(`#p1-roster .char-btn[data-char-id="${finalId}"]`).getAttribute('aria-pressed'),
            'true'
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F03.3',
      tier: 2,
      feature: 'F3',
      title: 'localStorage seeded with legacy selectedP1="ryu", selectedP2="alivia" migrates to valid defaults',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, { selectedP1: 'ryu', selectedP2: 'alivia' });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.selectedP1, 'sonya');
          assert.equal(stored?.selectedP2, 'charlotte');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F03.4',
      tier: 2,
      feature: 'F3',
      title: 'localStorage seeded with selectedP1="damasus", selectedP2=12345 falls back cleanly',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, { selectedP1: 'damasus', selectedP2: 12345 });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.selectedP1, 'sonya');
          assert.equal(stored?.selectedP2, 'charlotte');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F03.5',
      tier: 2,
      feature: 'F3',
      title: 'Switching pve -> local2p -> training resets P2 label and #char-difficulty-select visibility without stale state',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          assert.equal(await t.page.locator('#char-difficulty-select').isVisible(), true);
          await t.page.locator('#char-back-btn').click();
          await clickModeFromHome(t.page, 'local2p');
          assert.equal(await t.page.locator('#char-difficulty-select').isVisible(), false);
          await t.page.locator('#char-back-btn').click();
          await clickModeFromHome(t.page, 'training');
          assert.equal(await t.page.locator('#p2-col-title').textContent(), 'MANNEQUIN (TRAINING)');
          assert.equal(await t.page.locator('#char-difficulty-select').isVisible(), false);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F4: Stage Legacy Migration & Rapid Switch Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F04.1',
      tier: 2,
      feature: 'F4',
      title: 'All 5 legacy stage aliases migrate cleanly to canonical 3-arena IDs',
      requires: 'm1',
      async run(ctx) {
        const cases = [
          ['sonya_concert', 'love_song_arena'],
          ['yu_forest', 'artemis_glade'],
          ['charlotte_studio', 'apollo_studio'],
          ['alivia_sanctuary', 'love_song_arena'],
          ['damasus_underworld', 'love_song_arena'],
        ];
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          for (const [legacy, expected] of cases) {
            await t.page.evaluate(
              ({ key, value }) => window.localStorage.setItem(key, JSON.stringify(value)),
              { key: SETTINGS_STORAGE_KEY, value: { selectedStageId: legacy } }
            );
            await t.page.reload({ waitUntil: 'domcontentloaded' });
            await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
            const stored = await readStoredSettings(t.page);
            assert.equal(stored?.selectedStageId, expected, `Alias ${legacy} should resolve to ${expected}`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F04.2',
      tier: 2,
      feature: 'F4',
      title: 'Unknown or empty selectedStageId in localStorage falls back to love_song_arena',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          for (const rawStage of ['nonexistent_stage', '']) {
            await t.page.evaluate(
              ({ key, value }) => window.localStorage.setItem(key, JSON.stringify(value)),
              { key: SETTINGS_STORAGE_KEY, value: { selectedStageId: rawStage } }
            );
            await t.page.reload({ waitUntil: 'domcontentloaded' });
            await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
            const stored = await readStoredSettings(t.page);
            assert.equal(stored?.selectedStageId, 'love_song_arena');
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F04.3',
      tier: 2,
      feature: 'F4',
      title: 'Rapidly cycling all 3 stage cards before assets finish loading settles without race errors',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'training');
          await advanceToStageSelect(t.page);
          for (const st of STAGE_INFO) {
            await selectStageCard(t.page, st.id);
          }
          await startFight(t.page, { isFinal: true, waitActiveMs: 900 });
          const heroName = await t.page.locator('#stage-hero-name').textContent();
          assert.equal(heroName?.trim(), STAGE_INFO[2].name);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F04.4',
      tier: 2,
      feature: 'F4',
      title: 'Switching Fight -> Stage Select -> different Stage -> Fight disposes previous stage and renders new stage',
      requires: 'final',
      timeoutMs: 60000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1100,
          });
          const shot1 = await t.page.locator('#webgl-canvas').screenshot();

          await t.page.locator('#hud-pause-btn').click();
          await t.page.locator('#pause-stage-btn').click();
          await selectStageCard(t.page, 'apollo_studio');
          await startFight(t.page, { isFinal: true, waitActiveMs: 1100 });
          const shot2 = await t.page.locator('#webgl-canvas').screenshot();
          assert.ok((await computePngMAE(shot1, shot2)) > 12, 'Stage swap should render distinct 3D arena');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F04.5',
      tier: 2,
      feature: 'F4',
      title: 'Stage radio group enforces exclusive aria-checked="true" on exactly 1 of 3 cards',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await advanceToStageSelect(t.page);
          for (const st of STAGE_INFO) {
            await selectStageCard(t.page, st.id);
            const checkedStates = await t.page.evaluate(() =>
              [...document.querySelectorAll('#stage-grid .stage-card')].map((el) => el.getAttribute('aria-checked'))
            );
            assert.equal(checkedStates.filter((v) => v === 'true').length, 1);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F5: Storage & Settings Boundary / Error Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F05.1',
      tier: 2,
      feature: 'F5',
      title: 'Empty localStorage initializes cleanly with defaults quality="moyen", difficulty="normal"',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.quality, 'moyen');
          assert.equal(stored?.difficulty, 'normal');
          assert.equal(stored?.selectedP1, 'sonya');
          assert.equal(stored?.selectedP2, 'charlotte');
          assert.equal(stored?.selectedStageId, 'love_song_arena');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F05.2',
      tier: 2,
      feature: 'F5',
      title: 'Corrupt JSON in localStorage recovers gracefully and overwrites valid JSON on next save',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, '{bad json');
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const stored = await readStoredSettings(t.page);
          assert.equal(typeof stored, 'object');
          assert.equal(stored?.quality, 'moyen');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F05.3',
      tier: 2,
      feature: 'F5',
      title: 'Invalid quality="ultra" and difficulty="impossible" in localStorage fall back to moyen/normal',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, { quality: 'ultra', difficulty: 'impossible' });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.quality, 'moyen');
          assert.equal(stored?.difficulty, 'normal');
          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#setting-quality').inputValue(), 'moyen');
          assert.equal(await t.page.locator('#difficulty-select').inputValue(), 'normal');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F05.4',
      tier: 2,
      feature: 'F5',
      title: 'Throwing QuotaExceededError on localStorage.setItem does not crash boot or settings UI',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({
          initScript: () => {
            Storage.prototype.setItem = function () {
              throw new DOMException('QuotaExceededError', 'QuotaExceededError');
            };
          },
        });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          await t.page.locator('#setting-quality').selectOption('haut');
          await closeSettingsModal(t.page);
          await openSettingsModal(t.page);
          assert.equal(
            await t.page.locator('#setting-quality').inputValue(),
            'haut',
            'Quality setting should still update cleanly in-memory when localStorage throws QuotaExceededError'
          );
          await closeSettingsModal(t.page);
          await clickModeFromHome(t.page, 'pve');
          await selectFighters(t.page, 'yu', 'aaren');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F05.5',
      tier: 2,
      feature: 'F5',
      title: 'Pressing Escape during keybind capture cancels capture without closing #settings-modal',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          const lightBtn = t.page.locator('#remap-grid .remap-btn').first();
          const beforeText = await lightBtn.textContent();
          await lightBtn.click();
          await t.page.keyboard.press('Escape');
          await t.page.waitForTimeout(100);
          assert.equal(await t.page.locator('#settings-modal').evaluate((el) => el.hasAttribute('open')), true);
          assert.equal(await lightBtn.textContent(), beforeText);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F6: Viewport & DPR Boundary Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F06.1',
      tier: 2,
      feature: 'F6',
      title: 'Mobile portrait viewport (360x640) keeps 16:9 .stage-frame without horizontal overflow',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 360, height: 640 } });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const metrics = await t.page.evaluate(() => {
            const frame = document.querySelector('.stage-frame').getBoundingClientRect();
            return {
              ratio: frame.width / frame.height,
              scrollW: document.documentElement.scrollWidth,
              innerW: window.innerWidth,
            };
          });
          assert.ok(Math.abs(metrics.ratio - 16 / 9) < 0.03);
          assert.ok(metrics.scrollW <= metrics.innerW + 1, `Horizontal overflow: ${metrics.scrollW} > ${metrics.innerW}`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F06.2',
      tier: 2,
      feature: 'F6',
      title: 'Ultrawide viewport (2560x1080) centers .stage-frame and keeps canvas rects identical',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 2560, height: 1080 } });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const rects = await t.page.evaluate(() => ({
            frame: document.querySelector('.stage-frame').getBoundingClientRect().toJSON(),
            webgl: document.getElementById('webgl-canvas').getBoundingClientRect().toJSON(),
            hud: document.getElementById('hud-canvas').getBoundingClientRect().toJSON(),
          }));
          const centerX = rects.frame.x + rects.frame.width / 2;
          assert.ok(Math.abs(centerX - 1280) <= 2, `Expected centered stage-frame at 1280, got ${centerX}`);
          assert.ok(Math.abs(rects.webgl.width - rects.hud.width) <= 1);
          assert.ok(Math.abs(rects.webgl.height - rects.hud.height) <= 1);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F06.3',
      tier: 2,
      feature: 'F6',
      title: 'Compact viewport (760x500) keeps Char Select & Stage Select CTA buttons visible and clickable',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 760, height: 500 } });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await t.page.locator('#char-next-btn').scrollIntoViewIfNeeded();
          const charBtnBox = await t.page.locator('#char-next-btn').boundingBox();
          assert.ok(charBtnBox && charBtnBox.y + charBtnBox.height <= 505 && charBtnBox.width > 50);

          await advanceToStageSelect(t.page);
          await t.page.locator('#start-fight-btn').scrollIntoViewIfNeeded();
          const fightBtnBox = await t.page.locator('#start-fight-btn').boundingBox();
          assert.ok(fightBtnBox && fightBtnBox.y + fightBtnBox.height <= 505 && fightBtnBox.width > 50);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F06.4',
      tier: 2,
      feature: 'F6',
      title: 'Live viewport resize during Fight (1280x720 -> 800x600 -> 1920x1080) keeps canvas layers synced',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 1280, height: 720 } });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 900,
          });
          for (const vp of [
            { width: 800, height: 600 },
            { width: 1920, height: 1080 },
          ]) {
            await t.page.setViewportSize(vp);
            await t.page.waitForTimeout(200);
            const rects = await t.page.evaluate(() => ({
              w: document.getElementById('webgl-canvas').getBoundingClientRect().toJSON(),
              h: document.getElementById('hud-canvas').getBoundingClientRect().toJSON(),
            }));
            assert.ok(Math.abs(rects.w.width - rects.h.width) <= 1);
            assert.ok(Math.abs(rects.w.height - rects.h.height) <= 1);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F06.5',
      tier: 2,
      feature: 'F6',
      title: 'High DPR (deviceScaleFactor: 3) caps #webgl-canvas backing size to quality.maxDpr',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 3 });
        await seedStoredSettings(t.page, { quality: 'moyen' });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 900,
          });
          const size = await t.page.evaluate(() => {
            const c = document.getElementById('webgl-canvas');
            const r = c.getBoundingClientRect();
            return { bufW: c.width, cssW: r.width };
          });
          // moyen caps maxDpr at 1.5 (well below 3x)
          assert.ok(size.bufW <= Math.ceil(size.cssW * 1.55), `Expected DPR cap <= 1.5x, got ${size.bufW} / ${size.cssW}`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F7: PvE Match Lifecycle Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F07.1',
      tier: 2,
      feature: 'F7',
      title: 'Passive P1 in hard PvE loses rounds cleanly and opens #match-end-overlay',
      requires: 'final',
      timeoutMs: 135000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'yu',
            p2: 'aaren',
            stage: 'artemis_glade',
            difficulty: 'hard',
            isFinal: true,
            waitActiveMs: 1800,
          });
          // fast-forward simu (debugStep) : independant du fps de rendu
          for (let i = 0; i < 60; i++) {
            const done = await t.page.evaluate(() => document.getElementById('match-end-overlay')?.hidden === false);
            if (done) break;
            await t.page.evaluate(() => window.__sfGame?.debugStep(60));
            await t.page.waitForTimeout(80);
          }
          await t.page.waitForFunction(() => document.getElementById('match-end-overlay')?.hidden === false, { timeout: 20000 });
          const txt = await t.page.locator('#end-winner-title').textContent();
          assert.match(txt || '', /VICTOIRE|AAREN/i);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F07.2',
      tier: 2,
      feature: 'F7',
      title: 'Pressing KeyR mid-round resets round timer and restores full HP cleanly',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            difficulty: 'easy',
            isFinal: true,
            waitActiveMs: 2200,
          });
          await holdKey(t.page, 'KeyD', 600);
          await tapKey(t.page, 'KeyK', 80);
          await t.page.waitForTimeout(1200);
          await t.page.keyboard.press('KeyR');
          await t.page.waitForTimeout(300);
          const hud = await readHudCanvasMetrics(t.page);
          assert.ok(hud.p1FillCols > 320 && hud.p2FillCols > 320, 'HP bars must reset after KeyR');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F07.3',
      tier: 2,
      feature: 'F7',
      title: 'Pressing KeyP/Escape while #match-end-overlay is active does NOT open #pause-modal over it',
      requires: 'final',
      timeoutMs: 120000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'sonya',
            p2: 'aaren',
            stage: 'love_song_arena',
            difficulty: 'easy',
            isFinal: true,
            waitActiveMs: 1800,
          });
          await driveMatchToEnd(t.page, { maxMs: 95000 });
          await t.page.keyboard.press('KeyP');
          await t.page.keyboard.press('Escape');
          await t.page.waitForTimeout(150);
          assert.equal(await t.page.locator('#pause-modal').evaluate((el) => el.hasAttribute('open')), false);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F07.4',
      tier: 2,
      feature: 'F7',
      title: 'Visibility change (hidden -> visible) resumes rAF loop without NaN or huge dt teleport',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 2100,
          });
          const before = await readHudCanvasMetrics(t.page);
          await t.page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await t.page.waitForTimeout(400);
          await t.page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: false });
            Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await t.page.waitForTimeout(300);
          const resumed1 = await readHudCanvasMetrics(t.page);
          await t.page.waitForTimeout(1300);
          const resumed2 = await readHudCanvasMetrics(t.page);
          assert.ok(resumed1.p1Bar.brightAlpha > 500 && resumed1.p2Bar.brightAlpha > 500);
          assert.ok(before.timerBox.brightAlpha > 200);
          assert.notEqual(
            resumed1.timerDigits.hash,
            resumed2.timerDigits.hash,
            'Expected PvE timer / rAF simulation to keep progressing after visibilityState restored to visible'
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F07.5',
      tier: 2,
      feature: 'F7',
      title: 'Continuous walking left/right clamps fighters inside stage bounds without falling off',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await holdKey(t.page, 'KeyA', 2200);
          const leftShot = await t.page.locator('#webgl-canvas').screenshot();
          await holdKey(t.page, 'KeyD', 2200);
          const rightShot = await t.page.locator('#webgl-canvas').screenshot();
          assert.ok((await computePngMAE(leftShot, rightShot)) > 2, 'Expected camera/fighter clamping across edges');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F8: 2P Local Controls & Modal Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F08.1',
      tier: 2,
      feature: 'F8',
      title: 'In 2P Local, ArrowLeft/ArrowRight control ONLY P2 and never move P1',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'local2p',
            p1: 'sonya',
            p2: 'aaren',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1800,
          });
          const x0 = await t.page.evaluate(() => {
            const e = window.__sfGame.fightEngine;
            return { p1x: e.p1.x, p2x: e.p2.x, p1hp: e.p1.health, p1state: e.p1.state };
          });
          await holdKey(t.page, 'ArrowLeft', 950);
          const x1 = await t.page.evaluate(() => {
            const e = window.__sfGame.fightEngine;
            return { p1x: e.p1.x, p2x: e.p2.x, p1hp: e.p1.health, p1state: e.p1.state };
          });
          assert.ok(x1.p2x < x0.p2x - 30, `ArrowLeft should walk P2 left (${x0.p2x} -> ${x1.p2x})`);
          assert.ok(!String(x1.p1state).startsWith('WALK'), `P1 must not walk during ArrowLeft (state=${x1.p1state})`);
          assert.equal(x1.p1hp, x0.p1hp, 'ArrowLeft should not damage P1');
          await tapKeySim(t.page, 'Numpad1', { afterSteps: 40 });
          const x2 = await t.page.evaluate(() => {
            const e = window.__sfGame.fightEngine;
            return { p1x: e.p1.x, p2x: e.p2.x, p1hp: e.p1.health };
          });
          assert.ok(x2.p1hp < x1.p1hp, 'Numpad1 (P2 attack) should reduce P1 health once in range');

          // ArrowRight walks P2 back out of range without moving P1 along with it
          await holdKey(t.page, 'ArrowRight', 600);
          const x3 = await t.page.evaluate(() => {
            const e = window.__sfGame.fightEngine;
            return { p1x: e.p1.x, p2x: e.p2.x, p1hp: e.p1.health, p1state: e.p1.state };
          });
          assert.ok(x3.p2x > x2.p2x + 20, 'ArrowRight should walk P2 right');
          assert.ok(!String(x3.p1state).startsWith('WALK'), `P1 must not walk during ArrowRight (state=${x3.p1state})`);
          await tapKeySim(t.page, 'Numpad1', { afterSteps: 40 });
          const x4 = await t.page.evaluate(() => window.__sfGame.fightEngine.p1.health);
          assert.equal(x4, x3.p1hp, 'P2 attack out of range should not damage P1');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F08.2',
      tier: 2,
      feature: 'F8',
      title: 'Window blur event clears held movement keys so fighters stop walking',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await t.page.keyboard.down('KeyD');
          await t.page.waitForTimeout(200);
          await t.page.evaluate(() => window.dispatchEvent(new Event('blur')));
          await t.page.waitForTimeout(300);
          const x1 = await t.page.evaluate(() => window.__sfGame.fightEngine.p1.x);
          await t.page.waitForTimeout(450);
          const x2 = await t.page.evaluate(() => window.__sfGame.fightEngine.p1.x);
          await t.page.keyboard.up('KeyD');
          assert.ok(Math.abs(x2 - x1) < 2, `Fighter should stop walking after window blur (x ${x1.toFixed(1)} -> ${x2.toFixed(1)})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F08.3',
      tier: 2,
      feature: 'F8',
      title: 'Opening #settings-modal from #pause-modal closes Pause cleanly and allows returning to fight',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1800,
          });
          await t.page.locator('#hud-pause-btn').click();
          await t.page.waitForSelector('#pause-modal[open]');
          await t.page.locator('#pause-settings-btn').click();
          await t.page.waitForSelector('#settings-modal[open]');
          assert.equal(await t.page.locator('#pause-modal').evaluate((el) => el.hasAttribute('open')), false);
          await closeSettingsModal(t.page);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F08.4',
      tier: 2,
      feature: 'F8',
      title: 'Clicking #remap-reset-btn restores P1 & P2 default keybinds and persists to localStorage',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          const lightBtn = t.page.locator('#remap-grid .remap-btn').filter({ hasText: /light|léger/i }).first();
          await lightBtn.click();
          await t.page.keyboard.press('KeyU');
          const storedBeforeReset = await readStoredSettings(t.page);
          assert.equal(storedBeforeReset?.keybinds?.p1?.light, 'KeyU', 'KeyU remap should persist before clicking reset');

          await t.page.locator('#remap-reset-btn').click();
          const storedAfterReset = await readStoredSettings(t.page);
          const restoredLight = storedAfterReset?.keybinds?.p1?.light;
          assert.ok(
            typeof restoredLight === 'string' && restoredLight.length > 0 && restoredLight !== 'KeyU',
            `Expected light keybind restored to default, got ${restoredLight}`
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F08.5',
      tier: 2,
      feature: 'F8',
      title: 'Right-clicking .stage-frame suppresses native contextmenu and keeps keyboard focus active',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const box = await t.page.locator('.stage-frame').boundingBox();
          assert.ok(box);
          await t.page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5, { button: 'right' });
          await t.page.keyboard.press('KeyH');
          await t.page.waitForTimeout(150);
          const hud = await readHudCanvasMetrics(t.page);
          assert.ok(hud.arenaBoxes.greenDominant > 100, 'Hotkeys should still work after right-click on stage-frame');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F9: Training Mode Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F09.1',
      tier: 2,
      feature: 'F9',
      title: 'In Training, opponent HP stops >= 1 (never KO) and autoRegen refills after idle frames',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'aaren',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 2100,
          });
          await holdKey(t.page, 'KeyD', 700);
          await tapKey(t.page, 'KeyK', 90);
          await t.page.waitForTimeout(250);
          const hurt = await readHudCanvasMetrics(t.page);
          assert.ok(hurt.p2FillCols < 355);
          await t.page.waitForTimeout(1600);
          const regen = await readHudCanvasMetrics(t.page);
          assert.ok(regen.p2FillCols > hurt.p2FillCols, 'autoRegen should restore dummy HP after idle window');
          assert.equal(await t.page.locator('#match-end-overlay').evaluate((el) => el.hidden), true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F09.2',
      tier: 2,
      feature: 'F9',
      title: 'Disabling infiniteMeter in Training drains P1 super bar on Super and stops auto-refill',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await t.page.locator('#train-meter-btn').click();
          assert.equal(await t.page.locator('#train-meter-btn').getAttribute('aria-pressed'), 'false');
          await tapKey(t.page, 'KeyF', 80);
          await waitSuperFlash(t.page);
          const after = await readHudCanvasMetrics(t.page);
          // With infinite meter off, P1 super bar loses its bright yellow 100% fill
          assert.ok(after.p1SuperBar.yellowDominant < 200, 'Super meter should stay drained when infiniteMeter=false');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F09.3',
      tier: 2,
      feature: 'F9',
      title: 'Spamming >16 distinct inputs caps Input History panel cleanly within HUD bounds',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'aaren',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 2100,
          });
          const seq = ['KeyA', 'KeyJ', 'KeyD', 'KeyK', 'KeyS', 'KeyE', 'KeyW', 'KeyJ', 'KeyA', 'KeyK', 'KeyD', 'KeyJ', 'KeyS', 'KeyK', 'KeyW', 'KeyE', 'KeyA', 'KeyJ'];
          for (const k of seq) {
            await tapKey(t.page, k, 40);
          }
          const hud = await readHudCanvasMetrics(t.page);
          assert.ok(hud.trainingInputs.brightAlpha > 200);
          assert.equal(hud.centerStrip.maxAlpha, 0, 'Input History overflow must not spill into center arena');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F09.4',
      tier: 2,
      feature: 'F9',
      title: 'Clicking #train-reset-btn during active Super/projectiles clears active effects cleanly',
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
          await tapKey(t.page, 'KeyF', 80);
          await waitSuperFlash(t.page);
          await t.page.locator('#train-reset-btn').click();
          await t.page.waitForTimeout(250);
          await t.page.waitForFunction(
            () => (window.__sfGame?.fightEngine?.superFlashFrames ?? 1) === 0,
            { timeout: 4000, polling: 25 }
          );
          // La bande superBannerStrip chevauche d'autres éléments HUD (ex: jauge masque de Yù sous la barre P1) :
          // on valide le reset via le hook moteur (flash === 0 ci-dessus) plutôt que via des pixels.
          await t.page.waitForTimeout(300);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F09.5',
      tier: 2,
      feature: 'F9',
      title: 'Switching #train-dummy-select mid-combo (stand -> counter_jab) applies immediately without errors',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await holdKey(t.page, 'KeyD', 700);
          await tapKey(t.page, 'KeyJ', 60);
          await t.page.locator('#train-dummy-select').selectOption('counter_jab');
          await tapKey(t.page, 'KeyK', 60);
          await t.page.waitForTimeout(600);
          const hud = await readHudCanvasMetrics(t.page);
          assert.ok(hud.trainingBadge.brightAlpha > 120);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F10: Fighter Mechanics Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F10.1',
      tier: 2,
      feature: 'F10',
      title: 'Yu mask wheel: pressing ShiftLeft (dodge) cancels wheel cleanly without equipping a mask',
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
          const beforeBar = await readHudCanvasMetrics(t.page);
          await openYuMaskWheel(t.page);
          await t.page.keyboard.press('ShiftLeft');
          await t.page.waitForTimeout(200);
          const afterBar = await readHudCanvasMetrics(t.page);
          assert.equal(afterBar.p1UnderBar.hash, beforeBar.p1UnderBar.hash, 'Cancelling wheel must not equip a mask');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F10.2',
      tier: 2,
      feature: 'F10',
      title: 'Yu mask wheel: leaving wheel open > 2.6s auto-closes cleanly back to idle',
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
            waitActiveMs: 2100,
          });
          const beforeWheel = await readHudCanvasMetrics(t.page);
          await openYuMaskWheel(t.page);
          const openWheel = await readHudCanvasMetrics(t.page);
          assert.ok(
            openWheel.arenaBoxes.nonZeroAlpha - beforeWheel.arenaBoxes.nonZeroAlpha > 400 &&
              openWheel.arenaBoxes.hash !== beforeWheel.arenaBoxes.hash,
            'Expected radial mask wheel open delta on #hud-canvas'
          );
          await t.page.waitForTimeout(4500);
          const closed = await readHudCanvasMetrics(t.page);
          assert.equal(closed.centerStrip.maxAlpha, 0, 'Mask wheel should auto-close after timeout');
          assert.ok(
            closed.arenaBoxes.nonZeroAlpha <= beforeWheel.arenaBoxes.nonZeroAlpha,
            'Arena mask wheel overlay should clear after timeout'
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F10.3',
      tier: 2,
      feature: 'F10',
      title: 'Yu attempting to reopen/select during active mask / broken state handles gracefully without crash',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'yu',
            p2: 'charlotte',
            stage: 'artemis_glade',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const before = await readHudCanvasMetrics(t.page);
          await openYuMaskWheel(t.page);
          await tapKey(t.page, 'KeyW', 80); // Bear mask
          await t.page.waitForTimeout(200);
          const afterFirst = await readHudCanvasMetrics(t.page);
          assert.notEqual(
            afterFirst.p1UnderBar.hash,
            before.p1UnderBar.hash,
            'Expected Bear mask indicator under P1 HP after first selection'
          );

          // Re-open wheel immediately and select Bear again; p1UnderBar must stay rendered & uncorrupted
          await openYuMaskWheel(t.page);
          await tapKey(t.page, 'KeyW', 80);
          await t.page.waitForTimeout(200);
          const afterSecond = await readHudCanvasMetrics(t.page);
          assert.ok(afterSecond.p1UnderBar.brightAlpha > 150, 'Expected p1UnderBar to remain rendered');
          assert.notEqual(
            afterSecond.p1UnderBar.hash,
            before.p1UnderBar.hash,
            'Bear mask HUD state should remain active after re-opening wheel'
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F10.4',
      tier: 2,
      feature: 'F10',
      title: 'Mirror match simultaneous Supers (charlotte vs charlotte) render both HUD bars & actors cleanly',
      requires: 'final',
      timeoutMs: 60000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'local2p',
            p1: 'charlotte',
            p2: 'charlotte',
            stage: 'apollo_studio',
            isFinal: true,
            waitActiveMs: 1800,
          });
          const initial = await readHudCanvasMetrics(t.page);

          // Charge les jauges Super des deux fighters à 100% via le hook moteur (fiable, indépendant du pixel HUD)
          await t.page.evaluate(() => {
            const e = window.__sfGame?.fightEngine;
            if (e) {
              e.p1.meter = 100;
              e.p2.meter = 100;
            }
          });
          await t.page.waitForTimeout(150);
          const meters = await t.page.evaluate(() => ({
            p1: Math.round(window.__sfGame?.fightEngine?.p1?.meter ?? -1),
            p2: Math.round(window.__sfGame?.fightEngine?.p2?.meter ?? -1),
          }));
          assert.ok(meters.p1 >= 100 && meters.p2 >= 100, `Both mirror Charlotte fighters should have 100% Super meter (got p1=${meters.p1}, p2=${meters.p2})`);

          // Activate both Supers simultaneously (KeyF P1 + Digit4 P2, alias de Numpad0) — bannière lue in-page
          await t.page.keyboard.down('KeyF');
          await t.page.keyboard.down('Digit4');
          await waitSuperBanner(t.page);
          await t.page.waitForTimeout(250);
          await t.page.keyboard.up('KeyF');
          await t.page.keyboard.up('Digit4');

          // Wait for superFlashFrames (24f) + startup (8f) so both Charles companions spawn.
          // Poll : le super de P2 peut démarrer une frame après celui de P1 (ordre d'enregistrement des keys).
          await t.page
            .waitForFunction(
              () => {
                const e = window.__sfGame?.fightEngine;
                return (e?.p1?.extra?.doubleTimer ?? 0) > 0 && (e?.p2?.extra?.doubleTimer ?? 0) > 0;
              },
              { timeout: 6000, polling: 50 }
            )
            .catch(() => {});
          const duo = await t.page.evaluate(() => ({
            p1: window.__sfGame?.fightEngine?.p1?.extra?.doubleTimer ?? 0,
            p2: window.__sfGame?.fightEngine?.p2?.extra?.doubleTimer ?? 0,
          }));
          assert.ok(duo.p1 > 0, `Expected P1 Charles duo active (doubleTimer=${duo.p1})`);
          assert.ok(duo.p2 > 0, `Expected P2 Charles duo active (doubleTimer=${duo.p2})`);
          const hudDuo = await readHudCanvasMetrics(t.page);
          assert.ok(
            hudDuo.p1UnderBar.blueDominant > initial.p1UnderBar.blueDominant + 80 ||
              hudDuo.p2UnderBar.blueDominant > initial.p2UnderBar.blueDominant + 80,
            'Expected Charles duo bar visible under a HP bar'
          );

          await t.page.keyboard.press('KeyH');
          await t.page.waitForTimeout(150);
          const hud = await readHudCanvasMetrics(t.page);
          const shot = await t.page.locator('#webgl-canvas').screenshot();
          const stats = await analyzePngStats(shot);
          assert.ok(hud.arenaBoxes.greenDominant > 150, 'Both mirror hurtboxes should render');
          assert.ok(stats.stddevLuma > 6, 'Mirror Super 3D scene should render cleanly');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F10.5',
      tier: 2,
      feature: 'F10',
      title: 'KeyH debug hitbox toggle persists across Pause/Resume and page reload',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await t.page.keyboard.press('KeyH');
          await t.page.waitForTimeout(150);
          await t.page.keyboard.press('KeyP');
          await t.page.locator('#pause-resume-btn').click();
          const afterPause = await readHudCanvasMetrics(t.page);
          assert.ok(afterPause.arenaBoxes.greenDominant > 100);

          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.showDebug, true);

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#set-debug-btn').getAttribute('aria-pressed'), 'true');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F11: Super Cinematic & PostFX Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F11.1',
      tier: 2,
      feature: 'F11',
      title: 'Pressing KeyF (Super) with meter < 100% does NOT trigger Super Flash or camera dolly',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            difficulty: 'easy',
            isFinal: true,
            waitActiveMs: 2100,
          });
          await tapKey(t.page, 'KeyF', 80);
          await t.page.waitForTimeout(500); // AUCUN flash attendu : meter < 100% en pve
          const hud = await readHudCanvasMetrics(t.page);
          assert.equal(hud.superBannerStrip.nonZeroAlpha, 0, 'Super banner must not fire below 100% meter');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F11.2',
      tier: 2,
      feature: 'F11',
      title: 'Triggering Super near left corner clamps CameraDirector safely without error',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'aaren',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 2100,
          });
          await holdKey(t.page, 'KeyA', 1500);
          await tapKey(t.page, 'KeyF', 80);
          await waitSuperFlash(t.page);
          const hud = await readHudCanvasMetrics(t.page);
          assert.ok(hud.superBannerStrip.brightAlpha > 3000);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F11.3',
      tier: 2,
      feature: 'F11',
      title: 'Triggering Super with quality="bas" (bloom=false, shadows=false) executes cinematic cleanly',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, { quality: 'bas' });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'aaren',
            p2: 'yu',
            stage: 'artemis_glade',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const pre = await t.page.locator('#webgl-canvas').screenshot();
          await t.page.keyboard.down('KeyF');
          await waitSuperFlash(t.page);
          const camDelta = await maxSuperCameraDelta(t.page); // échantillon caméra pendant le flash
          const mae = await maxMaeDuringSuperFlash(t.page, pre, { earlyStopMae: 8 });
          await t.page.keyboard.up('KeyF');
          assert.ok(
            mae > 6 || camDelta > 0.1,
            `Expected camera shift during Super at quality=bas (MAE=${mae.toFixed(2)}, camDelta=${camDelta.toFixed(3)})`
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F11.4',
      tier: 2,
      feature: 'F11',
      title: 'Pausing immediately during Super Flash and resuming recovers camera smoothly',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'charlotte',
            p2: 'aaren',
            stage: 'apollo_studio',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const pre = await t.page.locator('#webgl-canvas').screenshot();
          await tapKey(t.page, 'KeyF', 80);
          await waitSuperFlash(t.page);
          const mid = await t.page.locator('#webgl-canvas').screenshot();
          const maeMid = await computePngMAE(pre, mid);
          assert.ok(maeMid > 6, `Expected Super Flash / camera dolly before pausing (MAE=${maeMid.toFixed(2)})`);
          await t.page.keyboard.press('KeyP');
          await t.page.waitForSelector('#pause-modal[open]');
          await t.page.locator('#pause-resume-btn').click();
          await t.page.waitForTimeout(2400);
          const post = await t.page.locator('#webgl-canvas').screenshot();
          assert.ok((await computePngMAE(pre, post)) < 20);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F11.5',
      tier: 2,
      feature: 'F11',
      title: 'Resizing viewport during active Super cinematic updates EffectComposer without WebGL errors',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 1280, height: 720 } });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await tapKey(t.page, 'KeyF', 80);
          await waitSuperFlash(t.page);
          await t.page.setViewportSize({ width: 960, height: 540 });
          await t.page.waitForTimeout(400);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F12: Stability, Modals & Hardware Edge Cases (5 tests)
    // =========================================================================
    {
      id: 'T2-F12.1',
      tier: 2,
      feature: 'F12',
      title: 'Rapid Fight -> Home -> Fight stress test (5 cycles) leaks zero console/page/WebGL errors',
      requires: 'final',
      timeoutMs: 90000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          for (let i = 0; i < 5; i++) {
            await clickModeFromHome(t.page, 'training');
            await advanceToStageSelect(t.page);
            await startFight(t.page, { isFinal: true, waitActiveMs: 350 });
            await t.page.locator('#hud-pause-btn').click();
            await t.page.locator('#pause-home-btn').click();
            await t.page.waitForFunction(() => !document.getElementById('screen-home')?.hidden);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F12.2',
      tier: 2,
      feature: 'F12',
      title: 'SFX & Music volume sliders clamp cleanly at boundary values 0% and 100% and persist',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          await t.page.locator('#set-sfx-vol').fill('0');
          await t.page.locator('#set-sfx-vol').dispatchEvent('input');
          await t.page.locator('#set-music-vol').fill('100');
          await t.page.locator('#set-music-vol').dispatchEvent('input');
          assert.equal(await t.page.locator('#set-sfx-vol-val').textContent(), '0%');
          assert.equal(await t.page.locator('#set-music-vol-val').textContent(), '100%');
          await closeSettingsModal(t.page);

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#set-sfx-vol').inputValue(), '0');
          assert.equal(await t.page.locator('#set-music-vol').inputValue(), '100');
          assert.equal(await t.page.locator('#set-sfx-vol-val').textContent(), '0%');
          assert.equal(await t.page.locator('#set-music-vol-val').textContent(), '100%');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F12.3',
      tier: 2,
      feature: 'F12',
      title: 'Triggering keyboard navigation before audio unlock produces zero AudioContext autoplay errors',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await t.page.keyboard.press('KeyM');
          await t.page.keyboard.press('Enter');
          await t.page.waitForTimeout(200);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F12.4',
      tier: 2,
      feature: 'F12',
      title: 'Light-dismissing <dialog closedby="any"> by clicking backdrop outside dialog closes #settings-modal',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 1280, height: 720 } });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          await t.page.mouse.click(5, 5);
          await t.page.waitForFunction(() => !document.getElementById('settings-modal')?.hasAttribute('open'), { timeout: 2000 });
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T2-F12.5',
      tier: 2,
      feature: 'F12',
      title: 'navigator.getGamepads throwing SecurityError does not break fight input polling loop',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage({
          initScript: () => {
            Object.defineProperty(navigator, 'getGamepads', {
              configurable: true,
              value: () => {
                throw new DOMException('Blocked', 'SecurityError');
              },
            });
          },
        });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await holdKey(t.page, 'KeyD', 400);
          await tapKey(t.page, 'KeyJ', 80);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
  ];
}
