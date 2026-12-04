/**
 * hud_overlay.ts — Migration TypeScript (ESM) de src/hud.js (module UMD `window.SF.HUD`).
 *
 * Contenu : dessin du HUD sur canvas 2D (barres de vie, jauge super, timer,
 * roue des masques de Yù, overlay debug hitboxes, bannieres de phase/super,
 * overlay training & stats reseau).
 *
 * - Les constantes viennent de ../core/constants (remplace `root.SF.CONSTANTS`).
 * - Les types viennent de ../core/types ; les champs spécifiques aux persos
 *   (doubleTimer, yuMask, ...) sont definis localement dans HUDDrawFighter.
 * - `window.SF.VFX2D.INK` est remplace par la constante locale INK (meme valeur).
 * - La classe exportee est `HUDOverlay` : constructor(canvas: HTMLCanvasElement),
 *   les methodes publiques portent les memes noms que l'ancien module UMD et
 *   utilisent le contexte 2D du canvas. Les fonctions standalone (ctx en 1er
 *   parametre, signature identique a l'ancien SF.HUD.*) sont aussi exportees.
 */

import { CONSTANTS as C, PHASE } from '../core/constants';
import type {
  CameraState,
  FighterRuntimeState,
  HitboxRect,
  MatchPhase,
  PlayerSlot,
  ProjectileState,
} from '../core/types';

// Remplace (root.SF && root.SF.VFX2D && root.SF.VFX2D.INK) — même valeur que src/vfx2d.js
const INK = '#161026';

const NUMPAD_ARROWS: Record<number, string> = {
  1: '↙',
  2: '↓',
  3: '↘',
  4: '←',
  5: '•',
  6: '→',
  7: '↖',
  8: '↑',
  9: '↗',
};

interface ButtonStyle {
  bg: string;
  text: string;
  label: string;
}

const BUTTON_STYLES: Record<string, ButtonStyle> = {
  A: { bg: '#38bdf8', text: '#082f49', label: 'A' },
  L: { bg: '#38bdf8', text: '#082f49', label: 'L' },
  H: { bg: '#f59e0b', text: '#451a03', label: 'H' },
  S: { bg: '#f472b6', text: '#500724', label: 'S' },
  SP: { bg: '#fde047', text: '#422006', label: 'SP' },
  U: { bg: '#fde047', text: '#422006', label: 'SU' },
  D: { bg: '#a78bfa', text: '#2e1065', label: 'D' },
};

const DUMMY_LABELS: Record<string, string> = {
  stand: 'IMMOBILE',
  crouch: 'ACCROUPI',
  auto_block: 'GARDE AUTO',
  block_all: 'GARDE TOTALE',
  jump: 'SAUT',
  counter_jab: 'CONTRE-ATTAQUE',
};

// ─── Types locaux (champs HUD du moteur legacy, absents de FighterRuntimeState) ───

/** Combattant tel que vu par le HUD (champs per-character optionnels). */
export interface HUDDrawFighter extends FighterRuntimeState {
  doubleTimer?: number;
  doubleMaxTimer?: number;
  yuMask?: number | null;
  yuMaskBroken?: boolean[];
  yuMaskTimer?: number;
  yuHeavyCharge?: number;
  yuWheelHover?: number;
  aarenKoglogTimer?: number;
  aarenShieldFrames?: number;
  aarenShieldHp?: number;
}

/** Etat camera minimal utilise par le HUD (compatible CameraState du core). */
export type HUDCamState = Pick<CameraState, 'camX' | 'camY' | 'camZoom'>;

/** Moteur de combat tel que consomme par le HUD (compatible FightEngine + legacy). */
export interface HUDDrawEngine {
  frame: number;
  roundNumber: number;
  phase: MatchPhase;
  phaseFrame: number;
  roundTimerFrames: number;
  superFlashOwner: PlayerSlot | null;
  endReason: string;
  roundWinnerId: PlayerSlot | 'draw' | null;
  winnerId: PlayerSlot | 'draw' | null;
  p1: HUDDrawFighter;
  p2: HUDDrawFighter;
  projectiles: ReadonlyArray<Pick<ProjectileState, 'x' | 'y' | 'width' | 'height'>>;
  getPushbox(f: HUDDrawFighter): HitboxRect;
  getHurtbox(f: HUDDrawFighter): HitboxRect;
  getActiveHitbox(f: HUDDrawFighter): HitboxRect | null;
  getCharlotteAnchorHurtbox?(f: HUDDrawFighter): HitboxRect | null;
}

export interface TrainingInputEntry {
  dir?: number;
  buttons?: unknown[];
  frames?: number;
}

export interface TrainingFrameData {
  moveName?: string;
  hitLevel?: string;
  advantage?: number;
  startup?: number;
  active?: number;
  recovery?: number;
  total?: number;
  currentFrame?: number;
  phase?: string;
  comboHits?: number;
  comboDamage?: number;
  maxDamage?: number;
  lastHitDamage?: number;
}

export interface TrainingOverlayState {
  active?: boolean;
  dummyMode?: string;
  showInputHistory?: boolean;
  inputHistory?: TrainingInputEntry[];
  showFrameData?: boolean;
  frameData?: TrainingFrameData | null;
}

export interface NetStatsOverlayInfo {
  visible?: boolean;
  connected?: boolean;
  pingMs?: number;
  rttMs?: number;
  lastRollbackFrames?: number;
  rollbackFrames?: number;
}

// ─── Helpers internes ─────────────────────────────────────────────────────────

const _gradCache = new WeakMap<CanvasRenderingContext2D, Record<string, CanvasGradient>>();

function getCachedLinearGradient(
  ctx: CanvasRenderingContext2D,
  key: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: ReadonlyArray<readonly [number, string]>
): CanvasGradient {
  let map = _gradCache.get(ctx);
  if (!map) {
    map = Object.create(null) as Record<string, CanvasGradient>;
    _gradCache.set(ctx, map);
  }
  let g = map[key];
  if (!g) {
    g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i++) {
      g.addColorStop(stops[i][0], stops[i][1]);
    }
    map[key] = g;
  }
  return g;
}

// ─── Fonctions de dessin (signature identique à l'ancien window.SF.HUD.*) ─────

export function drawSlantedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  skew: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + skew, y);
  ctx.lineTo(x + w + skew, y);
  ctx.lineTo(x + w - skew, y + h);
  ctx.lineTo(x - skew, y + h);
  ctx.closePath();
}

