import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readHudCanvasMetrics } from './pixels.mjs';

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
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#screen-home, #webgl-error-overlay.visible', { timeout: 15000 });
}

export async function seedStoredSettings(page, payload) {
  await page.addInitScript(
    ({ key, value }) => {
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
  await startFight(page, { isFinal, waitActiveMs });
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
  await page.waitForTimeout(durationMs);
  await page.keyboard.up(code);
}

export async function tapKey(page, code, holdMs = 80) {
  await holdKey(page, code, holdMs);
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
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(20);
  await page.mouse.down({ button: 'left' });
  await page.waitForTimeout(45);
  await page.mouse.up({ button: 'left' });
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(80);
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

    await page.keyboard.down('KeyD');
    try {
      await page.waitForTimeout(260);
    } finally {
      await page.keyboard.up('KeyD');
    }
    await tapKey(page, 'KeyK', 65);
    await tapKey(page, 'KeyE', 65);
    await tapKey(page, 'KeyF', 65);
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
