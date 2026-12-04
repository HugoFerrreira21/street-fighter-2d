/**
 * Tests du set d'attaque de Yù (Artemis · The Huntress), conformes à la spec :
 *  - 4 Normaux à chaîne libre (3 coups max) : Flèche / Arc corps à corps / Pluie / Roue des masques
 *  - 4 masques qui tiennent 5 s puis se brisent (inutilisables pour le round)
 *  - 16 Spéciaux (4 par masque) + le Super Pluie des 4 Masques (4 vagues, 4,5 s)
 *
 * Porté de tests/yu.test.js (node:test) vers Vitest, sur imports TypeScript
 * natifs (src/core/*, src/characters/registry).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CONSTANTS } from '../src/core/constants';
import { ALL_MOVES, CHARACTER_PLUGINS } from '../src/characters/registry';
import { FightEngine, emptyInput } from '../src/core/engine';

// Modules TypeScript natifs (plus de chargeur CJS legacy).
const C = CONSTANTS;
const MOVES = ALL_MOVES;
const CHARACTERS = CHARACTER_PLUGINS;
const { STATE, PHASE } = C;

const ROOT = path.resolve(import.meta.dirname, '..');

function skipIntro(engine: any) {
  for (let i = 0; i < C.INTRO_FRAMES + 4; i++) {
    if (engine.phase === PHASE.FIGHT) break;
    step1(engine, emptyInput());
  }
  expect(engine.phase).toBe(PHASE.FIGHT);
}

function newFight() {
  const engine = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
  engine.__log = [];
  engine.__seenArrows = new Set();
  skipIntro(engine);
  engine.p1.x = 300;
  engine.p2.x = 760;
  engine.p1.facing = 1;
  engine.p2.facing = -1;
  return engine;
}

/** Équipe un masque comme le ferait la roue (0=Ours, 1=Loup, 2=Aigle, 3=Renard). */
function equip(engine: any, index: number) {
  engine.p1.extra.yuMask = index;
  engine.p1.extra.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;
}

/** Ouvre la roue (Normal Bas) puis choisit un masque avec la direction demandée. */
function wheelPick(engine: any, dir: string) {
  step1(engine, { down: true, attackA: true });
  expect(engine.p1.state).toBe(STATE.MASK_WHEEL);
  step1(engine, {}); // on relâche Bas pour que la visée soit un appui net
  expect(engine.p1.state).toBe(STATE.MASK_WHEEL);
  const input: any = {};
  input[dir] = true;
  step1(engine, input);
}

function step1(engine: any, input: any = {}) {
  engine.step(input, emptyInput());
  if (engine.__log) engine.__log.push(...engine.events);
  if (engine.__seenArrows) {
    for (const proj of engine.projectiles) engine.__seenArrows.add(proj.kind);
  }
}

/** Types de flèches aperçus au moins une frame (elles peuvent toucher et disparaître). */
function sawArrow(engine: any, kind: string) {
  return Boolean(engine.__seenArrows && engine.__seenArrows.has(kind));
}

function run(engine: any, frames: number, input: any = {}) {
  for (let i = 0; i < frames; i++) step1(engine, input);
}

function yuArrows(engine: any) {
  return engine.projectiles.filter((p: any) => String(p.kind).startsWith('arrow'));
}

function moveId(engine: any) {
  return (engine.p1.currentMove && engine.p1.currentMove.id) || '';
}

function eventsOf(engine: any, type: string) {
  return (engine.__log || []).concat(engine.events).filter((e: any) => e && e.type === type);
}

// ===========================================================================
// Roster / moveset
// ===========================================================================

describe('Yu — Roster / moveset', () => {
  it('Yu: perso, stats et plan de touches conformes au set', () => {
    expect(CHARACTER_PLUGINS.yu.meta).toBeTruthy();
    expect(CHARACTER_PLUGINS.yu.meta.id).toBe('yu');
    expect(CHARACTER_PLUGINS.yu.meta.maxHp).toBe(880);

    const m = CHARACTER_PLUGINS.yu.meta.moveMap;
    // 4 Normaux : 3 chaînes de 3 coups + la roue des masques en Bas
    expect(m.normal_neutral).toEqual(['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3']);
    expect(m.normal_side).toEqual(['yu_side_1', 'yu_side_2', 'yu_side_3']);
    expect(m.normal_up).toEqual(['yu_up_1', 'yu_up_2', 'yu_up_3']);
    expect(m.normal_down).toEqual(['yu_down']);

    // 16 Spéciaux répartis par masque (Ours, Loup, Aigle, Renard)
    for (const slot of ['special_neutral', 'special_side', 'special_down', 'special_up']) {
      expect(Array.isArray(m[slot].byMask)).toBeTruthy();
      expect(m[slot].byMask).toHaveLength(4);
      for (const id of m[slot].byMask) expect(MOVES[id]).toBeTruthy();
    }
    expect(m.super).toBe('yu_super_four_masks');
  });

  it('Yu: les 33 coups du set existent dans MOVES', () => {
    const ids = [
      'yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3',
      'yu_side_1', 'yu_side_2', 'yu_side_3',
      'yu_up_1', 'yu_up_2', 'yu_up_3',
      'yu_down',
      'yu_jump_light', 'yu_jump_heavy',
      'yu_bear_neutral', 'yu_bear_side', 'yu_bear_down', 'yu_bear_up',
      'yu_wolf_neutral', 'yu_wolf_side', 'yu_wolf_down', 'yu_wolf_up',
      'yu_eagle_neutral', 'yu_eagle_side', 'yu_eagle_down', 'yu_eagle_up',
      'yu_fox_neutral', 'yu_fox_side', 'yu_fox_down', 'yu_fox_up',
      'yu_super_four_masks',
    ];
    for (const id of ids) expect(MOVES[id]).toBeTruthy();

    const yuIds = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));
    expect(yuIds).toHaveLength(33);
  });
});

// ===========================================================================
// 4 Normaux
// ===========================================================================

describe('Yu — 4 Normaux', () => {
  it('Yu Normale Neutre: flèche simple qui retombe si personne n’est touché', () => {
    const engine = newFight();
    step1(engine, { attackA: true });
    run(engine, 12);

    const arrow = yuArrows(engine)[0];
    expect(arrow).toBeTruthy();
    expect(arrow.kind).toBe('arrow_simple');
    expect(arrow.gravity).toBeGreaterThan(0);
    expect(arrow.vanishOnGround).toBe(true);

    // Le tir part bien vers l'avant
    const x0 = arrow.x;
    run(engine, 10);
    const stillThere = yuArrows(engine)[0];
    if (stillThere) expect(stillThere.x).toBeGreaterThan(x0);
  });

  it('Yu Normale Neutre: chaîne de 3 coups, chacun avec son animation', () => {
    const engine = newFight();
    const chain: string[] = [];
    for (let i = 0; i < 90; i++) {
      step1(engine, i % 2 === 0 ? { attackA: true } : {});
      const id = moveId(engine);
      if (id && chain[chain.length - 1] !== id) chain.push(id);
    }
    expect(chain.slice(0, 3)).toEqual(['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3']);
    // 3 coups maximum : la série ne produit jamais un 4e coup distinct
    expect([...new Set(chain)].sort()).toEqual(['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3']);
  });

  it('Yu Normale Côté: bois de l’arc, flèche en main, tir à bout portant qui repousse', () => {
    const engine = newFight();
    engine.p2.x = 330; // au contact

    const chain: string[] = [];
    for (let i = 0; i < 90; i++) {
      step1(engine, i % 2 === 0 ? { attackA: true, right: true } : { right: true });
      const id = moveId(engine);
      if (id && chain[chain.length - 1] !== id) chain.push(id);
    }
    expect(chain[0]).toBe('yu_side_1');
    expect(chain).toContain('yu_side_2');
    expect(chain).toContain('yu_side_3');

    const pointBlank = MOVES.yu_side_3;
    expect(pointBlank.spawnsProjectile.kind).toBe('arrow_pointblank');
    expect(pointBlank.pushbackHit).toBeGreaterThanOrEqual(8);
    // À bout portant la flèche touche dans la même frame : on lit l'événement de tir
    expect(
      eventsOf(engine, 'arrow_shot').some((e) => e.kind === 'arrow_pointblank') ||
        sawArrow(engine, 'arrow_pointblank')
    ).toBeTruthy();
  });

  it('Yu Normale Haut: pluie de flèches (3 coups)', () => {
    const engine = newFight();
    step1(engine, { attackA: true, up: true });
    expect(moveId(engine)).toBe('yu_up_1');
    run(engine, MOVES.yu_up_1.startup + 2);
    const rain = yuArrows(engine).filter((p: any) => p.kind === 'arrow_rain');
    expect(rain.length).toBeGreaterThanOrEqual(3);
    expect(rain.every((p: any) => p.gravity > 0 && p.vanishOnGround)).toBeTruthy();
  });
});