export function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  f: HUDDrawFighter,
  rightAligned: boolean
): void {
  const skew = rightAligned ? -8 : 8;
  const maxHp = f.maxHealth || C.MAX_HEALTH;
  const dmgRatio = Math.max(0, f.displayHealth / maxHp);
  const hpRatio = Math.max(0, f.health / maxHp);

  ctx.save();
  drawSlantedBar(ctx, x, y, w, h, skew);
  ctx.fillStyle = '#120b24';
  ctx.fill();
  ctx.clip();

  // Degats rouges retardes
  ctx.fillStyle = '#ef4444';
  if (rightAligned) {
    ctx.fillRect(x - 12 + (w + 24) * (1 - dmgRatio), y, (w + 24) * dmgRatio, h);
  } else {
    ctx.fillRect(x - 12, y, (w + 24) * dmgRatio, h);
  }

  // Vie actuelle + reflet cel-shaded en haut
  ctx.fillStyle = hpRatio < 0.25 ? '#f59e0b' : f.color;
  if (rightAligned) {
    ctx.fillRect(x - 12 + (w + 24) * (1 - hpRatio), y, (w + 24) * hpRatio, h);
  } else {
    ctx.fillRect(x - 12, y, (w + 24) * hpRatio, h);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fillRect(x - 12, y, w + 24, h * 0.35);
  ctx.restore();

  // Contour epais
  drawSlantedBar(ctx, x, y, w, h, skew);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Barre dediee 10s du Double (Charlotte - Sync Duo: Charles) directement sous sa barre de vie
  const hasDuoTimer = f.charId === 'charlotte' && (f.doubleTimer || 0) > 0;
  let metaOffsetY = 0;
  if (hasDuoTimer) {
    const duoMax = f.doubleMaxTimer || C.CHARLOTTE_DOUBLE_DURATION || 600;
    const duoRatio = Math.max(0, Math.min(1, (f.doubleTimer || 0) / Math.max(1, duoMax)));
    const duoY = y + h + 4;
    const duoH = 13;
    const duoSkew = rightAligned ? -5 : 5;
    const doubleTimer = f.doubleTimer || 0;
    const lowTime = doubleTimer < C.FPS * 2;
    const pulse = lowTime && Math.floor(doubleTimer / 6) % 2 === 0;

    ctx.save();
    drawSlantedBar(ctx, x, duoY, w, duoH, duoSkew);
    ctx.fillStyle = '#0c192c';
    ctx.fill();
    ctx.clip();

    const fillGrad = getCachedLinearGradient(
      ctx,
      `duo:${rightAligned ? 1 : 0}:${pulse ? 1 : 0}:${x}:${duoY}:${w}`,
      rightAligned ? x + w : x,
      duoY,
      rightAligned ? x : x + w,
      duoY,
      [
        [0, pulse ? '#e0f2fe' : '#38bdf8'],
        [1, '#e0f2fe'],
      ] as const
    );
    ctx.fillStyle = fillGrad;
    if (rightAligned) {
      ctx.fillRect(x - 10 + (w + 20) * (1 - duoRatio), duoY, (w + 20) * duoRatio, duoH);
    } else {
      ctx.fillRect(x - 10, duoY, (w + 20) * duoRatio, duoH);
    }

    // Reflet cel-shaded superieur
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(x - 10, duoY, w + 20, duoH * 0.42);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = pulse ? 12 : 7;
    drawSlantedBar(ctx, x, duoY, w, duoH, duoSkew);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // Label compteur ✦ CHARLES · X.Xs
    const duoSec = (Math.max(0, doubleTimer) / C.FPS).toFixed(1);
    const duoLabel = `✦ CHARLES · ${duoSec}s`;
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeText(duoLabel, x + w / 2, duoY + 10);
    ctx.fillStyle = pulse ? '#fde047' : '#ffffff';
    ctx.fillText(duoLabel, x + w / 2, duoY + 10);
    ctx.restore();

    metaOffsetY = duoH + 4;
  }

  // --- Statut des masques de Yu : chips, minuterie 5 s et flèche lourde (Ours) ---
  if (f.charId === 'yu') {
    const masks: readonly string[] = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
    const names: Record<string, string> = C.YU_MASK_NAMES || {};
    const colors: Record<string, string> = C.YU_MASK_COLORS || {};
    const broken = f.yuMaskBroken || [];
    const active = typeof f.yuMask === 'number' ? f.yuMask : -1;
    const dur = C.YU_MASK_DURATION_FRAMES || 300;
    const rowY = y + h + 4;
    const chipW = 15;
    const chipH = 12;
    const gap = 3;

    for (let i = 0; i < masks.length; i++) {
      const cx = rightAligned ? x + w - chipW - i * (chipW + gap) : x + i * (chipW + gap);
      ctx.save();
      ctx.globalAlpha = broken[i] ? 0.28 : 1;
      ctx.fillStyle = colors[masks[i]] || '#94a3b8';
      drawSlantedBar(ctx, cx, rowY, chipW, chipH, rightAligned ? -3 : 3);
      ctx.fill();
      ctx.strokeStyle = active === i ? '#ffffff' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = active === i ? 2 : 1;
      ctx.stroke();
      if (broken[i]) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + 3, rowY + 2);
        ctx.lineTo(cx + chipW - 3, rowY + chipH - 2);
        ctx.moveTo(cx + chipW - 3, rowY + 2);
        ctx.lineTo(cx + 3, rowY + chipH - 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    const labelY = rowY + chipH + 9;
    const maskName = active >= 0 ? (names[masks[active]] || masks[active]).toUpperCase() : '';
    const maskSec = active >= 0 ? (Math.max(0, f.yuMaskTimer || 0) / C.FPS).toFixed(1) : '0.0';
    // Hint compact : la touche qui ouvre la roue (aucun masque porté)
    const label = active >= 0 ? `🏹 ${maskName} · ${maskSec}s` : '🏹 BAS + ATTAQUE : ROUE';
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = rightAligned ? 'left' : 'right';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeText(label, rightAligned ? x : x + w, labelY);
    ctx.fillStyle = active >= 0 ? '#ffffff' : '#fca5a5';
    ctx.fillText(label, rightAligned ? x : x + w, labelY);

    if (active >= 0) {
      const barW = 74;
      const bx = rightAligned ? x : x + w - barW;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(bx, labelY + 3, barW, 3);
      ctx.fillStyle = colors[masks[active]] || '#ffffff';
      ctx.fillRect(bx, labelY + 3, barW * Math.max(0, Math.min(1, (f.yuMaskTimer || 0) / dur)), 3);
    }

    const heavyMax = C.YU_HEAVY_ARROW_RECHARGE_FRAMES || 540;
    const heavyRatio = Math.max(0, Math.min(1, (f.yuHeavyCharge || 0) / heavyMax));
    const charged = heavyRatio >= 1;
    const heavyLabel = charged
      ? '⚡ FLÈCHE LOURDE PRÊTE'
      : `⚡ FLÈCHE LOURDE ${Math.round(heavyRatio * 100)}%`;
    ctx.font = 'bold 9px sans-serif';
    ctx.fillStyle = charged ? '#fbbf24' : '#94a3b8';
    ctx.fillText(
      heavyLabel,
      rightAligned ? x : x + w - 78,
      labelY + 16
    );
    ctx.restore();

    metaOffsetY = 46;
  }

  if (f.charId === 'aaren') {
    const koglogTimer = f.aarenKoglogTimer || 0;
    const koglogSec = Math.ceil(koglogTimer / 60);
    const koglogActive = koglogTimer > 0;
    const shieldActive = (f.aarenShieldFrames || 0) > 0;
    const barY = y + h + 6;
    const maxKoglog = C.AAREN_KOGLOG_DURATION_FRAMES || 270;
    const koglogRatio = koglogActive ? Math.max(0, Math.min(1, koglogTimer / maxKoglog)) : 0;

    if (shieldActive || koglogActive) {
      ctx.save();
      let nextY = barY;
      if (shieldActive) {
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#e9d5ff';
        const baseTextX = rightAligned ? x + w - 90 : x;
        ctx.fillText(`🛡 ${Math.max(0, f.aarenShieldHp || 0)}/2`, baseTextX, nextY + 10);
        nextY += 14;
      }

      if (koglogActive) {
        const timerW = 148;
        const timerX = rightAligned ? x : x + w - timerW;
        const timerY = nextY + 2;
        ctx.fillStyle = 'rgba(15, 10, 30, 0.85)';
        ctx.fillRect(timerX, timerY, timerW, 9);
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(timerX + 1, timerY + 1, Math.max(0, (timerW - 2) * koglogRatio), 7);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(timerX, timerY, timerW, 9);
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fef08a';
        ctx.fillText(`★ KOGLOG · ${koglogSec}s`, timerX, timerY + 19);
        metaOffsetY = shieldActive ? 42 : 30;
      } else {
        metaOffsetY = 16;
      }
      ctx.restore();
    }
  }

  if ((f.slowFrames || 0) > 0) {
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = rightAligned ? 'right' : 'left';
    const slowX = rightAligned ? x + w : x;
    const slowY = y + h + 16 + metaOffsetY;
    ctx.fillStyle = '#c084fc';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.strokeText('⏳ RALENTI', slowX, slowY);
    ctx.fillText('⏳ RALENTI', slowX, slowY);
    metaOffsetY += 14;
    ctx.restore();
  }

  // Nom & Points de round (bascule dynamiquement sur CHARLES (BUFF) pendant les 10s)
  const displayName = hasDuoTimer
    ? `${(f.id || 'p1').toUpperCase()} · CHARLES (BUFF)`
    : f.name;
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = rightAligned ? 'left' : 'right';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.strokeText(displayName, rightAligned ? x : x + w, y + h + 18 + metaOffsetY);
  ctx.fillStyle = hasDuoTimer ? '#bae6fd' : '#ffffff';
  ctx.fillText(displayName, rightAligned ? x : x + w, y + h + 18 + metaOffsetY);

  for (let i = 0; i < C.ROUNDS_TO_WIN; i++) {
    const px = rightAligned ? x + w - 12 - i * 20 : x + 12 + i * 20;
    const py = y + h + 14 + metaOffsetY;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < f.roundsWon ? '#facc15' : '#1e1635';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function drawSuperBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  f: HUDDrawFighter,
  leftToRight: boolean,
  frame: number
): void {
  const ratio = f.meter / C.MAX_METER;
  const ready = f.meter >= C.MAX_METER;

  ctx.fillStyle = '#120b24';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fill();

  ctx.fillStyle = ready ? (frame % 14 < 7 ? '#fde047' : f.color) : f.color;
  ctx.beginPath();
  if (leftToRight) {
    ctx.roundRect(x, y, Math.max(0, w * ratio), h, 5);
  } else {
    ctx.roundRect(x + w * (1 - ratio), y, Math.max(0, w * ratio), h, 5);
  }
  ctx.fill();

  ctx.strokeStyle = ready ? '#fde047' : '#fbcfe8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.stroke();

  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = leftToRight ? 'left' : 'right';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  const label = ready ? '★ SUPER PRÊT [Molette / F]' : `SUPER ${Math.floor(f.meter)}%`;
  ctx.strokeText(label, leftToRight ? x : x + w, y - 6);
  ctx.fillStyle = ready ? '#fde047' : '#e2e8f0';
  ctx.fillText(label, leftToRight ? x : x + w, y - 6);
}

export function drawCombo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count: number,
  color: string
): void {
  ctx.save();
  ctx.font = 'italic bold 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.strokeText(`${count} HITS!`, x, y);
  ctx.fillStyle = color;
  ctx.fillText(`${count} HITS!`, x, y);
  ctx.restore();
}

export function drawHUD(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  engine: HUDDrawEngine
): void {
  const barWidth = 365;
  const barHeight = 24;
  const topY = 22;
  const centerX = W / 2;

  // Timer central style arcade
  const seconds = Math.ceil(engine.roundTimerFrames / C.FPS);
  ctx.save();
  ctx.fillStyle = '#160e2a';
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(centerX - 34, topY - 6, 68, 44, 10);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  const secStr = String(seconds).padStart(2, '0');
  ctx.strokeText(secStr, centerX, topY + 25);
  ctx.fillStyle = seconds <= 15 ? '#fb7185' : '#ffffff';
  ctx.fillText(secStr, centerX, topY + 25);
  ctx.restore();

  drawHealthBar(ctx, centerX - 44 - barWidth, topY, barWidth, barHeight, engine.p1, true);
  drawHealthBar(ctx, centerX + 44, topY, barWidth, barHeight, engine.p2, false);

  drawSuperBar(ctx, 28, H - 30, 260, 14, engine.p1, true, engine.frame);
  drawSuperBar(ctx, W - 28 - 260, H - 30, 260, 14, engine.p2, false, engine.frame);

  if (engine.p1.comboCount >= 2) {
    drawCombo(ctx, 102, 134, engine.p1.comboCount, engine.p1.color);
  }
  if (engine.p2.comboCount >= 2) {
    drawCombo(ctx, W - 102, 134, engine.p2.comboCount, engine.p2.color);
  }
}

export function drawSuperFlashBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  engine: HUDDrawEngine,
  camState?: HUDCamState | null
): void {
  const owner = engine.superFlashOwner === 'p1' ? engine.p1 : engine.p2;
  const isSonya = owner.charId === 'sonya';
  const isCharlotte = owner.charId === 'charlotte';
  const isAaren = owner.charId === 'aaren';
  const camX = camState ? camState.camX : W / 2;
  const camY = camState ? camState.camY : H / 2;
  const camZoom = camState ? camState.camZoom : 1;

  // Voile sombre couvrant 100% du viewport (espace ecran)
  ctx.fillStyle = isCharlotte ? 'rgba(8, 16, 36, 0.78)' : isAaren ? 'rgba(18, 6, 36, 0.8)' : 'rgba(10, 6, 22, 0.78)';
  ctx.fillRect(0, 0, W, H);

  // Position du lanceur projetee en coordonnees ecran pour centrer les speed lines
  const screenX = (owner.x - camX) * camZoom + W / 2;
  const screenY = (owner.y - 84 - camY) * camZoom + H / 2;

  ctx.save();
  ctx.translate(screenX, screenY);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24 + engine.frame * 0.08;
    if (isCharlotte) {
      ctx.strokeStyle =
        i % 3 === 0
          ? 'rgba(96, 165, 250, 0.78)'
          : i % 3 === 1
            ? 'rgba(255, 255, 255, 0.62)'
            : 'rgba(224, 242, 254, 0.56)';
    } else if (isAaren) {
      ctx.strokeStyle =
        i % 3 === 0
          ? 'rgba(168, 85, 247, 0.82)'
          : i % 3 === 1
            ? 'rgba(250, 204, 21, 0.7)'
            : 'rgba(233, 213, 255, 0.55)';
    } else if (isSonya) {
      ctx.strokeStyle =
        i % 2 === 0 ? 'rgba(244, 114, 182, 0.7)' : 'rgba(255, 255, 255, 0.5)';
    } else {
      ctx.strokeStyle =
        i % 2 === 0 ? 'rgba(250, 204, 21, 0.75)' : 'rgba(56, 189, 248, 0.55)';
    }
    ctx.lineWidth = i % 3 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 55, Math.sin(a) * 55);
    ctx.lineTo(Math.cos(a) * 1100, Math.sin(a) * 1100);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSuperFlashBanner(
  ctx: CanvasRenderingContext2D,
  W: number,
  _H: number, // H inutilise (banniere a hauteur fixe), conserve pour la signature d'origine
  engine: HUDDrawEngine
): void {
  const owner = engine.superFlashOwner === 'p1' ? engine.p1 : engine.p2;
  const isSonya = owner.charId === 'sonya';
  const isCharlotte = owner.charId === 'charlotte';
  const isAaren = owner.charId === 'aaren';
  const bannerY = 92; // Proprement sous le HUD (barres de vie + noms + rounds)

  ctx.save();
  if (isCharlotte) {
    ctx.fillStyle = getCachedLinearGradient(ctx, `superBanner:${W}:${bannerY}`, 0, bannerY, W, bannerY, [
      [0, '#2563eb'],
      [0.5, '#60a5fa'],
      [1, '#2563eb'],
    ] as const);
  } else if (isAaren) {
    ctx.fillStyle = getCachedLinearGradient(ctx, `superBannerAaren:${W}:${bannerY}`, 0, bannerY, W, bannerY, [
      [0, '#581c87'],
      [0.5, '#a855f7'],
      [1, '#581c87'],
    ] as const);
  } else {
    ctx.fillStyle = isSonya ? '#ec4899' : '#facc15';
  }
  ctx.fillRect(0, bannerY, W, 38);
  if (isCharlotte || isAaren) {
    ctx.fillStyle = isAaren ? 'rgba(250, 204, 21, 0.22)' : 'rgba(224, 242, 254, 0.25)';
    ctx.fillRect(0, bannerY, W, 12);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, bannerY);
  ctx.lineTo(W, bannerY);
  ctx.moveTo(0, bannerY + 38);
  ctx.lineTo(W, bannerY + 38);
  ctx.stroke();

  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  const text = isCharlotte
    ? '★ INVOCATION CHARLES — 10s BUFF MODE ! ★'
    : isAaren
      ? '★ KOGLOG INSTALL — FORME SUPPRESSIVE ! ★'
      : isSonya
        ? '★ LOVE SONG FINALE — 5s CHARM STUN ! ★'
        : '★ SUPER HADOUKEN ! ★';
  ctx.strokeText(text, W / 2, bannerY + 26);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, W / 2, bannerY + 26);
  ctx.restore();
}

