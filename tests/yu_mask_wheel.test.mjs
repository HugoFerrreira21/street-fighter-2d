/**
 * Roue radiale 2D des masques de Yu : suite comportementale headless.
 *
 * hud.js est un script navigateur (IIFE attachee a window) : on fournit un
 * window global avec les VRAIES constantes du moteur, puis on enregistre tous
 * les appels Canvas 2D produits par HUD.drawYuMaskWheel sur un contexte
 * fantome — on verifie donc le dessin reel (disque gris, quartiers, survol,
 * masque porte, masque brise), pas seulement le texte de la source.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const C = require('../src/constants.js');

// hud.js s'attache a window.SF (IIFE navigateur) : window doit exister AVANT
globalThis.window = globalThis.window || {};
globalThis.window.SF = globalThis.window.SF || { CONSTANTS: C };
new Function(fs.readFileSync(path.join(ROOT, 'src', 'hud.js'), 'utf8'))();
const HUD = globalThis.window.SF.HUD;

const R = 62;
const ICON_R = R * 0.62;

/** Contexte Canvas 2D fantome qui enregistre chaque appel et chaque affectation. */
function makeRecordingCtx() {
  const log = [];
  const ctx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'measureText') return () => ({ width: 12 });
        if (typeof prop === 'symbol') return undefined;
        return (...args) => log.push([String(prop), ...args]);
      },
      set(_t, prop, value) {
        log.push([`set:${String(prop)}`, value]);
        return true;
      },
    }
  );
  return { ctx, log };
}

const has = (log, name, ...values) =>
  log.some((entry) => entry[0] === name && values.every((v, i) => entry[i + 1] === v));

/** Angle median du quartier m (0 = HAUT, 1 = DROITE, 2 = BAS, 3 = GAUCHE). */
const quarterMid = (m) => -Math.PI / 2 + (m * Math.PI) / 2;