// ===========================================================================
// Normal Bas : la roue crantée des 4 masques
// ===========================================================================

describe('Yu — Normal Bas : la roue crantée des 4 masques', () => {
  it('Yu Normal Bas: roue crantée, les 4 directions choisissent les 4 masques', () => {
    const expected: Record<string, number> = { up: 0, right: 1, down: 2, left: 3 };
    for (const [dir, index] of Object.entries(expected)) {
      const engine = newFight();
      wheelPick(engine, dir);
      expect(engine.p1.extra.yuMask).toBe(index);
      expect(engine.p1.extra.yuMaskTimer).toBe(C.YU_MASK_DURATION_FRAMES);
      expect(engine.p1.state).not.toBe(STATE.MASK_WHEEL);
      expect(eventsOf(engine, 'yu_wheel_open').length).toBeGreaterThan(0);
      expect(eventsOf(engine, 'yu_mask_change').some((e) => e.index === index)).toBeTruthy();
    }
  });

  it('Yu roue: une direction MAINTENUE 0,2 s valide le masque (dont le Bas qui ouvre)', () => {
    // Le Bas maintien choisit Aigle sans qu'on ait à relâcher puis réappuyer
    const engine = newFight();
    step1(engine, { down: true, attackA: true });
    expect(engine.p1.state).toBe(STATE.MASK_WHEEL);
    for (let i = 0; i < C.YU_MASK_WHEEL_HOLD_FRAME + 4; i++) step1(engine, { down: true });
    expect(engine.p1.extra.yuMask).toBe(2);
    expect(engine.p1.state).toBe(STATE.IDLE);

    // Une direction latérale maintenue vaut aussi validation
    const engine2 = newFight();
    step1(engine2, { down: true, attackA: true });
    step1(engine2, {});
    for (let i = 0; i < C.YU_MASK_WHEEL_HOLD_FRAME + 2; i++) step1(engine2, { right: true });
    expect(engine2.p1.extra.yuMask).toBe(1);
  });

  it('Yu roue: on peut changer de masque même en en portant déjà un', () => {
    const engine = newFight();
    wheelPick(engine, 'right'); // Loup
    expect(engine.p1.extra.yuMask).toBe(1);
    // > MOTION_WINDOW (14f) au neutre pour purger l'historique de directions,
    // sinon le ↓→← de la 2e roue est lu comme un QCF et lance un spécial.
    run(engine, 20);

    wheelPick(engine, 'left'); // Renard (remplace le Loup)
    expect(engine.p1.extra.yuMask).toBe(3);
    expect(engine.p1.extra.yuMaskTimer).toBe(C.YU_MASK_DURATION_FRAMES);
    expect(engine.p1.extra.yuMaskBroken).toEqual([false, false, false, false]);

    // Et on peut même rééquiper le même masque pour repartir sur 5 s
    run(engine, 20);
    engine.p1.extra.yuMaskTimer = 30;
    wheelPick(engine, 'left');
    expect(engine.p1.extra.yuMaskTimer).toBe(C.YU_MASK_DURATION_FRAMES);
  });

  it('Yu roue: valider avec Haut ne fait pas sauter Yu', () => {
    const engine = newFight();
    step1(engine, { down: true, attackA: true });
    step1(engine, {});
    step1(engine, { up: true });
    expect(engine.p1.extra.yuMask).toBe(0);
    for (let i = 0; i < 20; i++) step1(engine, { up: true });
    expect(engine.p1.grounded).toBe(true);
    expect(engine.p1.state).toBe(STATE.IDLE);

    // Une fois la touche relâchée, le contrôle revient normalement
    run(engine, 3, {});
    step1(engine, { up: true });
    expect(engine.p1.state).toBe(STATE.JUMP);
  });

  it('Yu masque: tient 5 s puis se brise et devient inutilisable pour le round', () => {
    const engine = newFight();
    wheelPick(engine, 'right'); // Loup
    expect(engine.p1.extra.yuMask).toBe(1);

    // Toujours porté après 4,9 s
    run(engine, C.YU_MASK_DURATION_FRAMES - 10);
    expect(engine.p1.extra.yuMask).toBe(1);

    run(engine, 20);
    expect(engine.p1.extra.yuMask).toBe(-1);
    expect(engine.p1.extra.yuMaskBroken[1]).toBe(true);
    expect(eventsOf(engine, 'yu_mask_break').some((e) => e.index === 1)).toBeTruthy();

    // Une seconde roue refuse le masque brisé
    wheelPick(engine, 'right');
    expect(engine.p1.extra.yuMask).toBe(-1);
    expect(eventsOf(engine, 'yu_mask_denied').some((e) => e.index === 1)).toBeTruthy();
    // La roue reste ouverte après un refus : on la ferme explicitement (esquive)
    step1(engine, { dodge: true });
    expect(engine.p1.state).not.toBe(STATE.MASK_WHEEL);

    // Les autres masques restent disponibles
    wheelPick(engine, 'up');
    expect(engine.p1.extra.yuMask).toBe(0);
  });
});

describe('Yu — Sans masque porté', () => {
  it('Yu masque: sans masque, les 4 Spéciaux sont indisponibles', () => {
    const engine = newFight();
    expect(engine.p1.extra.yuMask).toBe(-1);
    for (const input of [{ special: true }, { special: true, right: true }, { special: true, down: true }, { special: true, up: true }]) {
      step1(engine, input);
      expect(engine.p1.state).not.toBe(STATE.ATTACK);
      run(engine, 20);
    }
  });

  it('Yu masque: sans masque, les flèches sont neutres et un Spécial tenté émet yu_mask_needed', () => {
    // Flèches sans masque : yuMask "normal", couleur bois neutre (pas "bear")
    const engine = newFight();
    step1(engine, { attackA: true });
    run(engine, MOVES.yu_neutral_1.startup + 1);
    const arrow = yuArrows(engine)[0];
    expect(arrow).toBeTruthy();
    expect(arrow.yuMask).toBe('normal');
    expect(arrow.color).toBe('#e2e8f0');

    // Spécial tenté sans masque : feedback explicite au lieu d'un échec silencieux
    const engine2 = newFight();
    engine2.events.length = 0;
    step1(engine2, { special: true });
    expect(eventsOf(engine2, 'yu_mask_needed').length).toBeGreaterThan(0);
    expect(engine2.p1.state).not.toBe(STATE.ATTACK);
    expect(engine2.p1.extra.yuMask).toBe(-1);
  });
});

// ===========================================================================
// MASQUE OURS (marron) — lourd, courte portée, gros recul
// ===========================================================================