export function drawPhaseBanner(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  engine: HUDDrawEngine,
  paused: boolean
): void {
  let title = '';
  let sub = '';

  if (paused) {
    title = 'PAUSE';
    sub = 'Appuie sur P ou Échap pour reprendre';
  } else if (engine.phase === PHASE.INTRO) {
    title = engine.phaseFrame < 55 ? `ROUND ${engine.roundNumber}` : 'FIGHT!';
  } else if (engine.phase === PHASE.KO) {
    title = engine.endReason || 'K.O.!';
  } else if (engine.phase === PHASE.ROUND_END) {
    title =
      engine.roundWinnerId === 'draw'
        ? 'DOUBLE K.O.!'
        : `${engine.roundWinnerId === 'p1' ? engine.p1.name : engine.p2.name} GAGNE LE ROUND !`;
  } else if (engine.phase === PHASE.MATCH_END) {
    title = `${engine.winnerId === 'p1' ? engine.p1.name : engine.p2.name} REMPORTE LE MATCH !`;
    sub = 'Appuie sur R pour rejouer';
  }

  if (!title) return;

  ctx.save();
  ctx.fillStyle = 'rgba(18, 10, 36, 0.72)';
  ctx.fillRect(0, H / 2 - 54, W, sub ? 114 : 88);
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, H / 2 - 54);
  ctx.lineTo(W, H / 2 - 54);
  ctx.moveTo(0, H / 2 - 54 + (sub ? 114 : 88));
  ctx.lineTo(W, H / 2 - 54 + (sub ? 114 : 88));
  ctx.stroke();

  ctx.font = 'italic bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.strokeText(title, W / 2, H / 2 + 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(title, W / 2, H / 2 + 4);

  if (sub) {
    ctx.font = 'bold 16px sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeText(sub, W / 2, H / 2 + 38);
    ctx.fillStyle = '#fbcfe8';
    ctx.fillText(sub, W / 2, H / 2 + 38);
  }
  ctx.restore();
}