function yuFighter(over = {}) {
  return {
    id: 'p1',
    charId: 'yu',
    x: 480,
    y: C.GROUND_Y,
    state: C.STATE.MASK_WHEEL,
    yuMask: -1,
    yuWheelHover: -1,
    yuMaskBroken: [false, false, false, false],
    ...over,
  };
}
const ryuFighter = () => ({ id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' });

test('Roue 2D : disque gris translucide centre sur le buste, uniquement pendant MASK_WHEEL', () => {
  const idle = makeRecordingCtx();
  HUD.drawYuMaskWheel(idle.ctx, {
    p1: yuFighter({ state: C.STATE.IDLE }),
    p2: ryuFighter(),
  });
  assert.equal(idle.log.length, 0, 'aucune roue hors MASK_WHEEL');

  const nonYu = makeRecordingCtx();
  HUD.drawYuMaskWheel(nonYu.ctx, {
    p1: yuFighter({ charId: 'sonya' }),
    p2: ryuFighter(),
  });
  assert.equal(nonYu.log.length, 0, 'aucune roue pour un combattant non-Yu');

  const { ctx, log } = makeRecordingCtx();
  HUD.drawYuMaskWheel(ctx, { p1: yuFighter(), p2: ryuFighter() });
  assert.ok(
    has(log, 'set:fillStyle', 'rgba(55, 65, 81, 0.9)'),
    'disque gris translucide rgba(55, 65, 81, 0.9)'
  );
  assert.ok(
    log.some(([op, x, y, r]) => op === 'arc' && r === R && x === 480 && y === C.GROUND_Y - 115),
    'centree sur le buste de Yu (f.x, f.y - 115), rayon 62'
  );
  assert.ok(has(log, 'set:strokeStyle', '#e2e8f0'), 'anneau exterieur net');

  // Miroir : la roue de P2 suit aussi son propre buste
  const m = makeRecordingCtx();
  HUD.drawYuMaskWheel(m.ctx, {
    p1: ryuFighter(),
    p2: yuFighter({ id: 'p2', x: 700 }),
  });
  assert.ok(
    m.log.some(([op, x, y, r]) => op === 'arc' && r === R && x === 700 && y === C.GROUND_Y - 115),
    'P2 Yu en MASK_WHEEL a sa roue centree sur son buste'
  );
});

test('Roue 2D : 2 diagonales nettes a 45 et 135 degres (4 quartiers egaux)', () => {
  const { ctx, log } = makeRecordingCtx();
  HUD.drawYuMaskWheel(ctx, { p1: yuFighter(), p2: ryuFighter() });

  const cx = 480;
  const cy = C.GROUND_Y - 115;
  const d = Math.cos(Math.PI / 4) * (R - 4);
  assert.ok(
    log.some(([op, x, y]) => op === 'moveTo' && Math.abs(x - (cx - d)) < 1e-6 && Math.abs(y - (cy + d)) < 1e-6),
    'diagonale (coin bas-gauche) tracee depuis le rim'
  );
  assert.ok(
    log.some(([op, x, y]) => op === 'moveTo' && Math.abs(x - (cx - d)) < 1e-6 && Math.abs(y - (cy - d)) < 1e-6),
    'diagonale (coin haut-gauche) tracee depuis le rim'
  );
  assert.ok(
    log.some(([op, x, y]) => op === 'lineTo' && Math.abs(x - (cx + d)) < 1e-6 && Math.abs(y - (cy - d)) < 1e-6),
    'elle traverse le centre jusqu au coin oppose'
  );
  assert.ok(
    log.some(([op, x, y]) => op === 'lineTo' && Math.abs(x - (cx + d)) < 1e-6 && Math.abs(y - (cy + d)) < 1e-6),
    'la seconde diagonale croise la premiere'
  );
});

test('Roue 2D : HAUT = Ours (0), DROITE = Loup (1), BAS = Aigle (2), GAUCHE = Renard (3)', () => {
  const { ctx, log } = makeRecordingCtx();
  HUD.drawYuMaskWheel(ctx, { p1: yuFighter(), p2: ryuFighter() });

  const cx = 480;
  const cy = C.GROUND_Y - 115;

  // Une icone vectorielle dressée dans chacun des 4 quartiers, sur l axe median
  for (let q = 0; q < 4; q++) {
    const ix = cx + Math.cos(quarterMid(q)) * ICON_R;
    const iy = cy + Math.sin(quarterMid(q)) * ICON_R;
    assert.ok(
      log.some(([op, x, y]) => op === 'translate' && Math.abs(x - ix) < 1e-6 && Math.abs(y - iy) < 1e-6),
      `icone du quartier ${q} posee sur son axe (${ix.toFixed(1)}, ${iy.toFixed(1)})`
    );
    // Petit repere de direction (chevron au bord du quartier)
    const px = cx + Math.cos(quarterMid(q)) * (R - 13);
    const py = cy + Math.sin(quarterMid(q)) * (R - 13);
    assert.ok(
      log.some(([op, x, y]) => op === 'translate' && Math.abs(x - px) < 1e-6 && Math.abs(y - py) < 1e-6),
      `repere de direction du quartier ${q}`
    );
  }

  // Le quartiers survole est rempli de la teinte du masque + bordure blanche
  const hover = makeRecordingCtx();
  HUD.drawYuMaskWheel(hover.ctx, { p1: yuFighter({ yuWheelHover: 1 }), p2: ryuFighter() });
  assert.ok(has(hover.log, 'set:fillStyle', C.YU_MASK_COLORS.wolf), 'quartier DROITE teinte Loup');
  assert.ok(
    hover.log.some(
      ([op, , , r, a0, a1]) =>
        op === 'arc' &&
        r === R - 2 &&
        Math.abs(a0 - (quarterMid(1) - Math.PI / 4)) < 1e-6 &&
        Math.abs(a1 - (quarterMid(1) + Math.PI / 4)) < 1e-6
    ),
    'le secteur survole couvre -45 a +45 degres (quartier DROITE)'
  );
  assert.ok(has(hover.log, 'set:strokeStyle', '#ffffff'), 'bordure blanche lumineuse');
  assert.ok(has(hover.log, 'set:lineWidth', 3), 'epaisse, bien visible');

  // Le masque deja porte est marque d un anneau discret autour de son icone
  const worn = makeRecordingCtx();
  HUD.drawYuMaskWheel(worn.ctx, { p1: yuFighter({ yuMask: 0 }), p2: ryuFighter() });
  const topIconX = cx + Math.cos(quarterMid(0)) * ICON_R;
  const topIconY = cy + Math.sin(quarterMid(0)) * ICON_R;
  assert.ok(
    worn.log.some(
      ([op, x, y, r]) =>
        op === 'arc' && r === 15 && Math.abs(x - topIconX) < 1e-6 && Math.abs(y - topIconY) < 1e-6
    ),
    "l anneau du masque porte entoure l icone du quartier HAUT (Ours, index 0)"
  );
  assert.ok(has(worn.log, 'set:strokeStyle', 'rgba(255, 255, 255, 0.7)'), 'anneau discret');
});

test('Roue 2D : masque brise tres assombri et barre d une croix rouge', () => {
  const { ctx, log } = makeRecordingCtx();
  const cx = 480;
  const cy = C.GROUND_Y - 115;
  HUD.drawYuMaskWheel(ctx, {
    p1: yuFighter({ yuMaskBroken: [false, false, true, false] }),
    p2: ryuFighter(),
  });

  assert.ok(has(log, 'set:fillStyle', 'rgba(2, 6, 12, 0.55)'), 'quartier brise tres assombri');
  assert.ok(has(log, 'set:strokeStyle', '#ef4444'), 'croix rouge');

  // La croix barre l icone du quartier BAS (Aigle, index 2)
  const ix = cx + Math.cos(quarterMid(2)) * ICON_R;
  const iy = cy + Math.sin(quarterMid(2)) * ICON_R;
  assert.ok(
    log.some(([op, x, y]) => op === 'moveTo' && Math.abs(x - (ix - 10)) < 1e-6 && Math.abs(y - (iy - 10)) < 1e-6),
    'croix tracee sur l icone du masque brise'
  );
  // L icone brisee est presque eteinte
  assert.ok(has(log, 'set:globalAlpha', 0.22), 'icone brisee tres assombrie');
});