describe('Yu — Masque Ours', () => {
  it('Yu Ours Neutre: flèche lourde rechargeable, visible dans le dos une fois prête', () => {
    const engine = newFight();
    equip(engine, 0);
    engine.p1.extra.yuHeavyCharge = 0; // flèche lourde non rechargée

    // Pas de flèche lourde rechargée → le coup ne part pas
    step1(engine, { special: true });
    expect(engine.p1.state).not.toBe(STATE.ATTACK);

    // Recharge terminée → le tir part et consomme la flèche
    engine.p1.extra.yuHeavyCharge = C.YU_HEAVY_ARROW_RECHARGE_FRAMES;
    step1(engine, { special: true });
    expect(moveId(engine)).toBe('yu_bear_neutral');
    expect(engine.p1.extra.yuHeavyCharge).toBe(0);
    expect(engine.events.some((e: any) => e.type === 'yu_heavy_fired')).toBeTruthy();

    run(engine, MOVES.yu_bear_neutral.startup + 2);
    const heavy = yuArrows(engine).find((p: any) => p.kind === 'arrow_heavy');
    expect(heavy).toBeTruthy();
    expect(heavy.heavy).toBeGreaterThan(1);
    expect(heavy.width).toBeGreaterThanOrEqual(60);
    expect(heavy.height).toBeGreaterThanOrEqual(20);
  });

  it('Yu Ours Côté: impact brise-élan projette jusqu’au coin de l’écran', () => {
    const engine = newFight();
    equip(engine, 0);
    step1(engine, { special: true, right: true });
    expect(moveId(engine)).toBe('yu_bear_side');

    run(engine, MOVES.yu_bear_side.startup + 2);
    const shot = yuArrows(engine).find((p: any) => p.kind === 'arrow_heavy_short');
    expect(shot).toBeTruthy();
    expect(shot.knockbackCorner).toBe(true);
  });

  it('Yu Ours Bas: tir au sol launcher avec onde d’impact', () => {
    const engine = newFight();
    equip(engine, 0);
    step1(engine, { special: true, down: true });
    expect(moveId(engine)).toBe('yu_bear_down');

    const cfg = MOVES.yu_bear_down.spawnsProjectile;
    expect(cfg.kind).toBe('arrow_launcher');
    expect(cfg.launchVy).toBeLessThanOrEqual(-10);
    expect(cfg.groundBurst).toBeTruthy();
    expect(cfg.groundBurst.width).toBeGreaterThanOrEqual(100);

    // La flèche part vers le sol puis éclate en onde de choc
    run(engine, MOVES.yu_bear_down.startup + 1);
    expect(yuArrows(engine).some((p: any) => p.kind === 'arrow_launcher' || p.kind === 'arrow_shockwave')).toBeTruthy();

    run(engine, 40);
    expect(
      eventsOf(engine, 'yu_ground_burst').length > 0 ||
        yuArrows(engine).some((p: any) => p.kind === 'arrow_shockwave')
    ).toBeTruthy();
  });

  it('Yu Ours Haut: anti-air lourd plaque l’adversaire au sol', () => {
    const engine = newFight();
    equip(engine, 0);
    step1(engine, { special: true, up: true });
    expect(moveId(engine)).toBe('yu_bear_up');

    run(engine, MOVES.yu_bear_up.startup + 2);
    const shot = yuArrows(engine).find((p: any) => p.kind === 'arrow_heavy_antiair');
    expect(shot).toBeTruthy();
    expect(shot.vy).toBeLessThan(0);
    expect(shot.slamDown).toBe(true);
  });

  it('Yu Ours: portée réduite et vraie retombée lourde (les flèches s’écrasent au sol)', () => {
    // Frame data exacte des 3 flèches de l’Ours
    const bearNeutral = MOVES.yu_bear_neutral.spawnsProjectile;
    expect(bearNeutral.speed).toBe(9.2);
    expect(bearNeutral.gravity).toBe(0.42);
    expect(bearNeutral.gravityDelay).toBe(12);
    expect(bearNeutral.vanishOnGround).toBe(true);
    expect(bearNeutral.lifetime).toBe(46);

    const bearSide = MOVES.yu_bear_side.spawnsProjectile;
    expect(bearSide.speed).toBe(14);
    expect(bearSide.gravity).toBe(0.85);
    expect(bearSide.gravityDelay).toBe(6);
    expect(bearSide.vanishOnGround).toBe(true);
    expect(bearSide.lifetime).toBe(42);
    expect(bearSide.knockbackCorner).toBe(true);

    const bearUp = MOVES.yu_bear_up.spawnsProjectile;
    expect(bearUp.speed).toBe(9.5);
    expect(bearUp.vy).toBe(-10.5);
    expect(bearUp.gravity).toBe(0.58);
    expect(bearUp.gravityDelay).toBe(4);
    expect(bearUp.vanishOnGround).toBe(true);
    expect(bearUp.lifetime).toBe(46);

    // Comportement : la Flèche Lourde retombe et s'écrase au sol (aucun impact adverse)
    const engine = newFight();
    equip(engine, 0);
    engine.p1.extra.yuHeavyCharge = C.YU_HEAVY_ARROW_RECHARGE_FRAMES;
    step1(engine, { special: true });
    run(engine, MOVES.yu_bear_neutral.startup + 1);
    const heavy = yuArrows(engine).find((p: any) => p.kind === 'arrow_heavy');
    expect(heavy).toBeTruthy();
    let heavyGround = false;
    for (let i = 0; i < 60 && !heavyGround; i++) {
      step1(engine);
      heavyGround = engine.events.some(
        (e: any) => e.type === 'yu_arrow_ground' && e.ownerId === engine.p1.id
      );
    }
    expect(heavyGround).toBeTruthy();

    // Comportement : l'Impact Brise-Élan retombe lourdement au sol
    const engine2 = newFight();
    equip(engine2, 0);
    step1(engine2, { special: true, right: true });
    run(engine2, MOVES.yu_bear_side.startup + 1);
    expect(yuArrows(engine2).some((p: any) => p.kind === 'arrow_heavy_short')).toBeTruthy();
    let sideGround = false;
    for (let i = 0; i < 60 && !sideGround; i++) {
      step1(engine2);
      sideGround = engine2.events.some(
        (e: any) => e.type === 'yu_arrow_ground' && e.ownerId === engine2.p1.id
      );
    }
    expect(sideGround).toBeTruthy();
  });
});

// ===========================================================================
// MASQUE LOUP (noir/gris) — fin, très rapide, anti-garde
// ===========================================================================

