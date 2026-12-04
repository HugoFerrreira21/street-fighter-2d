import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readHudCanvasMetrics, computePngMAE } from './pixels.mjs';

export const SETTINGS_STORAGE_KEY = 'sf_proto_2d_settings_v1';

export const ROSTER_INFO = [
  { id: 'sonya', name: 'SONYA', maxHp: 900 },
  { id: 'charlotte', name: 'CHARLOTTE', maxHp: 940 },
  { id: 'yu', name: 'YÙ', maxHp: 880 },
  { id: 'aaren', name: 'AAREN', maxHp: 880 },
];

export const STAGE_INFO = [
  { id: 'love_song_arena', name: 'Love Song Arena', char: 'Sonya · Aphrodite' },
  { id: 'artemis_glade', name: "Clairière d'Artémis", char: 'Yù · Artémis' },
  { id: 'apollo_studio', name: "Studio Solaire d'Apollon", char: 'Charlotte · Apollon' },
];

export async function gotoFreshApp(page, url) {
  // Sous SwiftShader + charge memoire, le chargement initial (WebP, VRM, GLB) peut
  // depasser le defaut Playwright de 30s : on releve le budget global de la page.
  page.setDefaultTimeout(90000);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 60000 });
}

export async function seedStoredSettings(page, payload) {
  // Graine UNE SEULE FOIS par onglet : addInitScript se rejoue a chaque navigation
  // (reload), ce qui ecraserait les valeurs persistees par l'app entre-temps.
  // sessionStorage survit au reload dans le meme onglet -> flag fiable.
  await page.addInitScript(
    ({ key, value }) => {
      const flag = `__e2e_seeded_${key}`;
      if (window.sessionStorage.getItem(flag)) return;
      window.sessionStorage.setItem(flag, '1');
      window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    },
    { key: SETTINGS_STORAGE_KEY, value: payload }
  );
}

export async function readStoredSettings(page) {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, SETTINGS_STORAGE_KEY);
}

export async function clickModeFromHome(page, mode = 'pve') {
  const btnId =
    mode === 'local2p' ? '#home-play-2p' : mode === 'training' ? '#home-play-training' : '#home-play-pve';
  await page.locator(btnId).click();
  await page.waitForFunction(() => {
    const el = document.getElementById('screen-char-select');
    return Boolean(el && !el.hidden);
  });
}

export async function selectFighters(page, p1Id, p2Id) {
  if (p1Id) {
    await page.locator(`#p1-roster .char-btn[data-char-id="${p1Id}"]`).click();
  }
  if (p2Id) {
    await page.locator(`#p2-roster .char-btn[data-char-id="${p2Id}"]`).click();
  }
}

export async function advanceToStageSelect(page) {
  await page.locator('#char-next-btn').click();
  await page.waitForFunction(() => {
    const el = document.getElementById('screen-stage-select');
    return Boolean(el && !el.hidden);
  });
}

export async function selectStageCard(page, stageId) {
  const idx = STAGE_INFO.findIndex((s) => s.id === stageId);
  assert.ok(idx >= 0, `Unknown stageId: ${stageId}`);
  const card = page.locator('#stage-grid .stage-card').nth(idx);
  await card.click();
  const checked = await card.getAttribute('aria-checked');
  assert.equal(checked, 'true', `Stage card ${stageId} should become aria-checked="true"`);
}

export async function startFight(page, { isFinal = false, waitActiveMs = 450 } = {}) {
  await page.locator('#start-fight-btn').click();
  await page.waitForFunction(() => {
    const hud = document.getElementById('fight-hud-bar');
    const stage = document.getElementById('screen-stage-select');
    return Boolean(hud && !hud.hidden && stage && stage.hidden);
  });

  if (isFinal) {
    // Wait for VRM/Stage loading pill to appear & hide (or settle if cached)
    await page
      .waitForFunction(
        () => {
          const pill = document.getElementById('vrm-loading');
          return !pill || pill.hidden;
        },
        { timeout: 15000 }
      )
      .catch(() => {});
  }
  if (waitActiveMs > 0) {
    await page.waitForTimeout(waitActiveMs);
  }
}