/**
 * Icône vectorielle lisible du masque animal (tête stylisée de l'animal),
 * dessinée dressée au point (x, y), rayon ~s.
 */
function drawYuMaskIcon(
  ctx: CanvasRenderingContext2D,
  mask: string,
  x: number,
  y: number,
  s: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 1.2;

  if (mask === 'bear') {
    // Tête d'Ours : petites oreilles rondes, crâne large, museau plat
    ctx.fillStyle = color;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * s * 0.62, -s * 0.74, s * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e7c9a0';
    ctx.beginPath();
    ctx.arc(0, s * 0.34, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(0, s * 0.26, s * 0.15, 0, Math.PI * 2);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * s * 0.32, -s * 0.14, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mask === 'wolf') {
    // Tête de Loup : oreilles pointues dressées, face anguleuse, museau bas
    ctx.fillStyle = color;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.82, -s * 0.4);
      ctx.lineTo(side * s * 0.58, -s * 1.1);
      ctx.lineTo(side * s * 0.24, -s * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-s * 0.78, -s * 0.12);
    ctx.lineTo(-s * 0.36, -s * 0.56);
    ctx.lineTo(s * 0.36, -s * 0.56);
    ctx.lineTo(s * 0.78, -s * 0.12);
    ctx.lineTo(s * 0.46, s * 0.44);
    ctx.lineTo(0, s * 0.86);
    ctx.lineTo(-s * 0.46, s * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(0, s * 0.3);
    ctx.lineTo(s * 0.2, s * 0.62);
    ctx.lineTo(0, s * 1.0);
    ctx.lineTo(-s * 0.2, s * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(0, s * 0.8, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * s * 0.34, -s * 0.16, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mask === 'eagle') {
    // Tête d'Aigle : crâne blanc, sourcils accusés, bec crochu doré
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -s * 0.05, s * 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(-s * 0.2, s * 0.3);
    ctx.quadraticCurveTo(0, s * 0.52, s * 0.2, s * 0.3);
    ctx.quadraticCurveTo(s * 0.16, s * 0.78, 0, s * 0.98);
    ctx.quadraticCurveTo(-s * 0.18, s * 0.82, -s * 0.08, s * 0.56);
    ctx.quadraticCurveTo(-s * 0.22, s * 0.5, -s * 0.2, s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.12, -s * 0.32);
      ctx.lineTo(side * s * 0.62, -s * 0.18);
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * s * 0.3, -s * 0.2, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Tête de Renard Kitsune : grandes oreilles hautes, joues blanches
    ctx.fillStyle = color;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.76, -s * 0.42);
      ctx.lineTo(side * s * 0.5, -s * 1.12);
      ctx.lineTo(side * s * 0.18, -s * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, -s * 0.05, s * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff7ed';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * s * 0.42, s * 0.2, s * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, s * 0.1);
    ctx.lineTo(s * 0.16, s * 0.7);
    ctx.lineTo(0, s * 1.02);
    ctx.lineTo(-s * 0.16, s * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(0, s * 0.82, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * s * 0.32, -s * 0.16, s * 0.13, s * 0.08, side * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Roue radiale 2D des masques de Yu (remplace la roue 3D flottante) :
 * disque gris translucide divisé en 4 quartiers égaux par 2 diagonales
 * nettes à 45° et 135° — HAUT = Ours (0), DROITE = Loup (1), BAS = Aigle (2),
 * GAUCHE = Renard (3), comme YU_MASK_WHEEL_SLOTS côté moteur.
 * Chaque quartier porte une icône vectorielle de l'animal + un repère de
 * direction ; le quartier survolé prend la teinte du masque et une bordure
 * blanche lumineuse, le masque porté est cerclé, un masque brisé est très
 * assombri et barré d'une croix rouge.
 * Dessinée en ESPACE MONDE (centrée sur le buste de Yu), appelée par FightRenderer.
 */
export function drawYuMaskWheel(ctx: CanvasRenderingContext2D, engine: HUDDrawEngine): void {
  if (!engine) return;
  const masks: readonly string[] = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
  const names: Record<string, string> = C.YU_MASK_NAMES || {};
  const colors: Record<string, string> = C.YU_MASK_COLORS || {};
  const maskWheelState = (C.STATE && C.STATE.MASK_WHEEL) || 'MASK_WHEEL';
  const R = 62;

  for (const f of [engine.p1, engine.p2]) {
    if (!f || f.charId !== 'yu' || f.state !== maskWheelState) continue;

    const cx = f.x;
    const cy = f.y - 115;
    const hover = typeof f.yuWheelHover === 'number' ? f.yuWheelHover : -1;
    const worn = typeof f.yuMask === 'number' ? f.yuMask : -1;
    const broken = f.yuMaskBroken || [];

    ctx.save();

    // 1. Disque gris translucide + anneau extérieur net
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(55, 65, 81, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R - 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. Les 2 diagonales nettes à 45° et 135° (4 quartiers égaux)
    for (const a of [-Math.PI / 4, Math.PI / 4]) {
      const dx = Math.cos(a) * (R - 4);
      const dy = Math.sin(a) * (R - 4);
      ctx.beginPath();
      ctx.moveTo(cx - dx, cy - dy);
      ctx.lineTo(cx + dx, cy + dy);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 3. Un quartier par masque, dans l'ordre moteur (0 haut, 1 droite, 2 bas, 3 gauche)
    for (let m = 0; m < masks.length; m++) {
      const mid = -Math.PI / 2 + (m * Math.PI) / 2;
      const key = masks[m];
      const isHover = hover === m;
      const isBroken = Boolean(broken[m]);

      // Quartier survolé : rempli de la teinte du masque + bordure blanche lumineuse
      if (isHover && !isBroken) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R - 2, mid - Math.PI / 4, mid + Math.PI / 4);
        ctx.closePath();
        ctx.fillStyle = colors[key] || '#94a3b8';
        ctx.globalAlpha = 0.4;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Icône vectorielle de l'animal, dressée sur l'axe du quartier
      const iconR = R * 0.62;
      const ix = cx + Math.cos(mid) * iconR;
      const iy = cy + Math.sin(mid) * iconR;
      ctx.save();
      ctx.globalAlpha = isBroken ? 0.22 : isHover ? 1 : 0.92;
      drawYuMaskIcon(ctx, key, ix, iy, 11, colors[key] || '#94a3b8');
      ctx.restore();

      // Masque déjà porté : anneau discret autour de l'icône
      if (worn === m && !isBroken) {
        ctx.beginPath();
        ctx.arc(ix, iy, 15, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (isBroken) {
        // Masque brisé : quartier très assombri + croix rouge
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R - 2, mid - Math.PI / 4, mid + Math.PI / 4);
        ctx.closePath();
        ctx.fillStyle = 'rgba(2, 6, 12, 0.55)';
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(ix - 10, iy - 10);
        ctx.lineTo(ix + 10, iy + 10);
        ctx.moveTo(ix + 10, iy - 10);
        ctx.lineTo(ix - 10, iy + 10);
        ctx.stroke();
      } else {
        // Petit repère de direction : chevron au bord du quartier
        const px = cx + Math.cos(mid) * (R - 13);
        const py = cy + Math.sin(mid) * (R - 13);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(mid);
        ctx.beginPath();
        ctx.moveTo(-4, 5);
        ctx.lineTo(0, -1);
        ctx.lineTo(4, 5);
        ctx.strokeStyle = isHover ? '#ffffff' : 'rgba(226, 232, 240, 0.65)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Centre : point blanc + nom du masque visé
    ctx.beginPath();
    ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    const label =
      hover >= 0 ? (names[masks[hover]] || masks[hover]).toUpperCase() : 'CHOISIS UN MASQUE';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeText(label, cx, cy + R + 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, cx, cy + R + 14);

    ctx.restore();
  }
}

export function drawDebugOverlay(ctx: CanvasRenderingContext2D, engine: HUDDrawEngine): void {
  for (const f of [engine.p1, engine.p2]) {
    const pb = engine.getPushbox(f);
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pb.x, pb.y, pb.width, pb.height);
    ctx.restore();

    const hurt = engine.getHurtbox(f);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 1.5;
    ctx.fillRect(hurt.x, hurt.y, hurt.width, hurt.height);
    ctx.strokeRect(hurt.x, hurt.y, hurt.width, hurt.height);

    // Hurtbox vulnerable de Charlotte en retrait pendant l'invocation de Charles
    if (typeof engine.getCharlotteAnchorHurtbox === 'function') {
      const anchorHurt = engine.getCharlotteAnchorHurtbox(f);
      if (anchorHurt) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.fillRect(anchorHurt.x, anchorHurt.y, anchorHurt.width, anchorHurt.height);
        ctx.strokeRect(anchorHurt.x, anchorHurt.y, anchorHurt.width, anchorHurt.height);
      }
    }

    const hit = engine.getActiveHitbox(f);
    if (hit) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.fillRect(hit.x, hit.y, hit.width, hit.height);
      ctx.strokeRect(hit.x, hit.y, hit.width, hit.height);
    }

    const moveInfo = f.currentMove
      ? `${f.currentMove.name} (${f.stateFrame}/${
          (f.currentMove.startup ?? 0) + (f.currentMove.active ?? 0) + (f.currentMove.recovery ?? 0)
        })`
      : f.state;
    const advText =
      f.frameAdvantage !== 0
        ? ` | Adv ${f.frameAdvantage > 0 ? '+' : ''}${f.frameAdvantage}f`
        : '';

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(f.x - 94, C.GROUND_Y + 26, 188, 22);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${moveInfo}${advText}`, f.x, C.GROUND_Y + 41);
  }

  for (const p of engine.projectiles) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
    ctx.strokeStyle = '#ef4444';
    ctx.strokeRect(p.x - p.width / 2, p.y - p.height / 2, p.width, p.height);
  }
}

/**
 * HUD Mode Entrainement (Fighting-Game Training Overlay):
 * - Colonne gauche verticale : Historique d'inputs (fleche numpad + icones boutons + frames tenues)
 * - Barre bas-centre : Frame Data (Nom du coup, Timeline Startup/Active/Recovery, Avantage +N/-N, Combo/Degats)
 * - Pilule discrete sous le timer : Mode Training + comportement Dummy
 */
export function drawTrainingOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  trainingState?: TrainingOverlayState | null
): void {
  if (!trainingState || !trainingState.active) return;

  ctx.save();

  // 1. Badge discret TRAINING sous le timer central
  const dummyMode = trainingState.dummyMode;
  const dummyLabel = DUMMY_LABELS[dummyMode ?? ''] || String(dummyMode || 'STAND').toUpperCase();
  const badgeText = `TRAINING · ${dummyLabel}`;
  ctx.font = 'bold 10px sans-serif';
  const bw = Math.max(136, ctx.measureText(badgeText).width + 22);
  const bx = W / 2 - bw / 2;
  const by = 66;
  ctx.fillStyle = 'rgba(18, 11, 36, 0.84)';
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 20, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fbcfe8';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, W / 2, by + 13.5);

  // 2. Colonne verticale Input History sur la gauche (plus recent en haut)
  if (trainingState.showInputHistory !== false && Array.isArray(trainingState.inputHistory)) {
    const entries = trainingState.inputHistory.slice(-14).reverse();
    const panelX = 12;
    const panelY = 98;
    const panelW = 114;
    const rowH = 22;
    const headerH = 20;
    const panelH = headerH + Math.max(1, entries.length) * rowH + 6;

    ctx.fillStyle = 'rgba(13, 9, 26, 0.80)';
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(244, 114, 182, 0.16)';
    ctx.beginPath();
    ctx.roundRect(panelX + 1, panelY + 1, panelW - 2, headerH - 1, [7, 7, 0, 0]);
    ctx.fill();

    ctx.font = 'bold 9.5px sans-serif';
    ctx.fillStyle = '#fbcfe8';
    ctx.textAlign = 'left';
    ctx.fillText('INPUTS', panelX + 8, panelY + 13.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('FRM', panelX + panelW - 8, panelY + 13.5);

    if (entries.length === 0) {
      ctx.font = '10px monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.textAlign = 'center';
      ctx.fillText('—', panelX + panelW / 2, panelY + headerH + 15);
    } else {
      for (let i = 0; i < entries.length; i++) {
        const item = entries[i];
        const ry = panelY + headerH + 3 + i * rowH;

        if (i === 0) {
          ctx.fillStyle = 'rgba(244, 114, 182, 0.14)';
          ctx.fillRect(panelX + 3, ry, panelW - 6, rowH - 2);
        }

        // Direction numpad (1..9)
        const dir = item && item.dir ? item.dir : 5;
        const arrow = NUMPAD_ARROWS[dir] || '•';
        ctx.font = dir === 5 ? 'bold 12px sans-serif' : 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = dir === 5 ? 'rgba(148, 163, 184, 0.55)' : '#f8fafc';
        ctx.fillText(arrow, panelX + 16, ry + 14.5);

        // Icones boutons
        const btns = Array.isArray(item.buttons) ? item.buttons : [];
        let bxCur = panelX + 31;
        for (let b = 0; b < Math.min(3, btns.length); b++) {
          const code = String(btns[b]).toUpperCase();
          const st = BUTTON_STYLES[code] || { bg: '#e2e8f0', text: '#0f172a', label: code.slice(0, 2) };
          const pillW = st.label.length > 1 ? 18 : 15;
          ctx.fillStyle = st.bg;
          ctx.beginPath();
          ctx.roundRect(bxCur, ry + 3, pillW, 14, 4);
          ctx.fill();
          ctx.font = 'bold 8.5px sans-serif';
          ctx.fillStyle = st.text;
          ctx.textAlign = 'center';
          ctx.fillText(st.label, bxCur + pillW / 2, ry + 13);
          bxCur += pillW + 3;
        }

        // Compteur frames tenues
        const framesHeld = Math.max(1, Number(item.frames) || 1);
        const frameText = framesHeld > 99 ? '99+' : String(framesHeld);
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'right';
        ctx.fillStyle = i === 0 ? '#fde047' : '#cbd5e1';
        ctx.fillText(frameText, panelX + panelW - 7, ry + 14);
      }
    }
  }

  // 3. Barre Frame Data bas-centre (inseree proprement entre les deux barres Super)
  if (trainingState.showFrameData !== false && trainingState.frameData) {
    const fd = trainingState.frameData;
    const barW = 368;
    const barH = 66;
    const barX = Math.round((W - barW) / 2);
    const barY = H - barH - 6;

    ctx.fillStyle = 'rgba(13, 9, 26, 0.88)';
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 9);
    ctx.fill();
    ctx.stroke();

    // Ligne 1 : Nom du coup + HitLevel + S/A/R + Badge Frame Advantage (+N / -N)
    const moveName = fd.moveName || 'IDLE';
    const maxNameLen = 19;
    const displayName = moveName.length > maxNameLen ? `${moveName.slice(0, maxNameLen - 1)}…` : moveName;

    ctx.font = 'bold 11.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(displayName, barX + 10, barY + 16);

    if (fd.hitLevel) {
      const hl = String(fd.hitLevel).toUpperCase();
      const nameW = ctx.measureText(displayName).width;
      const hlX = barX + 14 + nameW;
      ctx.font = 'bold 8.5px sans-serif';
      const hlW = ctx.measureText(hl).width + 8;
      if (hlX + hlW < barX + barW - 130) {
        ctx.fillStyle = hl === 'LOW' ? 'rgba(56, 189, 248, 0.25)' : hl === 'OVERHEAD' || hl === 'HIGH' ? 'rgba(250, 204, 21, 0.22)' : 'rgba(244, 114, 182, 0.22)';
        ctx.beginPath();
        ctx.roundRect(hlX, barY + 6, hlW, 13, 4);
        ctx.fill();
        ctx.fillStyle = hl === 'LOW' ? '#7dd3fc' : hl === 'OVERHEAD' || hl === 'HIGH' ? '#fde047' : '#fbcfe8';
        ctx.textAlign = 'center';
        ctx.fillText(hl, hlX + hlW / 2, barY + 15);
      }
    }

    // Badge Frame Advantage (+N vert / -N rouge / 0 gris)
    const adv = Number(fd.advantage) || 0;
    const advStr = adv > 0 ? `+${adv}f` : `${adv}f`;
    const advColor = adv > 0 ? '#22c55e' : adv < 0 ? '#ef4444' : '#64748b';
    const advBg = adv > 0 ? 'rgba(34, 197, 94, 0.22)' : adv < 0 ? 'rgba(239, 68, 68, 0.24)' : 'rgba(100, 116, 139, 0.22)';
    const advW = 44;
    const advX = barX + barW - advW - 8;
    ctx.fillStyle = advBg;
    ctx.strokeStyle = advColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(advX, barY + 5, advW, 16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold 10.5px monospace';
    ctx.fillStyle = adv > 0 ? '#86efac' : adv < 0 ? '#fca5a5' : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(advStr, advX + advW / 2, barY + 16.5);

    // Resume S/A/R juste a gauche du badge Advantage
    const startup = Math.max(0, Number(fd.startup) || 0);
    const active = Math.max(0, Number(fd.active) || 0);
    const recovery = Math.max(0, Number(fd.recovery) || 0);
    const total = Math.max(startup + active + recovery, Number(fd.total) || 0);
    ctx.font = 'bold 9.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(total > 0 ? `S${startup} A${active} R${recovery}` : 'S- A- R-', advX - 7, barY + 16);

    // Ligne 2 : Timeline Pips Startup (cyan) / Active (rouge) / Recovery (bleu-violet)
    const tlX = barX + 10;
    const tlY = barY + 26;
    const tlW = barW - 20;
    const tlH = 14;

    ctx.fillStyle = 'rgba(30, 22, 53, 0.9)';
    ctx.beginPath();
    ctx.roundRect(tlX, tlY, tlW, tlH, 4);
    ctx.fill();

    if (total > 0) {
      const curFrame = Math.max(0, Number(fd.currentFrame) || 0);
      const maxSlots = Math.max(total, 24);
      const gap = total <= 42 ? 1.2 : 0.4;
      const pipW = Math.max(1.5, (tlW - 4 - (maxSlots - 1) * gap) / maxSlots);

      for (let fIdx = 0; fIdx < total; fIdx++) {
        let col: string;
        if (fIdx < startup) {
          col = fIdx <= curFrame ? '#38bdf8' : 'rgba(56, 189, 248, 0.35)';
        } else if (fIdx < startup + active) {
          col = fIdx <= curFrame ? '#f43f5e' : 'rgba(244, 63, 94, 0.38)';
        } else {
          col = fIdx <= curFrame ? '#818cf8' : 'rgba(129, 140, 248, 0.32)';
        }
        const px = tlX + 2 + fIdx * (pipW + gap);
        ctx.fillStyle = col;
        ctx.fillRect(px, tlY + 2, pipW, tlH - 4);
      }

      // Curseur blanc sur la frame active actuelle
      if (fd.phase && fd.phase !== 'idle' && curFrame < total) {
        const cx = tlX + 2 + curFrame * (pipW + gap);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx, tlY + 1, Math.max(2, pipW), tlH - 2);
      }
    } else {
      ctx.font = '9px monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.textAlign = 'center';
      ctx.fillText('STARTUP · ACTIVE · RECOVERY', tlX + tlW / 2, tlY + 10);
    }

    // Ligne 3 : Combo Hits / Combo Damage / Max Damage
    const comboHits = Number(fd.comboHits) || 0;
    const comboDmg = Math.round(Number(fd.comboDamage) || 0);
    const maxDmg = Math.round(Number(fd.maxDamage) || 0);
    const lastDmg = Math.round(Number(fd.lastHitDamage) || 0);

    const statY = barY + 56;
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('COMBO:', barX + 10, statY);
    ctx.fillStyle = comboHits >= 2 ? '#f472b6' : '#e2e8f0';
    ctx.fillText(`${comboHits}H`, barX + 52, statY);

    ctx.fillStyle = '#94a3b8';
    ctx.fillText('DMG:', barX + 94, statY);
    ctx.fillStyle = comboDmg > 0 ? '#fde047' : '#e2e8f0';
    ctx.fillText(`${comboDmg}`, barX + 124, statY);

    ctx.fillStyle = '#94a3b8';
    ctx.fillText('LAST:', barX + 180, statY);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(`${lastDmg}`, barX + 216, statY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('MAX:', barX + barW - 44, statY);
    ctx.fillStyle = '#4ade80';
    ctx.fillText(`${maxDmg}`, barX + barW - 10, statY);
  }

  ctx.restore();
}

/**
 * Badge compact reseau (Rollback PvP en ligne):
 * Affiche `ONLINE · XXms · RB: Xf` juste sous le timer central.
 */
export function drawNetStatsOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  _H: number, // H inutilise (pilule a y fixe), conserve pour la signature d'origine
  netStats?: NetStatsOverlayInfo | null
): void {
  if (!netStats) return;
  if (netStats.visible === false) return;

  const connected = Boolean(netStats.connected);
  const ping = Math.max(0, Math.round(Number(netStats.pingMs ?? netStats.rttMs ?? 0)));
  const rbFrames = Math.max(0, Math.round(Number(netStats.lastRollbackFrames ?? netStats.rollbackFrames ?? 0)));

  const label = connected ? `ONLINE · ${ping}ms · RB: ${rbFrames}f` : 'ONLINE · CONNEXION...';
  const dotColor = !connected
    ? '#f59e0b'
    : ping < 60
      ? '#22c55e'
      : ping < 120
        ? '#facc15'
        : '#ef4444';

  ctx.save();
  ctx.font = 'bold 10.5px monospace';
  const textW = ctx.measureText(label).width;
  const pillW = Math.max(150, textW + 30);
  const pillH = 20;
  const x = Math.round(W / 2 - pillW / 2);
  const y = 68;

  ctx.fillStyle = 'rgba(13, 9, 26, 0.86)';
  ctx.strokeStyle = connected ? 'rgba(56, 189, 248, 0.72)' : 'rgba(245, 158, 11, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 10);
  ctx.fill();
  ctx.stroke();

  // Pastille d'etat
  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(x + 12, y + pillH / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 22, y + 13.5);
  ctx.restore();
}

// ─── Classe d'overlay liee a un canvas ────────────────────────────────────────

/**
 * HUDOverlay — pendant ESM/TS de l'ancien `window.SF.HUD` (src/hud.js).
 *
 * @example
 * const hud = new HUDOverlay(document.getElementById('hud') as HTMLCanvasElement);
 * hud.drawHUD(STAGE_WIDTH, STAGE_HEIGHT, engine);
 * hud.drawPhaseBanner(STAGE_WIDTH, STAGE_HEIGHT, engine, paused);
 *
 * Les memes fonctions sont aussi exportees en standalone (ctx en 1er argument,
 * signature identique a l'ancien module UMD) pour un usage direct.
 */
export class HUDOverlay {
  readonly canvas: HTMLCanvasElement;
  private readonly _ctx: CanvasRenderingContext2D | null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this._ctx = canvas.getContext('2d');
  }

  /** Contexte 2D du canvas (null si non disponible). */
  getContext(): CanvasRenderingContext2D | null {
    return this._ctx;
  }

  drawHUD(W: number, H: number, engine: HUDDrawEngine): void {
    if (this._ctx) drawHUD(this._ctx, W, H, engine);
  }

  drawSlantedBar(x: number, y: number, w: number, h: number, skew: number): void {
    if (this._ctx) drawSlantedBar(this._ctx, x, y, w, h, skew);
  }

  drawHealthBar(x: number, y: number, w: number, h: number, f: HUDDrawFighter, rightAligned: boolean): void {
    if (this._ctx) drawHealthBar(this._ctx, x, y, w, h, f, rightAligned);
  }

  drawSuperBar(x: number, y: number, w: number, h: number, f: HUDDrawFighter, leftToRight: boolean, frame: number): void {
    if (this._ctx) drawSuperBar(this._ctx, x, y, w, h, f, leftToRight, frame);
  }

  drawCombo(x: number, y: number, count: number, color: string): void {
    if (this._ctx) drawCombo(this._ctx, x, y, count, color);
  }

  drawPhaseBanner(W: number, H: number, engine: HUDDrawEngine, paused: boolean): void {
    if (this._ctx) drawPhaseBanner(this._ctx, W, H, engine, paused);
  }

  drawSuperFlashBackdrop(W: number, H: number, engine: HUDDrawEngine, camState?: HUDCamState | null): void {
    if (this._ctx) drawSuperFlashBackdrop(this._ctx, W, H, engine, camState);
  }

  drawSuperFlashBanner(W: number, H: number, engine: HUDDrawEngine): void {
    if (this._ctx) drawSuperFlashBanner(this._ctx, W, H, engine);
  }

  drawDebugOverlay(engine: HUDDrawEngine): void {
    if (this._ctx) drawDebugOverlay(this._ctx, engine);
  }

  drawYuMaskWheel(engine: HUDDrawEngine): void {
    if (this._ctx) drawYuMaskWheel(this._ctx, engine);
  }

  drawTrainingOverlay(W: number, H: number, trainingState?: TrainingOverlayState | null): void {
    if (this._ctx) drawTrainingOverlay(this._ctx, W, H, trainingState);
  }

  drawNetStatsOverlay(W: number, H: number, netStats?: NetStatsOverlayInfo | null): void {
    if (this._ctx) drawNetStatsOverlay(this._ctx, W, H, netStats);
  }
}

export default HUDOverlay;