describe('Yu — Masque Loup', () => {
  it('Yu Loup Neutre: double tir rapide de flèches fines', () => {
    const engine = newFight();
    equip(engine, 1);
    step1(engine, { special: true });
    expect(moveId(engine)).toBe('yu_wolf_neutral');

    run(engine, MOVES.yu_wolf_neutral.startup + 2);
    const thin = yuArrows(engine).filter((p: any) => p.kind === 'arrow_thin');
    expect(thin).toHaveLength(2);
    expect(thin.every((p: any) => p.width <= 30 && p.height <= 6)).toBeTruthy();
    expect(thin.every((p: any) => Math.abs(p.vx) >= 20)).toBeTruthy();
    expect(thin.every((p: any) => !p.unblockable)).toBeTruthy();
    // Les 2 flèches sont nettement décalées sur X (52 px puis 16 px devant Yù)
    const cfg = MOVES.yu_wolf_neutral.spawnsProjectile;
    expect(cfg.shots).toEqual([
      { offsetX: 52, offsetY: -94, speed: 22 },
      { offsetX: 16, offsetY: -82, speed: 22 },
    ]);
    const xs = thin.map((p: any) => p.originX).sort((a: number, b: number) => a - b);
    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(30);
  });

  it('Yu Loup Neutre: les 2 flèches touchent toutes les deux (double hit fiable à 100 %)', () => {
    // Cible immobile à moyenne distance : la 1re flèche touche, la 2e (36 px
    // derrière) rattrape la cible pendant le hitstun — aucun hitstop, aucune
    // invulnérabilité parasite ne fait rater les dégâts de la 2e flèche.
    const engine = newFight();
    equip(engine, 1);
    engine.p2.x = 560;
    step1(engine, { special: true });
    run(engine, 60);

    const hits = eventsOf(engine, 'hit').filter(
      (e: any) => e.attackerId === engine.p1.id && e.moveId === 'yu_wolf_neutral'
    );
    expect(hits).toHaveLength(2);
    // 18 puis 18*0.9 (combo scale 2e hit) = 34 dégâts réels
    expect(engine.p2.maxHealth - engine.p2.health).toBe(34);

    // Même garantie à bout portant : les 2 flèches partent déjà dans la hurtbox
    const engine2 = newFight();
    equip(engine2, 1);
    engine2.p2.x = 380;
    step1(engine2, { special: true });
    run(engine2, 40);
    const hits2 = eventsOf(engine2, 'hit').filter(
      (e: any) => e.attackerId === engine2.p1.id && e.moveId === 'yu_wolf_neutral'
    );
    expect(hits2).toHaveLength(2);
  });

  it('Yu Loup Côté: bond vif + tir en mouvement', () => {
    const engine = newFight();
    equip(engine, 1);
    const x0 = engine.p1.x;
    step1(engine, { special: true, right: true });
    expect(moveId(engine)).toBe('yu_wolf_side');
    run(engine, (MOVES.yu_wolf_side.takeoffFrame || 1) + 1);
    // Bond vif (backTakeoff : le saut part vers l'arrière, tir vers l'avant)
    expect(Math.abs(engine.p1.vx)).toBeGreaterThanOrEqual(10);
    expect(engine.p1.grounded).toBe(false);

    run(engine, 20);
    expect(engine.p1.x).not.toBe(x0); // Yù a bougé pendant le bond
    expect(sawArrow(engine, 'arrow_thin')).toBeTruthy();
  });

  it('Yu Loup Côté: direction arrière maintenue → bond arrière, flèche vers l’adversaire', () => {
    const engine = newFight();
    equip(engine, 1);
    step1(engine, { special: true, left: true }); // facing = 1, arrière = gauche
    expect(moveId(engine)).toBe('yu_wolf_side');
    run(engine, (MOVES.yu_wolf_side.takeoffFrame || 1) + 1, { left: true }); // arrière maintenu au takeoff
    expect(engine.p1.vx).toBeLessThan(0);
    expect(engine.p1.grounded).toBe(false);
    run(engine, MOVES.yu_wolf_side.startup + 2, { left: true });
    const arrow = yuArrows(engine).find((p: any) => p.kind === 'arrow_thin');
    expect(arrow).toBeTruthy();
    expect(arrow.vx).toBeGreaterThan(0);
  });

  it('Yu Loup: plus de ralentissement yuSlowFrames (hors spec, le Loup reste vif)', () => {
    const engine = newFight();
    equip(engine, 1);
    engine.p2.x = 330; // à portée du perce-bouclier
    step1(engine, { special: true, down: true });
    run(engine, MOVES.yu_wolf_down.startup + 40);
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth);
    expect(engine.p2.yuSlowFrames).toBe(undefined);
    expect(eventsOf(engine, 'yu_slow')).toHaveLength(0);

    // La mécanique est retirée du moteur : plus aucune trace de yuSlowFrames
    // (assertion textuelle, pattern des tests du projet sur les sources)
    const engineSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'engine.ts'), 'utf8');
    expect(/\byuSlowFrames\b/.test(engineSrc)).toBeFalsy();
    expect(/YU_WOLF_SLOW_FRAMES/.test(engineSrc)).toBeFalsy();
  });

  it('Yu Loup Bas: flèche perce-bouclier (anti-garde)', () => {
    const engine = newFight();
    equip(engine, 1);
    step1(engine, { special: true, down: true });
    expect(moveId(engine)).toBe('yu_wolf_down');
    run(engine, MOVES.yu_wolf_down.startup + 2);
    const pierce = yuArrows(engine).find((p: any) => p.kind === 'arrow_pierce');
    expect(pierce).toBeTruthy();
    expect(pierce.unblockable).toBe(true);
  });

  it('Yu Loup Haut: anti-air quasi instantané', () => {
    const engine = newFight();
    equip(engine, 1);
    const move = MOVES.yu_wolf_up;
    expect(move.startup).toBeLessThanOrEqual(4);
    step1(engine, { special: true, up: true });
    expect(moveId(engine)).toBe('yu_wolf_up');
    run(engine, move.startup + 2);
    const shot = yuArrows(engine).find((p: any) => p.kind === 'arrow_thin_antiair');
    expect(shot).toBeTruthy();
    expect(shot.vy).toBeLessThan(0);
  });
});

// ===========================================================================
// MASQUE AIGLE (blanc) — tête chercheuse, contrôle des sauts
// ===========================================================================

describe('Yu — Masque Aigle', () => {
  it('Yu Aigle Neutre: flèche guidée qui courbe vers l’adversaire', () => {
    const engine = newFight();
    equip(engine, 2);
    step1(engine, { special: true });
    expect(moveId(engine)).toBe('yu_eagle_neutral');
    run(engine, MOVES.yu_eagle_neutral.startup + 2);
    const guided = yuArrows(engine).find((p: any) => p.kind === 'arrow_guided');
    expect(guided).toBeTruthy();
    expect(guided.homing).toBeTruthy();
    expect(guided.homing.y).toBeGreaterThan(0);
  });

  it('Yu Aigle Côté: volée chercheuse (plusieurs flèches attirées)', () => {
    const engine = newFight();
    equip(engine, 2);
    step1(engine, { special: true, right: true });
    expect(moveId(engine)).toBe('yu_eagle_side');
    run(engine, MOVES.yu_eagle_side.startup + 2);
    const volley = yuArrows(engine).filter((p: any) => p.kind === 'arrow_guided');
    expect(volley.length).toBeGreaterThanOrEqual(3);
    expect(volley.every((p: any) => p.homing)).toBeTruthy();
  });

  it("Yu Aigle Bas: ŒIL DE L'AIGLE — marque piégée sous l'adversaire, puis 3 flèches guidées du ciel", () => {
    const move = MOVES.yu_eagle_down;
    expect(move.id).toBe('yu_eagle_down');
    expect(move.name).toBe("ŒIL DE L'AIGLE");
    expect(move.spawnsProjectile).toBeFalsy();
    expect(move.placesEagleMark).toEqual({ delay: 48, shots: 3 });
    expect(C.YU_EAGLE_MARK_DELAY_FRAMES).toBe(48);

    // La marque se pose sous l'adversaire, clampée dans la bande 100..420 px devant Yù
    const engine = newFight();
    equip(engine, 2);
    engine.p2.x = 760;
    step1(engine, { special: true, down: true });
    expect(moveId(engine)).toBe('yu_eagle_down');
    run(engine, MOVES.yu_eagle_down.startup + 1);

    const mark = engine.p1.extra.yuEagleMark;
    expect(mark).toBeTruthy();
    expect(mark.y).toBe(C.GROUND_Y);
    expect(mark.x).toBe(720);
    expect(mark.framesLeft).toBeGreaterThanOrEqual(C.YU_EAGLE_MARK_DELAY_FRAMES - 5);
    expect(mark.framesLeft).toBeLessThanOrEqual(C.YU_EAGLE_MARK_DELAY_FRAMES - 1);
    expect(mark.shots).toBe(3);
    expect(eventsOf(engine, 'yu_eagle_mark_spawn')).toHaveLength(1);
    expect(engine.projectiles.filter((p: any) => p.ownerId === engine.p1.id)).toHaveLength(0);

    // Cible trop proche : la marque ne descend jamais sous 100 px devant Yù
    const engine2 = newFight();
    equip(engine2, 2);
    engine2.p2.x = 380;
    step1(engine2, { special: true, down: true });
    run(engine2, MOVES.yu_eagle_down.startup + 1);
    expect(engine2.p1.extra.yuEagleMark.x).toBe(400);
    // Cible à mi-bande : la marque tombe pile sous elle
    const engine3 = newFight();
    equip(engine3, 2);
    engine3.p2.x = 620;
    step1(engine3, { special: true, down: true });
    run(engine3, MOVES.yu_eagle_down.startup + 1);
    expect(engine3.p1.extra.yuEagleMark.x).toBe(620);

    // 48 frames plus tard : la frappe céleste tombe sur la marque
    let strikeSteps = 0;
    let strikes = 0;
    while (strikeSteps < 80 && strikes === 0) {
      step1(engine);
      strikeSteps++;
      strikes += engine.events.filter((e: any) => e.type === 'yu_eagle_mark_strike').length;
    }
    expect(strikes).toBe(1);
    expect(engine.p1.extra.yuEagleMark).toBe(null);

    const sky = engine.projectiles.filter((p: any) => p.eagleMarkShot);
    expect(sky).toHaveLength(3);
    expect(sky.every((p: any) => p.kind === 'arrow_guided' && p.yuMask === 'eagle')).toBeTruthy();
    expect(sky.map((p: any) => Math.round(p.originX)).sort((a: number, b: number) => a - b)).toEqual([665, 720, 775]);
    expect(sky.every((p: any) => p.originY === -60)).toBeTruthy();
    expect(sky.every((p: any) => p.vy > 0)).toBeTruthy();
    expect(
      sky.every((p: any) => p.homing && p.homing.x === 0.22 && p.homing.y === 0.14 && p.homing.frames >= 108)
    ).toBeTruthy();
    expect(sky.every((p: any) => p.vanishOnGround)).toBeTruthy();
    expect(sky.every((p: any) => p.move === MOVES.yu_eagle_down)).toBeTruthy();
    expect(sky[0].move.damage).toBe(46);

    // Et elles touchent la cible immobile
    run(engine, 90);
    expect(eventsOf(engine, 'hit').some((e: any) => e.moveId === 'yu_eagle_down')).toBeTruthy();
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth);
  });

  it('Yu Aigle Haut: tir sauté en piqué avec 2 flèches guidées vers le bas', () => {
    const engine = newFight();
    equip(engine, 2);
    step1(engine, { special: true, up: true });
    expect(moveId(engine)).toBe('yu_eagle_up');
    expect(MOVES.yu_eagle_up.selfVelY).toBeLessThan(0);
    run(engine, MOVES.yu_eagle_up.startup + 2);
    expect(engine.p1.y).toBeLessThan(C.GROUND_Y);
    const dive = yuArrows(engine).filter((p: any) => p.kind === 'arrow_guided' && p.vy > 0);
    expect(dive).toHaveLength(2);
  });

  it('Yu Aigle Haut: vraie fuite aérienne haute et lointaine en reculant', () => {
    const move = MOVES.yu_eagle_up;
    // Frame data de la fuite : gros recul + grande hauteur
    expect(move.selfVelX).toBe(-11.5);
    expect(move.selfVelY).toBe(-19.5);

    const engine = newFight();
    equip(engine, 2);
    const x0 = engine.p1.x;
    const y0 = engine.p1.y;
    step1(engine, { special: true, up: true });
    expect(moveId(engine)).toBe('yu_eagle_up');
    run(engine, move.startup + 2);
    expect(engine.p1.y).toBeLessThan(y0 - 40);
    expect(engine.p1.x).toBeLessThan(x0 - 15);

    // Fuite LOINTAINE : à l'atterrissage, Yù a reculé de plusieurs dizaines de px
    let landed = false;
    for (let i = 0; i < 90 && !landed; i++) {
      step1(engine);
      landed = engine.p1.grounded && engine.p1.state !== STATE.ATTACK;
    }
    expect(landed).toBeTruthy();
    const retreat = x0 - engine.p1.x;
    expect(retreat).toBeGreaterThanOrEqual(60);

    // Et les 2 flèches guidées partent bien vers le bas pendant la fuite
    const engine2 = newFight();
    equip(engine2, 2);
    step1(engine2, { special: true, up: true });
    run(engine2, MOVES.yu_eagle_up.startup + 2);
    const dive = yuArrows(engine2).filter((p: any) => p.kind === 'arrow_guided' && p.vy > 0);
    expect(dive).toHaveLength(2);
  });
});