export async function launchFullMatch(
  page,
  baseUrl,
  { mode = 'pve', p1 = 'sonya', p2 = 'charlotte', stage = 'love_song_arena', difficulty = null, isFinal = true, waitActiveMs = 1900 } = {}
) {
  await gotoFreshApp(page, baseUrl);
  await clickModeFromHome(page, mode);
  if (mode === 'pve' && difficulty) {
    await page.locator('#char-difficulty-select').selectOption(difficulty);
  }
  await selectFighters(page, p1, p2);
  await advanceToStageSelect(page);
  await selectStageCard(page, stage);
  await startFight(page, { isFinal, waitActiveMs: 0 });
  if (isFinal) {
    // Attendre le demarrage reel du combat (phase FIGHT + VRM prets) plutot qu'un delai fixe.
    await waitForFightReady(page).catch(() => {});
  }
  if (waitActiveMs > 0) await page.waitForTimeout(waitActiveMs);
}

export async function openSettingsModal(page) {
  const visibleTriggers = [
    '#home-settings-btn',
    '#char-settings-btn',
    '#stage-settings-btn',
    '#hud-settings-btn',
  ];
  for (const sel of visibleTriggers) {
    if (await page.locator(sel).isVisible()) {
      await page.locator(sel).click();
      await page.waitForSelector('#settings-modal[open]', { timeout: 3000 });
      return;
    }
  }
  throw new Error('No visible settings trigger found');
}

export async function closeSettingsModal(page) {
  await page.locator('#settings-modal button[value="done"]').click();
  await page.waitForFunction(() => {
    const dlg = document.getElementById('settings-modal');
    return Boolean(dlg && !dlg.hasAttribute('open'));
  });
}

export async function holdKey(page, code, durationMs) {
  await page.keyboard.down(code);
  // Avance la simu par debugStep pendant le maintien (RAF trop lent sous SwiftShader :
  // un hold de 500ms wall-clock ne fait que ~3 frames RAF = ~18 pas de simu, insuffisant).
  const steps = Math.max(1, Math.round(durationMs / 16.67));
  await page.evaluate((n) => window.__sfGame?.debugStep(n), Math.min(steps, 120));
  await page.waitForTimeout(Math.min(durationMs, 100));
  await page.keyboard.up(code);
  await page.evaluate((n) => window.__sfGame?.debugStep(Math.round(n / 3)), Math.min(steps, 120));
}

// Sous SwiftShader (headless) le RAF tourne a ~6 fps : un tap < ~166ms peut tomber
// entre deux polls et etre perdu. On pilote la simu par debugStep + minimum wall-clock.
export async function tapKey(page, code, holdMs = 80) {
  const hold = Math.max(240, holdMs);
  await page.keyboard.down(code);
  await page.evaluate((n) => window.__sfGame?.debugStep(n), Math.max(3, Math.round(hold / 16.67 / 2)));
  await page.waitForTimeout(Math.min(hold, 80));
  await page.keyboard.up(code);
  await page.evaluate((n) => window.__sfGame?.debugStep(n), Math.max(10, Math.round(hold / 16.67)));
}

/**
 * Attend que le combat soit reellement demarre cote simu : hook window.__sfGame pose
 * par main.ts, assets VRM prets (chargement reel, cap en temps reel), puis avance la
 * simulation jusqu'a la phase FIGHT via debugStep (sans attendre le rendu SwiftShader,
 * qui tourne a quelques fps seulement en headless).
 */
export async function waitForFightReady(page, { timeoutMs = 90000 } = {}) {
  await page.waitForFunction(
    () => {
      const g = window.__sfGame;
      const stage = g && g.vrmStage; // champ private TS, accessible a l'execution
      return Boolean(stage && (stage.ready === true || stage.failed === true));
    },
    { timeout: timeoutMs }
  );
  await page.evaluate(() => {
    const g = window.__sfGame;
    if (!g || !g.fightEngine) return;
    for (let i = 0; i < 40 && g.fightEngine.phase !== 'FIGHT'; i++) g.debugStep(10);
  });
  await page.waitForFunction(
    () => {
      const g = window.__sfGame;
      return Boolean(g && g.fightEngine && g.fightEngine.phase === 'FIGHT');
    },
    { timeout: 15000 }
  );
  // Attendre 2 frames RAF pour que le HUD soit redessine apres le passage en FIGHT
  // (sinon le canvas 2D peut encore contenir la banniere INTRO dessinee avant le debugStep).
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
}

