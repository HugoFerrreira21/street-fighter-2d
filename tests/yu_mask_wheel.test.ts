/**
 * Roue radiale 2D des masques de Yu : suite comportementale headless.
 *
 * On importe la VRAIE fonction drawYuMaskWheel de src/render/hud_overlay.ts et
 * on enregistre tous les appels Canvas 2D produits sur un contexte fantome — on
 * verifie donc le dessin reel (disque gris, quartiers, survol, masque porte,
 * masque brise), pas seulement le texte de la source.
 */
import { describe, it, expect } from 'vitest';
import { CONSTANTS as C } from '../src/core/constants';
import { drawYuMaskWheel } from '../src/render/hud_overlay';

const R = 62;
const ICON_R = R * 0.62;

/** Contexte Canvas 2D fantome qui enregistre chaque appel et chaque affectation. */
function makeRecordingCtx() {
  const log: any[][] = [];
  const ctx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'measureText') return () => ({ width: 12 });
        if (typeof prop === 'symbol') return undefined;
        return (...args: any[]) => log.push([String(prop), ...args]);
      },
      set(_t, prop, value) {
        log.push([`set:${String(prop)}`, value]);
        return true;
      },
    }
  );
  return { ctx, log };
}

const has = (log: any[][], name: string, ...values: any[]) =>
  log.some((entry) => entry[0] === name && values.every((v, i) => entry[i + 1] === v));

/** Angle median du quartier m (0 = HAUT, 1 = DROITE, 2 = BAS, 3 = GAUCHE). */
const quarterMid = (m: number) => -Math.PI / 2 + (m * Math.PI) / 2;