// ===========================================================================
// MASQUE RENARD (orange) — vitesse, illusions, mix-up, stun
// ===========================================================================

describe('Yu — Masque Renard', () => {
  it('Yu Renard Neutre: éventail en arc de cercle de 17 flèches, 1 seule vraie', () => {
    // Frame data de l'éventail
    const cfg = MOVES.yu_fox_neutral.spawnsProjectile;
    expect(cfg.mirageFan).toEqual({ count: 17, fromDeg: -52, toDeg: 52 });
    expect(cfg.mirageRealRange).toEqual([5, 11]);
    expect(cfg.speed).toBe(17);
    expect(cfg.offsetX).toBe(44);
    expect(cfg.offsetY).toBe(-92);
    expect(cfg.lifetime).toBe(95);
    expect(cfg.vanishOnGround).toBe(true);

    const engine = newFight();
    equip(engine, 3);
    step1(engine, { special: true });
    expect(moveId(engine)).toBe('yu_fox_neutral');
    run(engine, MOVES.yu_fox_neutral.startup + 1);

    const mirage = yuArrows(engine).filter((p: any) => p.kind === 'arrow_mirage');
    expect(mirage).toHaveLength(17);
    const real = mirage.filter((p: any) => !p.isIllusion);
    const illusions = mirage.filter((p: any) => p.isIllusion);
    expect(real).toHaveLength(1);
    expect(illusions).toHaveLength(16);

    // Arc de cercle : angles régulièrement répartis de -52° à +52° devant Yù
    const angles = mirage
      .map((p: any) => Math.atan2(p.vy, Math.abs(p.vx)) * (180 / Math.PI))
      .sort((a: number, b: number) => a - b);
    expect(Math.abs(angles[0] + 52)).toBeLessThan(0.6);
    expect(Math.abs(angles[16] - 52)).toBeLessThan(0.6);
    const steps = angles.map((a: number, i: number) => (i < 16 ? angles[i + 1] - a : 0)).filter((d: number) => d > 0);
    expect(steps.every((d: number) => Math.abs(d - 6.5) < 0.3)).toBeTruthy();

    // Même vitesse (17 px/frame) et même taille pour toutes : illusions indiscernables
    expect(mirage.every((p: any) => Math.abs(Math.hypot(p.vx, p.vy) - 17) < 0.35)).toBeTruthy();
    expect(mirage.every((p: any) => p.width === cfg.width && p.height === cfg.height)).toBeTruthy();
    expect(mirage.every((p: any) => p.vanishOnGround)).toBeTruthy();
  });

  it("Yu Renard Neutre: la vraie flèche de l'éventail est déterministe dans [5..11]", () => {
    const seen = new Set<number>();
    for (let k = 0; k < 8; k++) {
      const engine = newFight();
      equip(engine, 3);
      run(engine, k); // décale la frame de tir (aucun Math.random, rollback-safe)
      step1(engine, { special: true });
      run(engine, MOVES.yu_fox_neutral.startup + 1);
      const real = yuArrows(engine).filter((p: any) => p.kind === 'arrow_mirage' && !p.isIllusion);
      expect(real).toHaveLength(1);
      // angle → index de l'éventail : angle_i = -52 + 104*i/16
      const ang = (Math.atan2(real[0].vy, Math.abs(real[0].vx)) * 180) / Math.PI;
      const idx = ((ang + 52) * 16) / 104;
      expect(idx).toBeGreaterThanOrEqual(5 - 0.01);
      expect(idx).toBeLessThanOrEqual(11 + 0.01);
      seen.add(Math.round(idx));
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it("Yu Renard Neutre: seule la vraie flèche de l'éventail inflige les dégâts", () => {
    const engine = newFight();
    equip(engine, 3);
    engine.p2.x = 460; // dans la trajectoire centrale de l'éventail
    step1(engine, { special: true });
    run(engine, 50);

    const hits = eventsOf(engine, 'hit').filter(
      (e: any) => e.attackerId === engine.p1.id && e.moveId === 'yu_fox_neutral'
    );
    expect(hits).toHaveLength(1);
    expect(engine.p2.maxHealth - engine.p2.health).toBe(MOVES.yu_fox_neutral.damage);
  });

  it('Yu Renard Côté: feinte dans le dos (traversée + clone)', () => {
    const engine = newFight();
    equip(engine, 3);
    engine.events.length = 0;
    step1(engine, { special: true, right: true });
    expect(moveId(engine)).toBe('yu_fox_side');
    expect(engine.p1.extra.yuPassThrough).toBeGreaterThan(0);
    run(engine, MOVES.yu_fox_side.startup + 1);
    expect(engine.p1.extra.yuClone).toBeTruthy();
    expect(eventsOf(engine, 'yu_clone_spawn').length).toBeGreaterThan(0);

    // Le clone finit par tirer puis disparaît
    run(engine, 40);
    expect(sawArrow(engine, 'arrow_mirage')).toBeTruthy();
    run(engine, 20);
    expect(engine.p1.extra.yuClone).toBe(null);
  });

  it('Yu Renard Bas: clone leurre immobile ~3 s qui riposte s’il est frappé (38 dégâts)', () => {
    const engine = newFight();
    equip(engine, 3);
    step1(engine, { special: true, down: true });
    expect(moveId(engine)).toBe('yu_fox_down');
    run(engine, MOVES.yu_fox_down.startup + 2);

    expect(engine.p1.extra.yuDecoy).toBeTruthy();
    expect(engine.p1.extra.yuDecoy.facing).toBe(1);
    expect(engine.p1.extra.yuDecoy.framesLeft).toBeGreaterThanOrEqual(C.YU_FOX_DECOY_FRAMES - 5);
    expect(engine.projectiles.filter((p: any) => p.ownerId === engine.p1.id)).toHaveLength(0);

    // L'adversaire vient frapper le leurre : il disparaît en ripostant à bout portant
    engine.p1.extra.yuDecoy.x = engine.p2.x - 40;
    engine.p2.facing = -1;
    for (let i = 0; i < 40 && engine.p1.extra.yuDecoy; i++) {
      engine.step(emptyInput(), { attackA: true });
      engine.__log.push(...engine.events);
    }
    expect(engine.p1.extra.yuDecoy).toBe(null);
    expect(eventsOf(engine, 'yu_decoy_burst').length).toBeGreaterThan(0);
    // Riposte = flèche orange rapide à bout portant, 38 dégâts normaux via le
    // move dédié YU_FOX_DECOY_SHOT_MOVE (hors MOVES : le set reste à 33 coups)
    const riposte = yuArrows(engine).find((p: any) => p.decoyShot);
    expect(riposte || eventsOf(engine, 'arrow_shot').some((e: any) => e.fromDecoy)).toBeTruthy();
    if (riposte) {
      expect(riposte.move.id).toBe('yu_fox_decoy_shot');
      expect(riposte.move.damage).toBe(38);
      expect(riposte.width).toBe(48);
    }
    expect(engine.p2.maxHealth - engine.p2.health).toBe(38);
  });

  it('Yu Renard Bas: le leurre riposte quand la hurtbox adverse le touche ou le traverse', () => {
    const engine = newFight();
    equip(engine, 3);
    engine.p2.x = 500;
    step1(engine, { special: true, down: true });
    run(engine, MOVES.yu_fox_down.startup + 2);
    const decoyX = engine.p1.extra.yuDecoy.x; // ~74 px devant Yù
    expect(decoyX).toBeGreaterThan(engine.p1.x);

    // L'adversaire marche (aucune attaque) : sa hurtbox traverse le clone → riposte
    for (let i = 0; i < 60 && engine.p1.extra.yuDecoy; i++) {
      engine.step(emptyInput(), { left: true });
      engine.__log.push(...engine.events);
    }
    expect(engine.p1.extra.yuDecoy).toBe(null);
    expect(eventsOf(engine, 'yu_decoy_burst').length).toBeGreaterThan(0);
    expect(eventsOf(engine, 'arrow_shot').some((e: any) => e.fromDecoy)).toBeTruthy();
    run(engine, 20); // la flèche rejoint la cible
    expect(engine.p2.maxHealth - engine.p2.health).toBe(38);
  });

  it('Yu Renard Bas: à l’expiration, le leurre tire une dernière fois si l’adversaire est à portée', () => {
    // Adversaire à ≤ 420 px du leurre à l'expiration → riposte finale
    const engine = newFight();
    equip(engine, 3);
    engine.p2.x = 700; // leurre à ~374 : 326 px d'écart, à portée
    step1(engine, { special: true, down: true });
    run(engine, MOVES.yu_fox_down.startup + 2);
    expect(engine.p1.extra.yuDecoy).toBeTruthy();

    run(engine, C.YU_FOX_DECOY_FRAMES + 2); // personne ne frappe, personne ne touche
    expect(engine.p1.extra.yuDecoy).toBe(null);
    expect(eventsOf(engine, 'yu_decoy_burst').length).toBeGreaterThan(0);
    // La flèche de riposte finale : move dédié, 38 dégâts, largeur 48, centrée sur le leurre
    const lastShot = yuArrows(engine).find((p: any) => p.decoyShot);
    expect(lastShot).toBeTruthy();
    expect(lastShot.move.id).toBe('yu_fox_decoy_shot');
    expect(lastShot.move.damage).toBe(38);
    expect(lastShot.width).toBe(48);
    expect(Math.abs(lastShot.originX - 374)).toBeLessThanOrEqual(1);
    expect(lastShot.vx).toBeGreaterThan(0);
    run(engine, 40); // la flèche parcourt les ~326 px jusqu'à la cible
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth);

    // Adversaire trop loin (> 420 px) : le leurre se dissipe sans riposte
    const engine2 = newFight();
    equip(engine2, 3);
    engine2.p2.x = 1000; // leurre à ~374 : 626 px d'écart, hors de portée
    step1(engine2, { special: true, down: true });
    run(engine2, MOVES.yu_fox_down.startup + 2);
    run(engine2, C.YU_FOX_DECOY_FRAMES + 10);
    expect(engine2.p1.extra.yuDecoy).toBe(null);
    expect(eventsOf(engine2, 'yu_decoy_burst')).toHaveLength(0);
    expect(eventsOf(engine2, 'yu_decoy_end').length).toBeGreaterThan(0);
    expect(engine2.p2.health).toBe(engine2.p2.maxHealth);
  });

  it('Yu Renard Haut: double fantomatique 5 s qui tire en rafale + stun 1,5 s', () => {
    const engine = newFight();
    equip(engine, 3);
    engine.events.length = 0;
    step1(engine, { special: true, up: true });
    expect(moveId(engine)).toBe('yu_fox_up');
    run(engine, MOVES.yu_fox_up.startup + 1);

    expect(engine.p1.extra.yuGhostTimer).toBeGreaterThan(0);
    expect(engine.p1.extra.yuGhostTimer).toBeGreaterThanOrEqual(C.YU_FOX_GHOST_FRAMES - 6);
    expect(eventsOf(engine, 'yu_ghost_spawn').length).toBeGreaterThan(0);

    // Rafale : plusieurs flèches fantômes dans la durée de vie
    const before = yuArrows(engine).length;
    run(engine, 60);
    expect(yuArrows(engine).length).toBeGreaterThan(before);
    expect(MOVES.yu_fox_up.hitstun).toBe(C.YU_FOX_STUN_FRAMES);
  });

  it('Yu Renard Haut: flèches du double = move dédié ~16 dégâts, stun 1,5 s UNE seule fois', () => {
    expect(MOVES.yu_fox_up.hitbox).toBe(null);

    // Les flèches fantômes portent le move dédié yu_fox_ghost_shot (registre
    // interne du moteur : hors MOVES, donc sans clip 3D ni entrée joueur)
    const engine = newFight();
    equip(engine, 3);
    engine.p2.x = 420; // à portée du double
    step1(engine, { special: true, up: true });
    run(engine, MOVES.yu_fox_up.startup + 1);
    let ghost: any = null;
    for (let i = 0; i < 60 && !ghost; i++) {
      step1(engine);
      ghost = yuArrows(engine).find((p: any) => p.ghostShot);
    }
    expect(ghost).toBeTruthy();
    expect(ghost.move.id).toBe('yu_fox_ghost_shot');
    expect(ghost.move.damage).toBeGreaterThanOrEqual(14);
    expect(ghost.move.damage).toBeLessThanOrEqual(18);
    expect(ghost.move.hitstun).toBeLessThanOrEqual(20);

    // Le stun de 1,5 s ne s'applique qu'à la PREMIÈRE touche : jamais de stunlock infini
    let stunEvents = 0;
    let longestRun = 0;
    let currentRun = 0;
    for (let i = 0; i < 340; i++) {
      step1(engine);
      stunEvents += engine.events.filter((e: any) => e.type === 'yu_ghost_stun').length;
      if (engine.p2.state === STATE.HITSTUN) {
        currentRun++;
        if (currentRun > longestRun) longestRun = currentRun;
      } else {
        currentRun = 0;
      }
    }
    expect(stunEvents).toBeLessThanOrEqual(1); // au plus 1 stun : jamais de stunlock infini
    expect(longestRun).toBeLessThanOrEqual(92);
  });

  it('Yu Renard Haut: le double fantomatique reste IMMOBILE à son point de spawn', () => {
    const engine = newFight();
    equip(engine, 3);
    step1(engine, { special: true, up: true });
    run(engine, MOVES.yu_fox_up.startup + 1);

    const ghost = engine.p1.extra.yuGhost;
    expect(ghost).toBeTruthy();
    const spawnX = ghost.x;
    const spawnY = ghost.y;
    expect(spawnX).toBe(246);
    expect(spawnY).toBe(C.GROUND_Y);
    expect(ghost.facing).toBe(1);
    expect(ghost.framesLeft).toBeGreaterThanOrEqual(C.YU_FOX_GHOST_FRAMES - 4);
    expect(ghost.framesLeft).toBeLessThanOrEqual(C.YU_FOX_GHOST_FRAMES - 1);
    expect(engine.p1.extra.yuGhostTimer).toBe(ghost.framesLeft);

    // Yù recule loin : le double NE SUIT PLUS Yù
    const yu0 = engine.p1.x;
    for (let i = 0; i < 60; i++) {
      engine.step({ left: true }, emptyInput());
      engine.__log.push(...engine.events);
    }
    expect(engine.p1.x).toBeLessThan(yu0 - 40);
    expect(engine.p1.extra.yuGhost).toBeTruthy();
    expect(engine.p1.extra.yuGhost.x).toBe(spawnX);
    expect(engine.p1.extra.yuGhost.y).toBe(spawnY);
    expect(engine.p1.extra.yuGhostTimer).toBe(engine.p1.extra.yuGhost.framesLeft);

    // La salve part de la position FIXE du double, pas de la position courante de Yù
    const shots = engine.projectiles.filter((p: any) => p.ghostShot);
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every((p: any) => p.originX === spawnX && p.originY === spawnY - 96)).toBeTruthy();

    // Le point de spawn est clampé dans l'arène
    const engine2 = newFight();
    equip(engine2, 3);
    engine2.p1.x = C.STAGE_LEFT + 10;
    step1(engine2, { special: true, up: true });
    run(engine2, MOVES.yu_fox_up.startup + 1);
    expect(engine2.p1.extra.yuGhost).toBeTruthy();
    expect(engine2.p1.extra.yuGhost.x).toBe(C.STAGE_LEFT + 40);
  });
});

// ===========================================================================
// SUPER — Pluie des 4 Masques
// ===========================================================================

describe('Yu — Super : Pluie des 4 Masques', () => {
  it('Yu Super: flash + invincibilité, 4 vagues successives, Yu garde le contrôle', () => {
    const engine = newFight();
    engine.p1.meter = C.MAX_METER;
    step1(engine, { super: true });

    expect(moveId(engine)).toBe('yu_super_four_masks');
    expect(engine.p1.meter).toBeLessThan(C.MAX_METER);
    expect(engine.superFlashFrames).toBeGreaterThan(0);

    // Invincibilité au démarrage, pendant que Yu tire sa flèche vers le ciel
    let invulnDuringStartup = false;
    for (let i = 0; i < 40; i++) {
      step1(engine, emptyInput());
      if (engine.p1.invulnFrames > 0) invulnDuringStartup = true;
    }
    expect(invulnDuringStartup).toBeTruthy();
    expect(engine.p1.extra.yuSuperTimer).toBeGreaterThan(0);
    expect(engine.p1.extra.yuSuperTimer).toBeLessThanOrEqual(C.YU_SUPER_DURATION_FRAMES);

    // Les 4 vagues tombent dans l'ordre Renard → Loup → Aigle → Ours.
    // Les vagues touchent désormais l'adversaire immobile : le hitstop des
    // impacts fige l'horloge, on avance donc jusqu'au bout de la pluie.
    for (let i = 0; i < 900 && engine.p1.extra.yuSuperTimer > 0; i++) step1(engine);
    const waves: string[] = [];
    for (const ev of eventsOf(engine, 'yu_super_wave')) {
      if (!waves.includes(ev.mask)) waves.push(ev.mask);
    }
    expect(waves).toEqual(['fox', 'wolf', 'eagle', 'bear']);
    expect(engine.p1.extra.yuSuperTimer).toBe(0);
    expect(yuArrows(engine).length > 0 || sawArrow(engine, 'arrow_super_wave')).toBeTruthy();

    // Yu conserve ses mouvements et attaques normales pendant le super
    const engine2 = newFight();
    engine2.p1.meter = C.MAX_METER;
    step1(engine2, { super: true });
    run(engine2, 60);
    expect(engine2.p1.extra.yuSuperTimer).toBeGreaterThan(0);
    step1(engine2, { attackA: true });
    expect(moveId(engine2)).toBe('yu_neutral_1');
  });

  it('Yu Super: vagues densifiées — 2 flèches par tick pour Renard/Loup/Ours, Aigle raisonnable', () => {
    // Frame data des vagues : Renard/Loup/Ours denses, Aigle guidé donc raisonnable
    expect(
      C.YU_SUPER_WAVES.map((w: any) => ({ mask: w.mask, every: w.every, shots: w.shots }))
    ).toEqual([
      { mask: 'fox', every: 4, shots: 2 },
      { mask: 'wolf', every: 3, shots: 2 },
      { mask: 'eagle', every: 8, shots: 1 },
      { mask: 'bear', every: 5, shots: 2 },
    ]);
    expect(C.YU_SUPER_WAVES[0].illusion).toBe(true);

    // Densité réelle en vol : on épluche la pluie flèche par flèche (ids uniques)
    const engine = newFight();
    engine.p1.meter = C.MAX_METER;
    engine.p2.x = 760;
    step1(engine, { super: true });
    const seen = { real: new Set<string>(), ill: new Set<string>() };
    let sawWave = false;
    for (let i = 0; i < 900; i++) {
      step1(engine);
      for (const p of engine.projectiles) {
        if (p.kind !== 'arrow_super_wave') continue;
        sawWave = true;
        (p.isIllusion ? seen.ill : seen.real).add(p.id);
      }
      if (
        sawWave &&
        engine.p1.extra.yuSuperTimer === 0 &&
        engine.projectiles.every((p: any) => p.kind !== 'arrow_super_wave')
      ) {
        break;
      }
    }
    const ofMask = (set: Set<string>, mask: string) => [...set].filter((id) => id.includes(`_wave_${mask}`)).length;
    // Renard : 13 ticks × 2 réelles + 1 illusion par tick
    expect(ofMask(seen.real, 'fox')).toBe(26);
    expect(ofMask(seen.ill, 'fox')).toBe(13);
    // Loup : 16 ticks × 2 perce-garde
    expect(ofMask(seen.real, 'wolf')).toBe(32);
    // Aigle : 6 ticks × 1 guidée (raisonnable : elles suivent déjà la cible)
    expect(ofMask(seen.real, 'eagle')).toBe(6);
    // Ours : 8 ticks × 2 lourdes
    expect(ofMask(seen.real, 'bear')).toBe(16);
  });

  it('Yu Super: un adversaire immobile qui ne bloque pas est franchement touché', () => {
    const engine = newFight();
    engine.p1.meter = C.MAX_METER;
    engine.p2.x = 760; // cible immobile, aucune entrée : elle ne bouge pas, ne bloque pas
    const hp0 = engine.p2.health;
    step1(engine, { super: true });
    let sawWave = false;
    for (let i = 0; i < 900; i++) {
      step1(engine, emptyInput());
      if (engine.projectiles.some((p: any) => p.kind === 'arrow_super_wave')) sawWave = true;
      if (sawWave && engine.p1.extra.yuSuperTimer === 0 && engine.projectiles.length === 0) break;
    }
    const dmg = hp0 - engine.p2.health;
    expect(dmg).toBeGreaterThanOrEqual(200);
    const hits = eventsOf(engine, 'hit').filter((e: any) => e.attackerId === engine.p1.id);
    expect(hits.length).toBeGreaterThanOrEqual(8);
    // Les flèches Loup du Super restent perce-garde et touchent
    expect(hits.some((e: any) => e.moveId === 'yu_super_wave_wolf')).toBeTruthy();
  });

  it('Yu Super: les vagues visent une bande déterministe autour de la cible (sans Math.random)', () => {
    // Source du moteur : aucun Math.random dans le code de la simulation
    // (les commentaires sont ignorés, le bannisse porte sur le code exécutable)
    const engineSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'engine.ts'), 'utf8');
    const codeOnly = engineSrc
      .replace(/\/\*[\s\S]*?\*\//g, '') // commentaires de bloc
      .replace(/\/\/[^\n]*/g, ''); // commentaires de ligne
    expect(/Math\.random/.test(codeOnly)).toBeFalsy();

    // La 1re flèche visée de chaque vague tombe pile sur la cible (offset 0 du
    // motif déterministe) : on compare chaque flèche à la position de la cible
    // au moment où on l'observe — à son spawn, l'offset 0 vise exactement la cible.
    const engine = newFight();
    engine.p1.meter = C.MAX_METER;
    engine.p2.x = 760;
    step1(engine, { super: true });
    const aimed: string[] = [];
    let sawWave = false;
    for (let i = 0; i < 900; i++) {
      step1(engine, emptyInput());
      for (const p of engine.projectiles) {
        if (
          p.kind === 'arrow_super_wave' &&
          !p.isIllusion &&
          Math.abs(p.originX - engine.p2.x) <= 1
        ) {
          aimed.push(p.yuMask);
        }
        if (p.kind === 'arrow_super_wave') sawWave = true;
      }
      if (sawWave && engine.p1.extra.yuSuperTimer === 0) break;
    }
    expect(aimed.includes('fox') && aimed.includes('wolf') && aimed.includes('bear')).toBeTruthy();
  });

  it('Yu Super: les Spéciaux restent disponibles pendant la Pluie des 4 Masques (4,5 s)', () => {
    const engine = newFight();
    equip(engine, 2); // Aigle
    engine.p1.meter = C.MAX_METER;
    step1(engine, { super: true });
    run(engine, 60); // la pluie tourne : des arrow_super_wave sont en vol
    expect(engine.p1.extra.yuSuperTimer).toBeGreaterThan(0);
    expect(engine.projectiles.length).toBeGreaterThan(0);

    step1(engine, { special: true }); // flèche guidée pendant le Super
    expect(moveId(engine)).toBe('yu_eagle_neutral');

    // Et le gatling neutre 1 -> 2 -> 3 s'enchaîne librement, flèches cumulées
    const engine2 = newFight();
    const chain: string[] = [];
    for (let i = 0; i < 90; i++) {
      step1(engine2, i % 2 === 0 ? { attackA: true } : {});
      const id = moveId(engine2);
      if (id && chain[chain.length - 1] !== id) chain.push(id);
    }
    expect(chain.slice(0, 3)).toEqual(['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3']);
  });
});