/** Attend que le Super Flash demarre (superFlashFrames > 0) — polling rapide, le flash ne dure que ~24 frames. */
export async function waitSuperFlash(page, timeoutMs = 6000) {
  await page.waitForFunction(
    () => (window.__sfGame?.fightEngine?.superFlashFrames ?? 0) > 0,
    { timeout: timeoutMs, polling: 25 }
  );
}

/** Attend la fin du Super Flash (superFlashFrames === 0). */
export async function waitSuperFlashEnd(page, timeoutMs = 15000) {
  await page.waitForFunction(
    () => (window.__sfGame?.fightEngine?.superFlashFrames ?? 0) === 0,
    { timeout: timeoutMs, polling: 25 }
  );
}

/**
 * Prend plusieurs screenshots de #webgl-canvas pendant que le Super Flash est actif
 * (superFlashFrames > 0) et retourne le MAE max contre `preShot`. À appeler juste après
 * le début du flash : robuste contre la latence des screenshots (la fenêtre de flash
 * ne dure que ~22 frames).
 */
export async function maxMaeDuringSuperFlash(page, preShot, { maxShots = 8, earlyStopMae = 0 } = {}) {
  let best = 0;
  for (let i = 0; i < maxShots; i++) {
    const flash = await page.evaluate(() => window.__sfGame?.fightEngine?.superFlashFrames ?? 0);
    if (flash === 0 && i > 0) break;
    const shot = await page.locator('#webgl-canvas').screenshot();
    const mae = await computePngMAE(preShot, shot);
    if (mae > best) best = mae;
    if (best >= earlyStopMae && earlyStopMae > 0) break;
    await page.waitForTimeout(60);
  }
  return best;
}

/**
 * Échantillonne la caméra du CameraDirector pendant le Super Flash (tant que superFlashFrames > 0)
 * et retourne le delta max observé (|Δz|/baseZ + |rotation.z|). Déterministe, insensible à la
 * latence des screenshots (utile quand le navigateur est chargé en fin de suite).
 */
export async function maxSuperCameraDelta(page, { maxSamples = 60 } = {}) {
  let best = 0;
  for (let i = 0; i < maxSamples; i++) {
    const s = await page.evaluate(() => {
      const g = window.__sfGame;
      const dir = g?.cameraDirector;
      const cam = dir?.camera;
      const flash = g?.fightEngine?.superFlashFrames ?? 0;
      if (!cam || !dir) return { flash, delta: 0 };
      const baseZ = dir.baseZ || cam.position.z || 1;
      const delta = Math.abs(cam.position.z - baseZ) / Math.abs(baseZ) + Math.abs(cam.rotation.z);
      return { flash, delta };
    });
    if (s.delta > best) best = s.delta;
    if (s.flash === 0 && i > 0) break;
    await page.waitForTimeout(30);
  }
  return best;
}

/**
 * Attend que la bannière Super soit réellement dessinée sur #hud-canvas (bande 100,92 -> 860,130,
 * brightAlpha = pixels alpha > 180). Poll in-page à 25ms : la fenêtre du flash (~22 frames ≈ 450ms)
 * est trop courte pour un screenshot Node fiable.
 */
export async function waitSuperBanner(page, timeoutMs = 8000, minBright = 3000) {
  await page.waitForFunction(
    (min) => {
      const hud = document.getElementById('hud-canvas');
      if (!(hud instanceof HTMLCanvasElement)) return false;
      const ctx = hud.getContext('2d');
      if (!ctx) return false;
      const W = hud.width || 960;
      const x0 = 100;
      const y0 = 92;
      const w = Math.min(760, W - x0);
      const h = 38;
      const img = ctx.getImageData(x0, y0, w, h).data;
      let bright = 0;
      for (let i = 3; i < img.length; i += 4) if (img[i] > 180) bright++;
      return bright > min;
    },
    minBright,
    { timeout: timeoutMs, polling: 25 }
  );
}

