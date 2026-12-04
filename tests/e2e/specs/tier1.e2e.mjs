import fs from 'node:fs';
import path from 'node:path';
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
  tapKeySim,
  holdKeySim,
} from '../lib/flows.mjs';
import {
  analyzePngStats,
  computePngMAE,
  analyzeCropWhiteSaturation,
  readHudCanvasMetrics,
} from '../lib/pixels.mjs';

export function buildTier1Tests(distDir) {
  return [
    // =========================================================================
    // F1: Static Build Integrity, WebGL2 Gate & #webgl-error-overlay (5 tests)
    // =========================================================================
    {
      id: 'T1-F01.1',
      tier: 1,
      feature: 'F1',
      title: 'Serve dist/ at root HTTP 200 with title SF-PROTO 3D and zero 4xx/5xx',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const title = await t.page.title();
          assert.equal(title, 'SF-PROTO 3D');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F01.2',
      tier: 1,
      feature: 'F1',
      title: 'Serve dist/ under subpath /demo/ verifying base: "./" relative assets',
      requires: 'm1',
      async run(ctx) {
        ctx.server.clearLog();
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/demo/`);
          await clickModeFromHome(t.page, 'pve');
          const homeHidden = await t.page.locator('#screen-home').evaluate((el) => el.hidden);
          assert.equal(homeHidden, true);

          const requests = [...ctx.server.requestLog];
          assert.ok(requests.length >= 3, `Expected multiple asset requests under /demo/, got ${requests.length}`);
          for (const reqPath of requests) {
            assert.ok(reqPath.startsWith('/demo/'), `Asset request escaped subpath: ${reqPath}`);
            assert.ok(!reqPath.includes('/assets/assets/'), `Double assets path detected: ${reqPath}`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F01.3',
      tier: 1,
      feature: 'F1',
      title: 'With WebGL2 active, #webgl-error-overlay stays hidden and #screen-home is visible',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const state = await t.page.evaluate(() => {
            const err = document.getElementById('webgl-error-overlay');
            const home = document.getElementById('screen-home');
            return {
              errHidden: err?.hidden,
              errVisibleClass: err?.classList.contains('visible'),
              homeVisible: Boolean(home && !home.hidden && getComputedStyle(home).display !== 'none'),
            };
          });
          assert.equal(state.errHidden, true);
          assert.equal(state.errVisibleClass, false);
          assert.equal(state.homeVisible, true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F01.4',
      tier: 1,
      feature: 'F1',
      title: 'With WebGL2 disabled (--disable-webgl --disable-webgl2), #webgl-error-overlay is shown',
      requires: 'm1',
      webgl2: false,
      async run(ctx) {
        const t = await ctx.openPageOff();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const overlay = await t.page.evaluate(() => {
            const el = document.getElementById('webgl-error-overlay');
            const badge = el?.querySelector('.badge-error')?.textContent || '';
            const retry = document.getElementById('webgl-retry-btn');
            return {
              hidden: el?.hidden,
              hasVisibleClass: el?.classList.contains('visible'),
              display: el ? getComputedStyle(el).display : '',
              badge,
              hasRetry: Boolean(retry && getComputedStyle(retry).display !== 'none'),
            };
          });
          assert.equal(overlay.hidden, false);
          assert.equal(overlay.hasVisibleClass, true);
          assert.notEqual(overlay.display, 'none');
          assert.match(overlay.badge, /WEBGL2 REQUIS/i);
          assert.equal(overlay.hasRetry, true);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F01.5',
      tier: 1,
      feature: 'F1',
      title: 'dist/ and rendered DOM contain zero references to ryu or deleted 2D fallback files',
      requires: 'm1',
      async run(ctx) {
        const htmlRaw = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8').toLowerCase();
        for (const forbidden of ['ryu', 'fighters2d', 'debug.html', 'sonya_sheet', 'yu_sheet']) {
          assert.equal(htmlRaw.includes(forbidden), false, `dist/index.html contains forbidden ref: ${forbidden}`);
        }
        assert.equal(fs.existsSync(path.join(distDir, 'debug.html')), false, 'dist/debug.html must not exist');

        const assetsDir = path.join(distDir, 'assets');
        if (fs.existsSync(assetsDir)) {
          const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
          assert.ok(jsFiles.length >= 1, 'Expected at least 1 built JS bundle in dist/assets/');
          for (const jsFile of jsFiles) {
            const jsRaw = fs.readFileSync(path.join(assetsDir, jsFile), 'utf8');
            for (const forbidden of ['fighters2d', 'sonya_sheet', 'yu_sheet', 'debug.html']) {
              assert.equal(
                jsRaw.toLowerCase().includes(forbidden),
                false,
                `dist/assets/${jsFile} contains forbidden ref: ${forbidden}`
              );
            }
            assert.equal(
              /(?:['"`])ryu(?:['"`])/i.test(jsRaw),
              false,
              `dist/assets/${jsFile} contains forbidden "ryu" string token`
            );
          }
          const spritesDir = path.join(assetsDir, 'sprites');
          if (fs.existsSync(spritesDir)) {
            const spriteFiles = fs.readdirSync(spritesDir).map((f) => f.toLowerCase());
            for (const sf of spriteFiles) {
              assert.equal(
                sf.includes('ryu') || sf.includes('sonya_sheet') || sf.includes('yu_sheet'),
                false,
                `dist/assets/sprites/ contains forbidden asset: ${sf}`
              );
            }
          }
        }

        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          const domText = await t.page.evaluate(() => document.body.innerHTML.toLowerCase());
          for (const forbidden of ['ryu', 'fighters2d', 'sonya_sheet', 'yu_sheet']) {
            assert.equal(domText.includes(forbidden), false, `Rendered DOM contains forbidden ref: ${forbidden}`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F2: Home Screen, Online UI Gating & Navigation (5 tests)
    // =========================================================================
    {
      id: 'T1-F02.1',
      tier: 1,
      feature: 'F2',
      title: 'Home mode buttons (PvE, 2P Local, Training, Settings) are visible and enabled',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          for (const sel of ['#home-play-pve', '#home-play-2p', '#home-play-training', '#home-settings-btn']) {
            const loc = t.page.locator(sel);
            assert.equal(await loc.isVisible(), true, `${sel} must be visible`);
            assert.equal(await loc.isEnabled(), true, `${sel} must be enabled`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F02.2',
      tier: 1,
      feature: 'F2',
      title: '#home-online-btn and #hud-online-btn are hidden (DEMO_CONFIG.onlineEnabled = false)',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const gating = await t.page.evaluate(() => {
            const hBtn = document.getElementById('home-online-btn');
            const hudBtn = document.getElementById('hud-online-btn');
            return {
              homeHidden: hBtn?.hidden,
              homeDisplay: hBtn ? getComputedStyle(hBtn).display : '',
              hudHidden: hudBtn?.hidden,
              hudDisplay: hudBtn ? getComputedStyle(hudBtn).display : '',
            };
          });
          assert.equal(gating.homeHidden, true);
          assert.equal(gating.homeDisplay, 'none');
          assert.equal(gating.hudHidden, true);
          assert.equal(gating.hudDisplay, 'none');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F02.3',
      tier: 1,
      feature: 'F2',
      title: 'Clicking #home-play-pve transitions to #screen-char-select (1P vs IA) and hides Home',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          const info = await t.page.evaluate(() => ({
            homeHidden: document.getElementById('screen-home')?.hidden,
            charHidden: document.getElementById('screen-char-select')?.hidden,
            badge: document.getElementById('char-mode-badge')?.textContent?.trim(),
          }));
          assert.equal(info.homeHidden, true);
          assert.equal(info.charHidden, false);
          assert.equal(info.badge, '1P vs IA');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F02.4',
      tier: 1,
      feature: 'F2',
      title: 'Clicking #home-play-2p and #home-play-training sets expected mode badges',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'local2p');
          assert.equal(await t.page.locator('#char-mode-badge').textContent(), '2P Local');

          await t.page.locator('#char-back-btn').click();
          await t.page.waitForFunction(() => !document.getElementById('screen-home')?.hidden);

          await clickModeFromHome(t.page, 'training');
          assert.equal(await t.page.locator('#char-mode-badge').textContent(), 'Mode Entraînement');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F02.5',
      tier: 1,
      feature: 'F2',
      title: 'Keyboard Enter advances Home -> Char -> Stage -> Fight and Escape steps back',
      requires: 'final',
      timeoutMs: 60000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await t.page.keyboard.press('Enter');
          await t.page.waitForFunction(() => !document.getElementById('screen-char-select')?.hidden, { timeout: 8000 });

          await t.page.keyboard.press('Enter');
          await t.page.waitForFunction(() => !document.getElementById('screen-stage-select')?.hidden, { timeout: 8000 });

          await t.page.keyboard.press('Escape');
          await t.page.waitForFunction(() => !document.getElementById('screen-char-select')?.hidden, { timeout: 8000 });

          await t.page.keyboard.press('Escape');
          await t.page.waitForFunction(() => !document.getElementById('screen-home')?.hidden, { timeout: 8000 });

          await t.page.keyboard.press('Enter');
          await t.page.waitForFunction(() => !document.getElementById('screen-char-select')?.hidden, { timeout: 8000 });
          await t.page.keyboard.press('Enter');
          await t.page.waitForFunction(() => !document.getElementById('screen-stage-select')?.hidden, { timeout: 8000 });
          await t.page.keyboard.press('Enter');
          await t.page.waitForFunction(() => !document.getElementById('fight-hud-bar')?.hidden, { timeout: 10000 });
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F3: Character Select & 4-Fighter VRM Roster (5 tests)
    // =========================================================================
    {
      id: 'T1-F03.1',
      tier: 1,
      feature: 'F3',
      title: '#p1-roster and #p2-roster each render exactly 4 buttons in DEMO_CONFIG.roster order',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          const ids = await t.page.evaluate(() => ({
            p1: [...document.querySelectorAll('#p1-roster .char-btn')].map((b) => b.dataset.charId),
            p2: [...document.querySelectorAll('#p2-roster .char-btn')].map((b) => b.dataset.charId),
          }));
          assert.deepEqual(ids.p1, ['sonya', 'charlotte', 'yu', 'aaren']);
          assert.deepEqual(ids.p2, ['sonya', 'charlotte', 'yu', 'aaren']);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F03.2',
      tier: 1,
      feature: 'F3',
      title: 'All 4 character WebP thumbnails (*_idle.webp) load cleanly with naturalWidth > 0',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await t.page.waitForFunction(() => {
            const imgs = [...document.querySelectorAll('.char-thumb')];
            return imgs.length === 8 && imgs.every((img) => img.complete && img.naturalWidth > 0);
          });
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F03.3',
      tier: 1,
      feature: 'F3',
      title: 'Clicking each P1 fighter updates .selected, aria-pressed, and #p1-summary HP',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          for (const ch of ROSTER_INFO) {
            const btn = t.page.locator(`#p1-roster .char-btn[data-char-id="${ch.id}"]`);
            await btn.click();
            const res = await t.page.evaluate((id) => {
              const b = document.querySelector(`#p1-roster .char-btn[data-char-id="${id}"]`);
              const summary = document.getElementById('p1-summary');
              return {
                selected: b?.classList.contains('selected'),
                pressed: b?.getAttribute('aria-pressed'),
                summaryId: summary?.dataset.charId,
                summaryText: summary?.textContent || '',
              };
            }, ch.id);
            assert.equal(res.selected, true);
            assert.equal(res.pressed, 'true');
            assert.equal(res.summaryId, ch.id);
            assert.ok(res.summaryText.includes(`${ch.maxHp} PV`), `Missing ${ch.maxHp} PV for ${ch.id}`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F03.4',
      tier: 1,
      feature: 'F3',
      title: 'Clicking each P2 fighter updates .selected-p2, aria-pressed, and #p2-summary',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          for (const ch of ROSTER_INFO) {
            const btn = t.page.locator(`#p2-roster .char-btn[data-char-id="${ch.id}"]`);
            await btn.click();
            const res = await t.page.evaluate((id) => {
              const b = document.querySelector(`#p2-roster .char-btn[data-char-id="${id}"]`);
              const summary = document.getElementById('p2-summary');
              return {
                selectedP2: b?.classList.contains('selected-p2'),
                pressed: b?.getAttribute('aria-pressed'),
                summaryId: summary?.dataset.charId,
                summaryText: summary?.textContent || '',
              };
            }, ch.id);
            assert.equal(res.selectedP2, true);
            assert.equal(res.pressed, 'true');
            assert.equal(res.summaryId, ch.id);
            assert.ok(res.summaryText.includes(`${ch.maxHp} PV`), `Missing ${ch.maxHp} PV for ${ch.id}`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F03.5',
      tier: 1,
      feature: 'F3',
      title: 'P2 column header adapts by mode and #char-difficulty-select is visible only in PvE',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          assert.equal(await t.page.locator('#p2-col-title').textContent(), 'JOUEUR 2 (IA)');
          assert.equal(await t.page.locator('#char-difficulty-select').isVisible(), true);

          await t.page.locator('#char-back-btn').click();
          await clickModeFromHome(t.page, 'local2p');
          assert.equal(await t.page.locator('#p2-col-title').textContent(), 'JOUEUR 2 (LOCAL)');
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
    // F4: Stage Select & 3-Arena 3D Showcase (5 tests)
    // =========================================================================
    {
      id: 'T1-F04.1',
      tier: 1,
      feature: 'F4',
      title: '#stage-grid renders 3 radio cards with loaded WebP thumbnails',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await advanceToStageSelect(t.page);
          await t.page.waitForFunction(() => {
            const imgs = [...document.querySelectorAll('#stage-grid .stage-card-thumb')];
            return imgs.length === 3 && imgs.every((img) => img.complete && img.naturalWidth > 0);
          });
          const names = await t.page.locator('#stage-grid .stage-card-name').allTextContents();
          assert.deepEqual(names, STAGE_INFO.map((s) => s.name));
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F04.2',
      tier: 1,
      feature: 'F4',
      title: 'Selecting each stage card updates hero preview metadata, thumbnail src, and --stage-bg-url',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await advanceToStageSelect(t.page);

          for (const st of STAGE_INFO) {
            await selectStageCard(t.page, st.id);
            const snap = await t.page.evaluate(() => ({
              heroName: document.getElementById('stage-hero-name')?.textContent?.trim(),
              heroChar: document.getElementById('stage-hero-char')?.textContent?.trim(),
              heroImg: document.getElementById('stage-hero-img')?.getAttribute('src') || '',
              bgVar: getComputedStyle(document.documentElement).getPropertyValue('--stage-bg-url'),
            }));
            assert.equal(snap.heroName, st.name);
            assert.equal(snap.heroChar, st.char);
            assert.ok(snap.heroImg.includes(`${st.id}.webp`), `Unexpected heroImg: ${snap.heroImg}`);
            assert.ok(snap.bgVar.includes(`${st.id}.webp`), `Unexpected --stage-bg-url: ${snap.bgVar}`);
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F04.3',
      tier: 1,
      feature: 'F4',
      title: '#stage-matchup-pill reflects selected P1 vs P2 names',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await selectFighters(t.page, 'yu', 'aaren');
          await advanceToStageSelect(t.page);
          const pill = await t.page.locator('#stage-matchup-pill').textContent();
          assert.equal(pill?.trim(), 'YÙ vs AAREN');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F04.4',
      tier: 1,
      feature: 'F4',
      title: 'Launching Fight on each of the 3 arenas loads its .glb (200) and renders non-blank 3D WebGL2 pixels',
      requires: 'final',
      timeoutMs: 300000,
      async run(ctx) {
        for (const st of STAGE_INFO) {
          ctx.server.clearLog();
          const t = await ctx.openPage();
          try {
            await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
              mode: 'training',
              p1: 'sonya',
              p2: 'charlotte',
              stage: st.id,
              isFinal: true,
              waitActiveMs: 1200,
            });
            const glbLoaded = ctx.server.requestLog.some((u) => u.endsWith(`/assets/stages/${st.id}.glb`));
            assert.equal(glbLoaded, true, `Expected GET /assets/stages/${st.id}.glb`);

            const png = await t.page.locator('#webgl-canvas').screenshot();
            const stats = await analyzePngStats(png);
            assert.ok(stats.stddevLuma > 6, `${st.id} WebGL canvas appears flat/blank (stddev=${stats.stddevLuma.toFixed(2)})`);
            assert.ok(stats.distinctBuckets > 24, `${st.id} lacks color richness (buckets=${stats.distinctBuckets})`);
            await t.assertNoRuntimeErrors();
          } finally {
            await t.close();
          }
        }
      },
    },
    {
      id: 'T1-F04.5',
      tier: 1,
      feature: 'F4',
      title: 'All 3 arenas produce measurably distinct 3D WebGL2 renders (pairwise MAE > 12)',
      requires: 'final',
      timeoutMs: 300000,
      async run(ctx) {
        const shots = {};
        const t = await ctx.openPage();
        try {
          for (let i = 0; i < STAGE_INFO.length; i++) {
            const st = STAGE_INFO[i];
            if (i === 0) {
              await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
                mode: 'training',
                p1: 'yu',
                p2: 'aaren',
                stage: st.id,
                isFinal: true,
                waitActiveMs: 1200,
              });
            } else {
              await t.page.locator('#hud-pause-btn').click();
              await t.page.locator('#pause-stage-btn').click();
              await selectStageCard(t.page, st.id);
              await startFight(t.page, { isFinal: true, waitActiveMs: 1200 });
            }
            shots[st.id] = await t.page.locator('#webgl-canvas').screenshot();
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
        const mae12 = await computePngMAE(shots.love_song_arena, shots.artemis_glade);
        const mae23 = await computePngMAE(shots.artemis_glade, shots.apollo_studio);
        const mae13 = await computePngMAE(shots.love_song_arena, shots.apollo_studio);
        assert.ok(mae12 > 12, `love_song_arena vs artemis_glade too similar (MAE=${mae12.toFixed(2)})`);
        assert.ok(mae23 > 12, `artemis_glade vs apollo_studio too similar (MAE=${mae23.toFixed(2)})`);
        assert.ok(mae13 > 12, `love_song_arena vs apollo_studio too similar (MAE=${mae13.toFixed(2)})`);
      },
    },

    // =========================================================================
    // F5: Settings Modal, Quality & localStorage Persistence (5 tests)
    // =========================================================================
    {
      id: 'T1-F05.1',
      tier: 1,
      feature: 'F5',
      title: '#settings-modal displays #setting-quality with bas/moyen/haut (default moyen)',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          const qualityInfo = await t.page.evaluate(() => {
            const sel = document.getElementById('setting-quality');
            return {
              value: sel?.value,
              options: [...(sel?.querySelectorAll('option') || [])].map((o) => o.value),
            };
          });
          assert.equal(qualityInfo.value, 'moyen');
          assert.deepEqual(qualityInfo.options, ['bas', 'moyen', 'haut']);
          await closeSettingsModal(t.page);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F05.2',
      tier: 1,
      feature: 'F5',
      title: 'Changing #setting-quality to haut persists to localStorage and survives reload',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          await t.page.locator('#setting-quality').selectOption('haut');
          await closeSettingsModal(t.page);

          const storedBefore = await readStoredSettings(t.page);
          assert.equal(storedBefore?.quality, 'haut');

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#setting-quality').inputValue(), 'haut');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F05.3',
      tier: 1,
      feature: 'F5',
      title: 'Changing #char-difficulty-select syncs #difficulty-select and persists across reload',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await t.page.locator('#char-difficulty-select').selectOption('hard');
          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#difficulty-select').inputValue(), 'hard');
          await closeSettingsModal(t.page);

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          await clickModeFromHome(t.page, 'pve');
          assert.equal(await t.page.locator('#char-difficulty-select').inputValue(), 'hard');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F05.4',
      tier: 1,
      feature: 'F5',
      title: 'Selected P1, P2, and Stage persist across page reload',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await clickModeFromHome(t.page, 'pve');
          await selectFighters(t.page, 'aaren', 'yu');
          await advanceToStageSelect(t.page);
          await selectStageCard(t.page, 'apollo_studio');

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.selectedP1, 'aaren');
          assert.equal(stored?.selectedP2, 'yu');
          assert.equal(stored?.selectedStageId, 'apollo_studio');

          await clickModeFromHome(t.page, 'pve');
          assert.equal(
            await t.page.locator('#p1-roster .char-btn[data-char-id="aaren"]').getAttribute('aria-pressed'),
            'true'
          );
          assert.equal(
            await t.page.locator('#p2-roster .char-btn[data-char-id="yu"]').getAttribute('aria-pressed'),
            'true'
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F05.5',
      tier: 1,
      feature: 'F5',
      title: 'Audio mute/music toggles and SFX/Music volume sliders update UI and persist across reload',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          await t.page.locator('#set-mute-btn').click();
          await t.page.locator('#set-music-btn').click();
          // Utilise evaluate pour poser la valeur + input de facon fiable (fill sur range
          // peut etre capricieux quand le navigateur est charge en pleine suite E2E).
          await t.page.evaluate(() => {
            const sfx = document.getElementById('set-sfx-vol');
            sfx.value = '40';
            sfx.dispatchEvent(new Event('input', { bubbles: true }));
            const mus = document.getElementById('set-music-vol');
            mus.value = '25';
            mus.dispatchEvent(new Event('input', { bubbles: true }));
          });
          await t.page.waitForTimeout(100);

          assert.equal(await t.page.locator('#set-sfx-vol-val').textContent(), '40%');
          assert.equal(await t.page.locator('#set-music-vol-val').textContent(), '25%');

          await t.page.reload({ waitUntil: 'domcontentloaded' });
          await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#set-sfx-vol').inputValue(), '40');
          assert.equal(await t.page.locator('#set-music-vol').inputValue(), '25');
          assert.equal(await t.page.locator('#set-mute-btn').getAttribute('aria-pressed'), 'false');
          assert.equal(await t.page.locator('#set-music-btn').getAttribute('aria-pressed'), 'false');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F6: Dual-Layer .stage-frame Layout & Viewport Responsiveness (5 tests)
    // =========================================================================
    {
      id: 'T1-F06.1',
      tier: 1,
      feature: 'F6',
      title: '.stage-frame maintains 16:9 aspect ratio inside 1280x720 viewport',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage({ viewport: { width: 1280, height: 720 } });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const rect = await t.page.locator('.stage-frame').evaluate((el) => el.getBoundingClientRect().toJSON());
          const ratio = rect.width / rect.height;
          assert.ok(Math.abs(ratio - 16 / 9) < 0.02, `Expected ~16:9 ratio, got ${ratio}`);
          assert.ok(rect.width <= 1280.5 && rect.height <= 720.5);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F06.2',
      tier: 1,
      feature: 'F6',
      title: '#webgl-canvas and #hud-canvas share identical bounding rects within 1px',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const rects = await t.page.evaluate(() => ({
            w: document.getElementById('webgl-canvas')?.getBoundingClientRect().toJSON(),
            h: document.getElementById('hud-canvas')?.getBoundingClientRect().toJSON(),
          }));
          assert.ok(rects.w && rects.h);
          assert.ok(Math.abs(rects.w.x - rects.h.x) <= 1);
          assert.ok(Math.abs(rects.w.y - rects.h.y) <= 1);
          assert.ok(Math.abs(rects.w.width - rects.h.width) <= 1);
          assert.ok(Math.abs(rects.w.height - rects.h.height) <= 1);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F06.3',
      tier: 1,
      feature: 'F6',
      title: '#hud-canvas overlays #webgl-canvas with higher z-index, pointer-events: none, transparent bg',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const styles = await t.page.evaluate(() => {
            const w = getComputedStyle(document.getElementById('webgl-canvas'));
            const h = getComputedStyle(document.getElementById('hud-canvas'));
            return {
              wZ: Number(w.zIndex),
              hZ: Number(h.zIndex),
              hPointer: h.pointerEvents,
              hBg: h.backgroundColor,
            };
          });
          assert.ok(styles.hZ > styles.wZ, `Expected hud z-index (${styles.hZ}) > webgl (${styles.wZ})`);
          assert.equal(styles.hPointer, 'none');
          assert.equal(styles.hBg, 'rgba(0, 0, 0, 0)');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F06.4',
      tier: 1,
      feature: 'F6',
      title: 'In Fight screen, #hud-canvas keeps center interior transparent (alpha=0) while drawing HUD bars',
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
            waitActiveMs: 2100,
          });
          const m = await readHudCanvasMetrics(t.page);
          assert.equal(m.centerStrip.maxAlpha, 0, 'Center strip of #hud-canvas must be fully transparent (no drawImage copy)');
          assert.ok(m.p1Bar.brightAlpha > 500, 'P1 health bar ink missing on #hud-canvas');
          assert.ok(m.p2Bar.brightAlpha > 500, 'P2 health bar ink missing on #hud-canvas');
          assert.ok(m.timerBox.brightAlpha > 200, 'Timer box missing on #hud-canvas');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F06.5',
      tier: 1,
      feature: 'F6',
      title: '#webgl-canvas backing store scales according to quality maxDpr (bas <= moyen <= haut)',
      requires: 'final',
      timeoutMs: 90000,
      async run(ctx) {
        const dims = {};
        const t = await ctx.openPage({ deviceScaleFactor: 2 });
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          for (const q of ['bas', 'moyen', 'haut']) {
            await t.page.evaluate(
              ({ key, value }) => window.localStorage.setItem(key, JSON.stringify(value)),
              { key: SETTINGS_STORAGE_KEY, value: { quality: q } }
            );
            await t.page.reload({ waitUntil: 'domcontentloaded' });
            await t.page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
            await clickModeFromHome(t.page, 'training');
            await selectFighters(t.page, 'sonya', 'charlotte');
            await advanceToStageSelect(t.page);
            await selectStageCard(t.page, 'love_song_arena');
            await startFight(t.page, { isFinal: true, waitActiveMs: 800 });
            dims[q] = await t.page.evaluate(() => {
              const c = document.getElementById('webgl-canvas');
              const rect = c.getBoundingClientRect();
              return { width: c.width, height: c.height, cssW: rect.width };
            });
          }
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
        assert.ok(dims.bas.width <= Math.ceil(dims.bas.cssW * 1.05), `bas should cap DPR <= 1 (${dims.bas.width} vs ${dims.bas.cssW})`);
        assert.ok(dims.moyen.width > dims.bas.width, `moyen (${dims.moyen.width}) should exceed bas (${dims.bas.width}) at dpr=2`);
        assert.ok(dims.haut.width >= dims.moyen.width, `haut (${dims.haut.width}) should be >= moyen (${dims.moyen.width})`);
      },
    },

    // =========================================================================
    // F7: PvE Mode, AI Difficulty & Match Lifecycle (5 tests)
    // =========================================================================
    {
      id: 'T1-F07.1',
      tier: 1,
      feature: 'F7',
      title: 'Entering PvE Fight shows #fight-hud-bar, hides menus, and renders Intro -> Fight HUD',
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
          const ui = await t.page.evaluate(() => ({
            hudBarHidden: document.getElementById('fight-hud-bar')?.hidden,
            trainHidden: document.getElementById('training-toolbar')?.hidden,
            homeHidden: document.getElementById('screen-home')?.hidden,
          }));
          assert.equal(ui.hudBarHidden, false);
          assert.equal(ui.trainHidden, true);
          assert.equal(ui.homeHidden, true);

          const m = await readHudCanvasMetrics(t.page);
          assert.ok(m.p1Bar.brightAlpha > 500 && m.p2Bar.brightAlpha > 500, 'Health bars not rendered');
          assert.equal(m.centerStrip.maxAlpha, 0, 'Intro/Fight banner should clear after ~1.5s');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F07.2',
      tier: 1,
      feature: 'F7',
      title: '#hud-canvas top-center timer counts down during active PvE Fight',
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
            waitActiveMs: 2000,
          });
          const m1 = await readHudCanvasMetrics(t.page);
          // Avancer la simu par debugStep (le RAF SwiftShader est trop lent pour 1500ms wall-clock)
          // puis attendre 2 RAF pour que le HUD soit redessine avec le nouveau timer.
          await t.page.evaluate(() => window.__sfGame?.debugStep(90));
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const m2 = await readHudCanvasMetrics(t.page);
          assert.notEqual(m1.timerDigits.hash, m2.timerDigits.hash, 'Expected PvE timer digits to count down');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F07.3',
      tier: 1,
      feature: 'F7',
      title: 'P1 keyboard attacks animate #webgl-canvas and damage P2 health bar on #hud-canvas',
      requires: 'final',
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
            waitActiveMs: 2000,
          });
          const beforeWebgl = await t.page.locator('#webgl-canvas').screenshot();
          const beforeHud = await readHudCanvasMetrics(t.page);

          // Sous SwiftShader le RAF tourne a ~6fps : on pilote la simu par debugStep
          // (holdKeySim/tapKeySim) pour avancer deterministement de N pas fixes.
          await holdKeySim(t.page, 'KeyD', 40);
          for (let i = 0; i < 6; i++) {
            await tapKeySim(t.page, 'KeyJ', { pressSteps: 4, afterSteps: 20 });
            await tapKeySim(t.page, 'KeyK', { pressSteps: 4, afterSteps: 20 });
            await tapKeySim(t.page, 'KeyE', { pressSteps: 4, afterSteps: 20 });
          }
          // Laisse le RAF rendre au moins 2 frames avec le nouvel etat 3D
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const afterWebgl = await t.page.locator('#webgl-canvas').screenshot();
          const afterHud = await readHudCanvasMetrics(t.page);
          const mae = await computePngMAE(beforeWebgl, afterWebgl);

          assert.ok(mae > 3, `Expected visible 3D animation change after combat inputs (MAE=${mae.toFixed(2)})`);
          assert.ok(
            afterHud.p2FillCols < beforeHud.p2FillCols || afterHud.p1FillCols < beforeHud.p1FillCols,
            'Expected health bar fill width to change during PvE combat'
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F07.4',
      tier: 1,
      feature: 'F7',
      title: 'Completing a Best-of-3 PvE match opens #match-end-overlay with winner title and 4 actions',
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
          // Actively drive P1 in PvE Best-of-3 to complete 2 rounds reliably under SwiftShader
          await driveMatchToEnd(t.page, { maxMs: 95000 });
          const summary = await t.page.evaluate(() => ({
            title: document.getElementById('end-winner-title')?.textContent?.trim() || '',
            score: document.getElementById('end-score-line')?.textContent?.trim() || '',
            btns: ['#end-rematch-btn', '#end-stage-btn', '#end-char-btn', '#end-home-btn'].map(
              (s) => !document.querySelector(s)?.hidden
            ),
          }));
          assert.ok(summary.title.length > 0, 'Winner title should be populated');
          assert.match(summary.score, /2\s*[—-]\s*[01]|[01]\s*[—-]\s*2/);
          assert.deepEqual(summary.btns, [true, true, true, true]);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F07.5',
      tier: 1,
      feature: 'F7',
      title: 'Clicking #end-rematch-btn hides #match-end-overlay and resets HP for a fresh match',
      requires: 'final',
      timeoutMs: 120000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'pve',
            p1: 'yu',
            p2: 'charlotte',
            stage: 'artemis_glade',
            difficulty: 'easy',
            isFinal: true,
            waitActiveMs: 1800,
          });
          await driveMatchToEnd(t.page, { maxMs: 95000 });
          await t.page.locator('#end-rematch-btn').click();
          await t.page.waitForFunction(() => document.getElementById('match-end-overlay')?.hidden === true);
          // Avancer la simu (le rematch reset les HP cote moteur) puis attendre 2 RAF
          // pour que le HUD redessine les barres pleines.
          await t.page.evaluate(() => window.__sfGame?.debugStep(5));
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const m = await readHudCanvasMetrics(t.page);
          assert.ok(m.p1FillCols > 320 && m.p2FillCols > 320, 'Expected full health bars after rematch');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F8: 2P Local Mode, Combat Controls & Pause Modal (5 tests)
    // =========================================================================
    {
      id: 'T1-F08.1',
      tier: 1,
      feature: 'F8',
      title: 'In 2P Local, P1 (KeyD/KeyJ) and P2 (ArrowLeft/Numpad1) act independently',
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
            waitActiveMs: 2000,
          });
          // Sous SwiftShader le RAF est trop lent : on avance la simu par debugStep
          // pour que P1 avance suffisamment pres de P2 et que ses attaques touchent.
          await holdKeySim(t.page, 'KeyD', 50);
          await holdKeySim(t.page, 'ArrowLeft', 30);
          for (let i = 0; i < 4; i++) {
            await tapKeySim(t.page, 'KeyJ', { pressSteps: 4, afterSteps: 25 });
          }
          // Assert via le hook moteur (poll) : robuste sous charge, independant du rendu HUD pixel
          await t.page
            .waitForFunction((maxHp) => (window.__sfGame?.fightEngine?.p2?.health ?? maxHp) < maxHp, 880, { timeout: 5000, polling: 50 })
            .catch(() => {});
          const p2hp = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p2?.health ?? 880);
          assert.ok(p2hp < 880, `P1 attack should reduce P2 health (hp=${p2hp})`);

          for (let i = 0; i < 4; i++) {
            await tapKeySim(t.page, 'Numpad1', { pressSteps: 4, afterSteps: 25 });
          }
          await t.page
            .waitForFunction((maxHp) => (window.__sfGame?.fightEngine?.p1?.health ?? maxHp) < maxHp, 940, { timeout: 5000, polling: 50 })
            .catch(() => {});
          const p1hp = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p1?.health ?? 940);
          assert.ok(p1hp < 940, `P2 Numpad1 attack should reduce P1 health (hp=${p1hp})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F08.2',
      tier: 1,
      feature: 'F8',
      title: 'P1 mouse LMB/RMB on .stage-frame triggers normals/specials without contextmenu',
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
            waitActiveMs: 1800,
          });
          await t.page.evaluate(() => {
            window.__ctxMenuDefaultPrevented = null;
            window.addEventListener('contextmenu', (e) => {
              window.__ctxMenuDefaultPrevented = e.defaultPrevented;
            });
          });
          const box = await t.page.locator('.stage-frame').boundingBox();
          assert.ok(box);
          // Avancer P1 vers P2 par debugStep (RAF trop lent sous SwiftShader)
          await holdKeySim(t.page, 'KeyD', 40);
          const beforeHud = await readHudCanvasMetrics(t.page);

          // clics maintenus + debugStep pour avancer la simu pendant le clic
          await t.page.mouse.down({ button: 'left' });
          await t.page.evaluate(() => window.__sfGame?.debugStep(8));
          await t.page.mouse.up({ button: 'left' });
          await t.page.evaluate(() => window.__sfGame?.debugStep(25));
          await t.page.mouse.down({ button: 'right' });
          await t.page.evaluate(() => window.__sfGame?.debugStep(8));
          await t.page.mouse.up({ button: 'right' });
          await t.page.evaluate(() => window.__sfGame?.debugStep(25));
          // 2 RAF pour redessiner le HUD avec le nouvel etat
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );

          const prevented = await t.page.evaluate(() => window.__ctxMenuDefaultPrevented);
          const afterHud = await readHudCanvasMetrics(t.page);
          assert.equal(prevented, true, 'Right-click on stage-frame should preventDefault contextmenu');
          assert.ok(afterHud.trainingInputs.nonZeroAlpha > beforeHud.trainingInputs.nonZeroAlpha || afterHud.p2FillCols < beforeHud.p2FillCols);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F08.3',
      tier: 1,
      feature: 'F8',
      title: 'Pressing KeyP opens #pause-modal and freezes fight timer & 3D frames',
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
            waitActiveMs: 2000,
          });
          await t.page.keyboard.press('KeyP');
          await t.page.waitForSelector('#pause-modal[open]', { timeout: 3000 });
          const m1 = await readHudCanvasMetrics(t.page);
          await t.page.waitForTimeout(1300);
          const m2 = await readHudCanvasMetrics(t.page);
          assert.equal(m1.timerDigits.hash, m2.timerDigits.hash, 'Timer should freeze while paused');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F08.4',
      tier: 1,
      feature: 'F8',
      title: '#pause-modal resume, restart, stage, char, and home buttons navigate cleanly',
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
            waitActiveMs: 2000,
          });
          await holdKey(t.page, 'KeyD', 500);
          await tapKey(t.page, 'KeyJ', 80);

          await t.page.locator('#hud-pause-btn').click();
          await t.page.waitForSelector('#pause-modal[open]');
          await t.page.locator('#pause-resume-btn').click();
          await t.page.waitForFunction(() => !document.getElementById('pause-modal')?.hasAttribute('open'));

          await t.page.locator('#hud-pause-btn').click();
          await t.page.waitForSelector('#pause-modal[open]');
          await t.page.locator('#pause-restart-btn').click();
          await t.page.waitForFunction(() => !document.getElementById('pause-modal')?.hasAttribute('open'));
          await t.page.waitForTimeout(300);
          const hudReset = await readHudCanvasMetrics(t.page);
          assert.ok(hudReset.p1FillCols > 320 && hudReset.p2FillCols > 320, 'Restart should restore full HP');

          await t.page.locator('#hud-pause-btn').click();
          await t.page.locator('#pause-stage-btn').click();
          assert.equal(await t.page.locator('#screen-stage-select').isVisible(), true);

          await t.page.locator('#start-fight-btn').click();
          await t.page.locator('#hud-pause-btn').click();
          await t.page.locator('#pause-char-btn').click();
          assert.equal(await t.page.locator('#screen-char-select').isVisible(), true);

          await t.page.locator('#char-next-btn').click();
          await t.page.locator('#start-fight-btn').click();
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
      id: 'T1-F08.5',
      tier: 1,
      feature: 'F8',
      title: 'Remapping P1 light key in #settings-modal to KeyU persists and executes attack in fight',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          const lightBtn = t.page.locator('#remap-grid .remap-btn').filter({ hasText: /light|léger/i }).first();
          await lightBtn.click();
          await t.page.keyboard.press('KeyU');
          await closeSettingsModal(t.page);

          const stored = await readStoredSettings(t.page);
          assert.equal(stored?.keybinds?.p1?.light, 'KeyU');

          await clickModeFromHome(t.page, 'training');
          await selectFighters(t.page, 'sonya', 'aaren');
          await advanceToStageSelect(t.page);
          await selectStageCard(t.page, 'love_song_arena');
          await startFight(t.page, { isFinal: true, waitActiveMs: 1800 });

          await holdKey(t.page, 'KeyD', 700);
          const before = await readHudCanvasMetrics(t.page);
          await tapKey(t.page, 'KeyU', 90);
          await t.page.waitForTimeout(250);
          const after = await readHudCanvasMetrics(t.page);
          assert.ok(after.p2FillCols < before.p2FillCols || after.trainingFrameData.hash !== before.trainingFrameData.hash);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F9: Training Mode Toolbar, Dummy Behaviors & Frame Data/Input HUD (5 tests)
    // =========================================================================
    {
      id: 'T1-F09.1',
      tier: 1,
      feature: 'F9',
      title: 'Entering Training shows #training-toolbar, TRAINING badge, and freezes timer at 99',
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
            waitActiveMs: 1500,
          });
          assert.equal(await t.page.locator('#training-toolbar').isVisible(), true);
          const m1 = await readHudCanvasMetrics(t.page);
          await t.page.waitForTimeout(1300);
          const m2 = await readHudCanvasMetrics(t.page);
          assert.ok(m1.trainingBadge.brightAlpha > 120, 'Expected TRAINING badge on #hud-canvas');
          assert.equal(m1.timerDigits.hash, m2.timerDigits.hash, 'Training timer must remain frozen at 99');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F09.2',
      tier: 1,
      feature: 'F9',
      title: 'Switching #train-dummy-select across modes changes dummy behavior (jump & block_all)',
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
          await t.page.locator('#train-dummy-select').selectOption('jump');
          const frameA = await t.page.locator('#webgl-canvas').screenshot();
          await t.page.evaluate(() => window.__sfGame?.debugStep(50)); // avance la simu (le dummy saute)
          await t.page.waitForTimeout(200);
          const frameB = await t.page.locator('#webgl-canvas').screenshot();
          assert.ok((await computePngMAE(frameA, frameB)) > 2, 'Dummy in jump mode should move visibly');

          await t.page.locator('#train-dummy-select').selectOption('block_all');
          await holdKey(t.page, 'KeyD', 700);
          const beforeHit = await readHudCanvasMetrics(t.page);
          await tapKey(t.page, 'KeyJ', 80);
          await t.page.waitForTimeout(250);
          const afterHit = await readHudCanvasMetrics(t.page);
          // Normal light attack on block deals 0 chip -> P2 full HP preserved
          assert.ok(Math.abs(afterHit.p2FillCols - beforeHit.p2FillCols) <= 2, 'block_all should block normal light');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F09.3',
      tier: 1,
      feature: 'F9',
      title: 'P1 attacks populate left Input History column and bottom-center Frame Data panel',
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
            waitActiveMs: 1200,
          });
          const before = await readHudCanvasMetrics(t.page);
          await holdKey(t.page, 'KeyD', 500);
          await tapKey(t.page, 'KeyJ', 80);
          await tapKey(t.page, 'KeyK', 80);
          await t.page.waitForTimeout(200);
          const after = await readHudCanvasMetrics(t.page);

          assert.notEqual(after.trainingInputs.hash, before.trainingInputs.hash, 'Input history column should update');
          assert.notEqual(after.trainingFrameData.hash, before.trainingFrameData.hash, 'Frame data panel should update');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F09.4',
      tier: 1,
      feature: 'F9',
      title: 'Toggling #train-framedata-btn and #train-inputs-btn hides/shows their #hud-canvas panels',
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
          const onMetrics = await readHudCanvasMetrics(t.page);
          assert.ok(onMetrics.trainingInputs.brightAlpha > 50);
          assert.ok(onMetrics.trainingFrameData.brightAlpha > 100);

          await t.page.locator('#train-inputs-btn').click();
          await t.page.locator('#train-framedata-btn').click();
          // Attendre 2 RAF pour que le HUD soit redessine sans les panels (SwiftShader lent)
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const offMetrics = await readHudCanvasMetrics(t.page);
          assert.equal(offMetrics.trainingInputs.nonZeroAlpha, 0, 'Input History should disappear when toggled OFF');
          assert.equal(offMetrics.trainingFrameData.nonZeroAlpha, 0, 'Frame Data should disappear when toggled OFF');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F09.5',
      tier: 1,
      feature: 'F9',
      title: 'Clicking #train-reset-btn restores P1/P2 HP and resets fighter positions',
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
            waitActiveMs: 1200,
          });
          await t.page.locator('#train-regen-btn').click(); // disable autoRegen
          await holdKeySim(t.page, 'KeyD', 60);
          for (let i = 0; i < 5; i++) {
            await tapKeySim(t.page, 'KeyK', { afterSteps: 45 });
            const hp = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p2?.health ?? 0);
            if (hp < 900) break;
            await holdKeySim(t.page, 'KeyD', 30);
          }
          await t.page.waitForTimeout(250);
          const damagedHp = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p2?.health ?? 0);
          assert.ok(damagedHp < 900, `Expected P2 HP reduced before reset (hp=${damagedHp})`);

          await t.page.locator('#train-reset-btn').click();
          await t.page.waitForTimeout(200);
          const resetHp = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p2?.health ?? 0);
          assert.ok(resetHp > damagedHp, `Expected P2 HP restored after Reset (hp=${resetHp})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F10: Fighter Mechanics & HUD Indicators (5 tests)
    // =========================================================================
    {
      id: 'T1-F10.1',
      tier: 1,
      feature: 'F10',
      title: 'Yu: pressing KeyS+LMB opens radial mask wheel and pressing KeyW equips Bear mask',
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
          const beforeWheel = await readHudCanvasMetrics(t.page);
          await openYuMaskWheel(t.page);
          const wheelState = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p1?.state);
          assert.equal(wheelState, 'MASK_WHEEL', 'Expected MASK_WHEEL state after KeyS+LMB');
          // 2 RAF pour que le HUD redessine la roue radiale
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const wheelMetrics = await readHudCanvasMetrics(t.page);
          assert.ok(
            wheelMetrics.arenaBoxes.nonZeroAlpha - beforeWheel.arenaBoxes.nonZeroAlpha > 400 &&
              wheelMetrics.arenaBoxes.hash !== beforeWheel.arenaBoxes.hash,
            'Expected radial mask wheel drawn on #hud-canvas'
          );

          await tapKeySim(t.page, 'KeyW', { pressSteps: 4, afterSteps: 20 });
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const afterEquip = await readHudCanvasMetrics(t.page);
          assert.notEqual(afterEquip.p1UnderBar.hash, beforeWheel.p1UnderBar.hash, 'Mask timer bar should update after equipping Bear');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F10.2',
      tier: 1,
      feature: 'F10',
      title: 'Charlotte: Super renders Charles duo bar on #hud-canvas and companion VRM in #webgl-canvas',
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
          const before = await readHudCanvasMetrics(t.page);
          // Super necessite un meter plein + plusieurs frames de maintien : holdKeySim avec assez de pas
          await holdKeySim(t.page, 'KeyF', 10);
          // Attendre que le super soit reellement parti (move actif ou flash), puis avancer
          // la simu jusqu'a ce que le duo dure (10s) et que la barre Charles soit dessinee.
          await t.page
            .waitForFunction(
              () => {
                const p1 = window.__sfGame?.fightEngine?.p1;
                return Boolean(
                  p1 && (p1.currentMove?.id === 'charlotte_super_duo' || (window.__sfGame.fightEngine.superFlashFrames ?? 0) > 0)
                );
              },
              { timeout: 20000, polling: 25 }
            )
            .catch(() => {});
          await t.page.evaluate(() => window.__sfGame?.debugStep(30));
          // 2 RAF pour redessiner le HUD avec la barre Charles
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const after = await readHudCanvasMetrics(t.page);
          assert.ok(after.p1UnderBar.blueDominant > before.p1UnderBar.blueDominant + 80, 'Expected blue Charles duo bar under P1 HP');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F10.3',
      tier: 1,
      feature: 'F10',
      title: 'Aaren: Shield (KeyD+KeyE) and Koglog Super (KeyF) display HUD status indicators',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'aaren',
            p2: 'sonya',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const before = await readHudCanvasMetrics(t.page);

          // 1. Trigger Aaren Moving Shield (KeyD + KeyE -> special_side) and verify shield indicator under P1 HP
          await t.page.keyboard.down('KeyD');
          await t.page.evaluate(() => window.__sfGame?.debugStep(5));
          await t.page.keyboard.down('KeyE');
          await t.page.evaluate(() => window.__sfGame?.debugStep(8));
          await t.page.keyboard.up('KeyE');
          await t.page.keyboard.up('KeyD');
          await t.page.evaluate(() => window.__sfGame?.debugStep(20));
          // attendre que le bouclier soit actif cote moteur, puis lire le HUD tout de suite
          await t.page.waitForFunction(
            () => {
              const f = window.__sfGame?.fightEngine?.p1;
              return Boolean(f && (f.currentMove?.id === 'aaren_special_shield' || (f.extra?.aarenShieldFrames ?? 0) > 0));
            },
            { timeout: 4000, polling: 25 }
          );
          const afterShield = await readHudCanvasMetrics(t.page);
          assert.notEqual(
            afterShield.p1UnderBar.hash,
            before.p1UnderBar.hash,
            'Expected Aaren Shield indicator under P1 HP after KeyD+KeyE'
          );

          // 2. Trigger Koglog Super (KeyF) and verify Koglog purple/gold status bar
          // (attendre la fin de l'attaque bouclier : le super n'est pas cancelable depuis un special non connecté)
          await t.page.waitForFunction(
            () => {
              const f = window.__sfGame?.fightEngine?.p1;
              return Boolean(f && f.state === 'IDLE' && !f.currentMove);
            },
            { timeout: 8000, polling: 50 }
          );
          await holdKeySim(t.page, 'KeyF', 10);
          await waitSuperFlash(t.page);
          await waitSuperBanner(t.page);
          const after = await readHudCanvasMetrics(t.page);
          // Le timer Koglog démarre à la frame `startup` du super : on poll jusqu'à ce qu'il soit actif
          await t.page
            .waitForFunction(() => (window.__sfGame?.fightEngine?.p1?.extra?.aarenKoglogTimer ?? 0) > 0, { timeout: 4000, polling: 50 })
            .catch(() => {});
          const kogTimer = await t.page.evaluate(() => window.__sfGame?.fightEngine?.p1?.extra?.aarenKoglogTimer ?? 0);
          assert.ok(
            kogTimer > 0 ||
              after.p1UnderBar.purpleDominant > before.p1UnderBar.purpleDominant + 60 ||
              after.p1UnderBar.yellowDominant > before.p1UnderBar.yellowDominant + 40,
            `Expected Koglog active / purple-gold status bar under P1 HP (kogTimer=${kogTimer})`
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F10.4',
      tier: 1,
      feature: 'F10',
      title: 'Sonya: Pink Cloud (KeyW+KeyE) & Love Song Finale render cleanly without HUD artifacts',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'yu',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1200,
          });
          await t.page.keyboard.down('KeyW');
          await tapKeySim(t.page, 'KeyE', { pressSteps: 4, afterSteps: 25 });
          await t.page.keyboard.up('KeyW');
          await t.page.evaluate(() => window.__sfGame?.debugStep(15));

          const beforeSuper = await t.page.locator('#webgl-canvas').screenshot();
          await t.page.keyboard.down('KeyF');
          await t.page.evaluate(() => window.__sfGame?.debugStep(10));
          await waitSuperFlash(t.page);
          const maeSuper = await maxMaeDuringSuperFlash(t.page, beforeSuper, { earlyStopMae: 8 });
          await t.page.keyboard.up('KeyF');
          assert.ok(maeSuper > 6, `Expected Super visual shift (MAE=${maeSuper.toFixed(2)})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F10.5',
      tier: 1,
      feature: 'F10',
      title: 'Pressing KeyH toggles debug hitboxes/hurtboxes on #hud-canvas and syncs #set-debug-btn',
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
          const off = await readHudCanvasMetrics(t.page);
          assert.equal(off.arenaBoxes.greenDominant, 0, 'Hurtboxes should be off initially');

          await t.page.keyboard.press('KeyH');
          // Attendre 2 RAF pour que le HUD redessine avec les hitboxes (SwiftShader lent)
          await t.page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          );
          const on = await readHudCanvasMetrics(t.page);
          assert.ok(on.arenaBoxes.greenDominant > 100, 'Green hurtboxes should render after pressing H');

          await openSettingsModal(t.page);
          assert.equal(await t.page.locator('#set-debug-btn').getAttribute('aria-pressed'), 'true');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F11: Super Flash, CameraDirector 3D Cinematic & PostFX Bloom (5 tests)
    // =========================================================================
    {
      id: 'T1-F11.1',
      tier: 1,
      feature: 'F11',
      title: 'Triggering Super (KeyF) in Training draws Super Flash banner on #hud-canvas',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'charlotte',
            p2: 'yu',
            stage: 'apollo_studio',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const before = await readHudCanvasMetrics(t.page);
          await t.page.keyboard.down('KeyF');
          await waitSuperBanner(t.page); // bannière détectée in-page pendant le flash (~450ms)
          const during = await readHudCanvasMetrics(t.page);
          await t.page.keyboard.up('KeyF');
          assert.ok(during.superBannerStrip.brightAlpha > before.superBannerStrip.brightAlpha + 4000, 'Expected Super Flash banner on #hud-canvas');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F11.2',
      tier: 1,
      feature: 'F11',
      title: 'During Super Flash, CameraDirector produces dramatic 3D perspective shift on #webgl-canvas',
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
            waitActiveMs: 1200,
          });
          const pre = await t.page.locator('#webgl-canvas').screenshot();
          await t.page.keyboard.down('KeyF');
          await waitSuperFlash(t.page);
          const mae = await maxMaeDuringSuperFlash(t.page, pre, { earlyStopMae: 12 });
          await t.page.keyboard.up('KeyF');
          assert.ok(mae > 10, `Expected significant 3D camera dolly/tilt shift during Super (MAE=${mae.toFixed(2)})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F11.3',
      tier: 1,
      feature: 'F11',
      title: 'After Super cinematic finishes, CameraDirector returns smoothly toward calibrated 2.5D view',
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
          await t.page.keyboard.down('KeyF');
          await waitSuperFlash(t.page);
          const maeDuring = await maxMaeDuringSuperFlash(t.page, pre, { earlyStopMae: 10 });
          await waitSuperFlashEnd(t.page);
          await t.page.keyboard.up('KeyF');
          await t.page.waitForTimeout(1200);
          const post = await t.page.locator('#webgl-canvas').screenshot();

          const maePost = await computePngMAE(pre, post);
          assert.ok(maeDuring > 8, `Expected mid-Super shift (MAE=${maeDuring.toFixed(2)})`);
          assert.ok(maePost < maeDuring, `Expected post-Super return closer to baseline (${maePost.toFixed(2)} < ${maeDuring.toFixed(2)})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F11.4',
      tier: 1,
      feature: 'F11',
      title: 'With quality=haut (UnrealBloomPass threshold 0.88), upper fighter/face band avoids white blowout',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, { quality: 'haut' });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'charlotte',
            stage: 'apollo_studio',
            isFinal: true,
            waitActiveMs: 1200,
          });
          const shot = await t.page.locator('#webgl-canvas').screenshot();
          const upperStats = await analyzeCropWhiteSaturation(shot, {
            leftFrac: 0.25,
            topFrac: 0.28,
            widthFrac: 0.5,
            heightFrac: 0.32,
          });
          assert.ok(
            upperStats.highWhiteRatio < 0.12,
            `Bloom overexposed face/fighter band: ${(upperStats.highWhiteRatio * 100).toFixed(2)}% > 12%`
          );
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F11.5',
      tier: 1,
      feature: 'F11',
      title: 'Switching quality bas vs haut updates 3D rendering (bloom/shadows/DPR) without WebGL errors',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        await seedStoredSettings(t.page, { quality: 'bas' });
        try {
          await launchFullMatch(t.page, `${ctx.baseUrl}/`, {
            mode: 'training',
            p1: 'sonya',
            p2: 'yu',
            stage: 'love_song_arena',
            isFinal: true,
            waitActiveMs: 1000,
          });
          const lowShot = await t.page.locator('#webgl-canvas').screenshot();
          await openSettingsModal(t.page);
          await t.page.locator('#setting-quality').selectOption('haut');
          await closeSettingsModal(t.page);
          await t.page.waitForTimeout(450);
          const highShot = await t.page.locator('#webgl-canvas').screenshot();
          const mae = await computePngMAE(lowShot, highShot);
          assert.ok(mae > 1.5, `Expected visual difference between quality bas and haut (MAE=${mae.toFixed(2)})`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },

    // =========================================================================
    // F12: Loading Pill, Audio/UI Sync & Runtime Stability (5 tests)
    // =========================================================================
    {
      id: 'T1-F12.1',
      tier: 1,
      feature: 'F12',
      title: '#vrm-loading shows progress during 3D asset load and hides once ready',
      requires: 'final',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await t.page.evaluate(() => {
            window.__sawLoadingVisible = false;
            const obs = new MutationObserver(() => {
              const el = document.getElementById('vrm-loading');
              if (el && !el.hidden) window.__sawLoadingVisible = true;
            });
            const el = document.getElementById('vrm-loading');
            if (el) obs.observe(el, { attributes: true });
          });
          await clickModeFromHome(t.page, 'training');
          await advanceToStageSelect(t.page);
          await startFight(t.page, { isFinal: true, waitActiveMs: 500 });
          const res = await t.page.evaluate(() => ({
            sawVisible: Boolean(window.__sawLoadingVisible),
            endHidden: document.getElementById('vrm-loading')?.hidden,
          }));
          assert.equal(res.sawVisible, true, 'Expected #vrm-loading to become visible during VRM/stage load');
          assert.equal(res.endHidden, true, 'Expected #vrm-loading to hide once loading completed');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F12.2',
      tier: 1,
      feature: 'F12',
      title: 'Pressing KeyM toggles #hud-mute-btn and #set-mute-btn aria-pressed in sync',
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
          const before = await t.page.locator('#hud-mute-btn').getAttribute('aria-pressed');
          await t.page.keyboard.press('KeyM');
          await t.page.waitForTimeout(100);
          const after = await t.page.locator('#hud-mute-btn').getAttribute('aria-pressed');
          assert.notEqual(before, after, '#hud-mute-btn aria-pressed should toggle on KeyM');

          await openSettingsModal(t.page);
          const setPressed = await t.page.locator('#set-mute-btn').getAttribute('aria-pressed');
          assert.equal(setPressed, after, '#set-mute-btn aria-pressed must stay synced with #hud-mute-btn');
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F12.3',
      tier: 1,
      feature: 'F12',
      title: '3 full fighter/stage swap cycles succeed without webglcontextlost or runtime errors',
      requires: 'final',
      timeoutMs: 90000,
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const combos = [
            ['sonya', 'charlotte', 'love_song_arena'],
            ['yu', 'aaren', 'artemis_glade'],
            ['aaren', 'sonya', 'apollo_studio'],
          ];
          for (const [p1, p2, st] of combos) {
            await clickModeFromHome(t.page, 'training');
            await selectFighters(t.page, p1, p2);
            await advanceToStageSelect(t.page);
            await selectStageCard(t.page, st);
            await startFight(t.page, { isFinal: true, waitActiveMs: 700 });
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
      id: 'T1-F12.4',
      tier: 1,
      feature: 'F12',
      title: 'Full menu/settings/stage navigation session executes with zero console/page/HTTP errors',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          await openSettingsModal(t.page);
          await t.page.locator('#setting-quality').selectOption('haut');
          await closeSettingsModal(t.page);
          await clickModeFromHome(t.page, 'pve');
          await selectFighters(t.page, 'aaren', 'yu');
          await advanceToStageSelect(t.page);
          await selectStageCard(t.page, 'apollo_studio');
          await startFight(t.page, { isFinal: false, waitActiveMs: 250 });
          await t.page.locator('#hud-pause-btn').click();
          await t.page.locator('#pause-home-btn').click();
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
    {
      id: 'T1-F12.5',
      tier: 1,
      feature: 'F12',
      title: 'Headless Chromium rAF loop runs smoothly without hang or unhandled promise rejections',
      requires: 'm1',
      async run(ctx) {
        const t = await ctx.openPage();
        try {
          await gotoFreshApp(t.page, `${ctx.baseUrl}/`);
          const rafStats = await t.page.evaluate(
            () =>
              new Promise((resolve) => {
                const start = performance.now();
                let frames = 0;
                let done = false;
                const timer = setTimeout(() => {
                  if (!done) {
                    done = true;
                    resolve({ frames, elapsed: performance.now() - start, timedOut: true });
                  }
                }, 2000);
                function step() {
                  if (done) return;
                  frames++;
                  if (frames >= 3) {
                    done = true;
                    clearTimeout(timer);
                    resolve({ frames, elapsed: performance.now() - start, timedOut: false });
                  } else {
                    requestAnimationFrame(step);
                  }
                }
                requestAnimationFrame(step);
              })
          );
          assert.equal(rafStats.timedOut, false, `rAF loop timed out after ${rafStats.elapsed.toFixed(0)}ms (frames=${rafStats.frames})`);
          assert.ok(rafStats.frames >= 3 && rafStats.elapsed < 2000, `Expected >= 3 rAF ticks within 2000ms, got ${rafStats.frames} in ${rafStats.elapsed.toFixed(0)}ms`);
          await t.assertNoRuntimeErrors();
        } finally {
          await t.close();
        }
      },
    },
  ];
}