// ===========================================================================
// Rollback / réseau
// ===========================================================================

describe('Yu — Rollback / réseau', () => {
  it('Yu: saveState/loadState préserve masques, recharge, entités et super', () => {
    const engine = newFight();
    equip(engine, 2);
    engine.p1.extra.yuMaskTimer = 210;
    engine.p1.extra.yuMaskBroken[1] = true;
    engine.p1.extra.yuHeavyCharge = 123;
    engine.p1.extra.yuSuperTimer = 88;
    engine.p1.extra.yuGhostTimer = 44;
    engine.p1.extra.yuGhostShot = 7;
    engine.p1.extra.yuGhostStunUsed = true;
    // Double fantomatique IMMOBILE : l'entité (position fixe incluse) est snapshottée
    engine.p1.extra.yuGhost = { x: 246, y: C.GROUND_Y, facing: 1, framesLeft: 44, shotIn: 7 };
    // Marque de l'Œil de l'Aigle : snapshottée pour le rollback
    engine.p1.extra.yuEagleMark = { x: 555, y: C.GROUND_Y, framesLeft: 47, shots: 3 };
    engine.p1.extra.yuDecoy = { x: 420, y: C.GROUND_Y, framesLeft: 100, facing: -1 };
    engine.p1.extra.yuClone = { x: 380, y: C.GROUND_Y, framesLeft: 12, shotIn: 4 };
    engine.p1.extra.yuPassThrough = 9;
    engine.p1.extra.yuWheelHover = 3;

    const snap = engine.saveState();

    engine.p1.extra.yuMask = -1;
    engine.p1.extra.yuMaskTimer = 0;
    engine.p1.extra.yuMaskBroken = [false, false, false, false];
    engine.p1.extra.yuHeavyCharge = 0;
    engine.p1.extra.yuSuperTimer = 0;
    engine.p1.extra.yuGhostTimer = 0;
    engine.p1.extra.yuGhostShot = 0;
    engine.p1.extra.yuGhostStunUsed = false;
    engine.p1.extra.yuGhost = null;
    engine.p1.extra.yuEagleMark = null;
    engine.p1.extra.yuDecoy = null;
    engine.p1.extra.yuClone = null;
    engine.p1.extra.yuPassThrough = 0;
    engine.p1.extra.yuWheelHover = -1;

    engine.loadState(snap);

    expect(engine.p1.extra.yuMask).toBe(2);
    expect(engine.p1.extra.yuMaskTimer).toBe(210);
    expect(engine.p1.extra.yuMaskBroken[1]).toBe(true);
    expect(engine.p1.extra.yuHeavyCharge).toBe(123);
    expect(engine.p1.extra.yuSuperTimer).toBe(88);
    expect(engine.p1.extra.yuGhostTimer).toBe(44);
    expect(engine.p1.extra.yuGhostShot).toBe(7);
    expect(engine.p1.extra.yuGhostStunUsed).toBe(true);
    expect(engine.p1.extra.yuGhost).toEqual({ x: 246, y: C.GROUND_Y, facing: 1, framesLeft: 44, shotIn: 7 });
    expect(engine.p1.extra.yuEagleMark).toEqual({ x: 555, y: C.GROUND_Y, framesLeft: 47, shots: 3 });
    expect(engine.p1.extra.yuDecoy).toEqual({ x: 420, y: C.GROUND_Y, framesLeft: 100, facing: -1 });
    expect(engine.p1.extra.yuClone).toEqual({ x: 380, y: C.GROUND_Y, framesLeft: 12, shotIn: 4 });
    expect(engine.p1.extra.yuPassThrough).toBe(9);
    expect(engine.p1.extra.yuWheelHover).toBe(3);
  });

  it('Yu: rollback d’une partie en cours — la marque Aigle et le double restent cohérents', () => {
    // Œil de l'Aigle en vol : snapshot → 10 frames → restore → la marque reprend
    // exactement son compte à rebours et frappe au même endroit
    const engine = newFight();
    equip(engine, 2);
    engine.p2.x = 620;
    step1(engine, { special: true, down: true });
    run(engine, MOVES.yu_eagle_down.startup + 1);
    expect(engine.p1.extra.yuEagleMark).toBeTruthy();

    const snap = engine.saveState();
    const markLeft = engine.p1.extra.yuEagleMark.framesLeft;
    run(engine, 10);
    expect(engine.p1.extra.yuEagleMark.framesLeft).toBeLessThanOrEqual(markLeft - 10);
    engine.loadState(snap);
    expect(engine.p1.extra.yuEagleMark.framesLeft).toBe(markLeft);
    expect(engine.p1.extra.yuEagleMark.x).toBe(620);

    // Double fantomatique : snapshot → Yù recule → restore → le double est
    // toujours à sa position fixe d’origine
    const engine2 = newFight();
    equip(engine2, 3);
    step1(engine2, { special: true, up: true });
    run(engine2, MOVES.yu_fox_up.startup + 1);
    const ghostSnap = engine2.saveState();
    run(engine2, 30, { left: true });
    expect(engine2.p1.x).toBeLessThan(300);
    engine2.loadState(ghostSnap);
    expect(engine2.p1.extra.yuGhost.x).toBe(246);
    expect(engine2.p1.x).toBe(300);
    expect(engine2.p1.extra.yuGhostTimer).toBe(engine2.p1.extra.yuGhost.framesLeft);
  });

  it('Yu: la simulation reste déterministe (aucun Math.random dans les vagues du super)', () => {
    const build = () => {
      const engine = newFight();
      engine.p1.meter = C.MAX_METER;
      return engine;
    };
    const a = build();
    const b = build();
    a.step({ super: true }, emptyInput());
    b.step({ super: true }, emptyInput());
    const sig = (engine: any) => {
      run(engine, 200);
      return yuArrows(engine)
        .map((p: any) => `${p.kind}:${Math.round(p.x)}:${Math.round(p.y)}`)
        .join('|');
    };
    expect(sig(a)).toBe(sig(b));
  });
});