/** Appuie sur une touche pendant `pressSteps` pas de simu (via debugStep), puis laisse `afterSteps` pas. */
export async function tapKeySim(page, code, { pressSteps = 4, afterSteps = 30 } = {}) {
  await page.keyboard.down(code);
  await page.evaluate((n) => window.__sfGame?.debugStep(n), pressSteps);
  await page.keyboard.up(code);
  await page.evaluate((n) => window.__sfGame?.debugStep(n), afterSteps);
}

/** Maintient une touche pendant `steps` pas de simu (via debugStep). */
export async function holdKeySim(page, code, steps) {
  await page.keyboard.down(code);
  await page.evaluate((n) => window.__sfGame?.debugStep(n), steps);
  await page.keyboard.up(code);
}

/**
 * Opens Yu's radial MASK_WHEEL by holding KeyS briefly with a quick left mouse click
 * (input.attackA -> yu_down = MASK_WHEEL) on .stage-frame (< 120ms KeyS hold total),
 * staying well under YU_MASK_WHEEL_HOLD_FRAME = 12 (200ms at 60 FPS) so Eagle is not auto-picked.
 */
export async function openYuMaskWheel(page) {
  const box = await page.locator('.stage-frame').boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, '.stage-frame bounding box missing');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // Piloter la simu par debugStep (RAF trop lent sous SwiftShader) : KeyS maintenu
  // pendant le clic LMB pour ouvrir la roue des masques.
  // Retry (max 3) : la fenetre down+attackA depend du frame exact ou le LMB est lu.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.down('KeyS');
    await page.evaluate(() => window.__sfGame?.debugStep(5));
    await page.mouse.down({ button: 'left' });
    await page.evaluate(() => window.__sfGame?.debugStep(3));
    await page.mouse.up({ button: 'left' });
    await page.evaluate(() => window.__sfGame?.debugStep(2));
    await page.keyboard.up('KeyS');
    await page.evaluate(() => window.__sfGame?.debugStep(3));
    const state = await page.evaluate(() => window.__sfGame?.fightEngine?.p1?.state);
    if (state === 'MASK_WHEEL') return;
    // Laisser retomber l'etat (accroupi/fin d'animation) avant de reessayer
    await page.evaluate(() => window.__sfGame?.debugStep(20));
  }
}

/**
 * Actively drives P1 forward and attacks in PvE Best-of-3 until #match-end-overlay opens.
 */
export async function driveMatchToEnd(page, { maxMs = 95000 } = {}) {
  const initialHud = await readHudCanvasMetrics(page);
  if (initialHud.p1Bar.brightAlpha < 100 && initialHud.p2Bar.brightAlpha < 100) {
    throw new Error('Health bars not rendered on #hud-canvas — active match simulation not running');
  }
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const done = await page.evaluate(() => {
      const ov = document.getElementById('match-end-overlay');
      return Boolean(ov && !ov.hidden);
    });
    if (done) return;

    // Avancer la simu par pas fixes (debugStep) : independant du fps du rendu headless.
    await holdKeySim(page, 'KeyD', 20);
    await tapKeySim(page, 'KeyK', { afterSteps: 25 });
    await tapKeySim(page, 'KeyE', { afterSteps: 25 });
    await tapKeySim(page, 'KeyF', { afterSteps: 40 });
    await page.waitForTimeout(30);
  }
  await page.waitForFunction(
    () => {
      const ov = document.getElementById('match-end-overlay');
      return Boolean(ov && !ov.hidden);
    },
    { timeout: 10000 }
  );
}

export async function captureArtifactScreenshot(page, screenshotDir, filename) {
  if (!screenshotDir) return null;
  fs.mkdirSync(screenshotDir, { recursive: true });
  const outPath = path.join(screenshotDir, filename);
  await page.screenshot({ path: outPath });
  return outPath;
}