function yuFighter(over: any = {}) {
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
const otherFighter = () => ({ id: 'p2', charId: 'sonya', x: 700, y: C.GROUND_Y, state: 'IDLE' });

describe('Yu — Roue 2D des masques (drawYuMaskWheel)', () => {
  it('Roue 2D : disque gris translucide centre sur le buste, uniquement pendant MASK_WHEEL', () => {
    const idle = makeRecordingCtx();
    drawYuMaskWheel(idle.ctx, {
      p1: yuFighter({ state: C.STATE.IDLE }),
      p2: otherFighter(),
    });
    expect(idle.log).toHaveLength(0);

    const nonYu = makeRecordingCtx();
    drawYuMaskWheel(nonYu.ctx, {
      p1: yuFighter({ charId: 'sonya' }),
      p2: otherFighter(),
    });
    expect(nonYu.log).toHaveLength(0);

    const { ctx, log } = makeRecordingCtx();
    drawYuMaskWheel(ctx, { p1: yuFighter(), p2: otherFighter() });
    expect(has(log, 'set:fillStyle', 'rgba(55, 65, 81, 0.9)')).toBeTruthy();
    expect(
      log.some(([op, x, y, r]) => op === 'arc' && r === R && x === 480 && y === C.GROUND_Y - 115)
    ).toBeTruthy();
    expect(has(log, 'set:strokeStyle', '#e2e8f0')).toBeTruthy();

    // Miroir : la roue de P2 suit aussi son propre buste
    const m = makeRecordingCtx();
    drawYuMaskWheel(m.ctx, {
      p1: otherFighter(),
      p2: yuFighter({ id: 'p2', x: 700 }),
    });
    expect(
      m.log.some(([op, x, y, r]) => op === 'arc' && r === R && x === 700 && y === C.GROUND_Y - 115)
    ).toBeTruthy();
  });

  it('Roue 2D : 2 diagonales nettes a 45 et 135 degres (4 quartiers egaux)', () => {
    const { ctx, log } = makeRecordingCtx();
    drawYuMaskWheel(ctx, { p1: yuFighter(), p2: otherFighter() });

    const cx = 480;
    const cy = C.GROUND_Y - 115;
    const d = Math.cos(Math.PI / 4) * (R - 4);
    expect(
      log.some(([op, x, y]) => op === 'moveTo' && Math.abs(x - (cx - d)) < 1e-6 && Math.abs(y - (cy + d)) < 1e-6)
    ).toBeTruthy();
    expect(
      log.some(([op, x, y]) => op === 'moveTo' && Math.abs(x - (cx - d)) < 1e-6 && Math.abs(y - (cy - d)) < 1e-6)
    ).toBeTruthy();
    expect(
      log.some(([op, x, y]) => op === 'lineTo' && Math.abs(x - (cx + d)) < 1e-6 && Math.abs(y - (cy - d)) < 1e-6)
    ).toBeTruthy();
    expect(
      log.some(([op, x, y]) => op === 'lineTo' && Math.abs(x - (cx + d)) < 1e-6 && Math.abs(y - (cy + d)) < 1e-6)
    ).toBeTruthy();
  });

  it('Roue 2D : HAUT = Ours (0), DROITE = Loup (1), BAS = Aigle (2), GAUCHE = Renard (3)', () => {
    const { ctx, log } = makeRecordingCtx();
    drawYuMaskWheel(ctx, { p1: yuFighter(), p2: otherFighter() });

    const cx = 480;
    const cy = C.GROUND_Y - 115;

    // Une icone vectorielle dressée dans chacun des 4 quartiers, sur l axe median
    for (let q = 0; q < 4; q++) {
      const ix = cx + Math.cos(quarterMid(q)) * ICON_R;
      const iy = cy + Math.sin(quarterMid(q)) * ICON_R;
      expect(
        log.some(([op, x, y]) => op === 'translate' && Math.abs(x - ix) < 1e-6 && Math.abs(y - iy) < 1e-6)
      ).toBeTruthy();
      // Petit repere de direction (chevron au bord du quartier)
      const px = cx + Math.cos(quarterMid(q)) * (R - 13);
      const py = cy + Math.sin(quarterMid(q)) * (R - 13);
      expect(
        log.some(([op, x, y]) => op === 'translate' && Math.abs(x - px) < 1e-6 && Math.abs(y - py) < 1e-6)
      ).toBeTruthy();
    }

    // Le quartiers survole est rempli de la teinte du masque + bordure blanche
    const hover = makeRecordingCtx();
    drawYuMaskWheel(hover.ctx, { p1: yuFighter({ yuWheelHover: 1 }), p2: otherFighter() });
    expect(has(hover.log, 'set:fillStyle', C.YU_MASK_COLORS.wolf)).toBeTruthy();
    expect(
      hover.log.some(
        ([op, , , r, a0, a1]) =>
          op === 'arc' &&
          r === R - 2 &&
          Math.abs(a0 - (quarterMid(1) - Math.PI / 4)) < 1e-6 &&
          Math.abs(a1 - (quarterMid(1) + Math.PI / 4)) < 1e-6
      )
    ).toBeTruthy();
    expect(has(hover.log, 'set:strokeStyle', '#ffffff')).toBeTruthy();
    expect(has(hover.log, 'set:lineWidth', 3)).toBeTruthy();

    // Le masque deja porte est marque d un anneau discret autour de son icone
    const worn = makeRecordingCtx();
    drawYuMaskWheel(worn.ctx, { p1: yuFighter({ yuMask: 0 }), p2: otherFighter() });
    const topIconX = cx + Math.cos(quarterMid(0)) * ICON_R;
    const topIconY = cy + Math.sin(quarterMid(0)) * ICON_R;
    expect(
      worn.log.some(
        ([op, x, y, r]) =>
          op === 'arc' && r === 15 && Math.abs(x - topIconX) < 1e-6 && Math.abs(y - topIconY) < 1e-6
      )
    ).toBeTruthy();
    expect(has(worn.log, 'set:strokeStyle', 'rgba(255, 255, 255, 0.7)')).toBeTruthy();
  });

  it('Roue 2D : masque brise tres assombri et barre d une croix rouge', () => {
    const { ctx, log } = makeRecordingCtx();
    const cx = 480;
    const cy = C.GROUND_Y - 115;
    drawYuMaskWheel(ctx, {
      p1: yuFighter({ yuMaskBroken: [false, false, true, false] }),
      p2: otherFighter(),
    });

    expect(has(log, 'set:fillStyle', 'rgba(2, 6, 12, 0.55)')).toBeTruthy();
    expect(has(log, 'set:strokeStyle', '#ef4444')).toBeTruthy();

    // La croix barre l icone du quartier BAS (Aigle, index 2)
    const ix = cx + Math.cos(quarterMid(2)) * ICON_R;
    const iy = cy + Math.sin(quarterMid(2)) * ICON_R;
    expect(
      log.some(([op, x, y]) => op === 'moveTo' && Math.abs(x - (ix - 10)) < 1e-6 && Math.abs(y - (iy - 10)) < 1e-6)
    ).toBeTruthy();
    // L icone brisee est presque eteinte
    expect(has(log, 'set:globalAlpha', 0.22)).toBeTruthy();
  });
});
