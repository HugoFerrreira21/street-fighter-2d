'use strict';

/**
 * Tests du set d'attaque de Yù (Artemis · The Huntress), conformes à la spec :
 *  - 4 Normaux à chaîne libre (3 coups max) : Flèche / Arc corps à corps / Pluie / Roue des masques
 *  - 4 masques qui tiennent 5 s puis se brisent (inutilisables pour le round)
 *  - 16 Spéciaux (4 par masque) + le Super Pluie des 4 Masques (4 vagues, 4,5 s)
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../src/constants');
const MOVES = require('../src/moves');
const CHARACTERS = require('../src/characters');
const { FightEngine, emptyInput } = require('../src/engine');

const { STATE, PHASE } = C;

function skipIntro(engine) {
  for (let i = 0; i < C.INTRO_FRAMES + 4; i++) {
    if (engine.phase === PHASE.FIGHT) break;
    step1(engine, emptyInput());
  }
  assert.equal(engine.phase, PHASE.FIGHT);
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
function equip(engine, index) {
  engine.p1.yuMask = index;
  engine.p1.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;
}

/** Ouvre la roue (Normal Bas) puis choisit un masque avec la direction demandée. */
function wheelPick(engine, dir) {
  step1(engine, { down: true, attackA: true });
  assert.equal(engine.p1.state, STATE.MASK_WHEEL, 'la roue crantée doit s’ouvrir');
  step1(engine, {}); // on relâche Bas pour que la visée soit un appui net
  assert.equal(engine.p1.state, STATE.MASK_WHEEL, 'la roue reste ouverte ~2,5 s');
  const input = {};
  input[dir] = true;
  step1(engine, input);
}

function step1(engine, input = {}) {
  engine.step(input, emptyInput());
  if (engine.__log) engine.__log.push(...engine.events);
  if (engine.__seenArrows) {
    for (const proj of engine.projectiles) engine.__seenArrows.add(proj.kind);
  }
}

/** Types de flèches aperçus au moins une frame (elles peuvent toucher et disparaître). */
function sawArrow(engine, kind) {
  return Boolean(engine.__seenArrows && engine.__seenArrows.has(kind));
}

function run(engine, frames, input = {}) {
  for (let i = 0; i < frames; i++) step1(engine, input);
}

function yuArrows(engine) {
  return engine.projectiles.filter((p) => String(p.kind).startsWith('arrow'));
}

function moveId(engine) {
  return (engine.p1.currentMove && engine.p1.currentMove.id) || '';
}

function eventsOf(engine, type) {
  return (engine.__log || []).concat(engine.events).filter((e) => e && e.type === type);
}

// ===========================================================================
// Roster / moveset
// ===========================================================================

test('Yu: perso, stats et plan de touches conformes au set', () => {
  assert.ok(CHARACTERS.yu, 'Yu doit exister dans CHARACTERS');
  assert.equal(CHARACTERS.yu.id, 'yu');
  assert.equal(CHARACTERS.yu.maxHealth, 880);

  const m = CHARACTERS.yu.moves;
  // 4 Normaux : 3 chaînes de 3 coups + la roue des masques en Bas
  assert.deepEqual(m.normal_neutral, ['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3']);
  assert.deepEqual(m.normal_side, ['yu_side_1', 'yu_side_2', 'yu_side_3']);
  assert.deepEqual(m.normal_up, ['yu_up_1', 'yu_up_2', 'yu_up_3']);
  assert.deepEqual(m.normal_down, ['yu_down']);

  // 16 Spéciaux répartis par masque (Ours, Loup, Aigle, Renard)
  for (const slot of ['special_neutral', 'special_side', 'special_down', 'special_up']) {
    assert.ok(Array.isArray(m[slot].byMask), `${slot} doit dépendre du masque`);
    assert.equal(m[slot].byMask.length, 4, `${slot} doit couvrir les 4 masques`);
    for (const id of m[slot].byMask) assert.ok(MOVES[id], `${id} doit exister dans MOVES`);
  }
  assert.equal(m.super, 'yu_super_four_masks');
});

test('Yu: les 33 coups du set existent dans MOVES', () => {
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
  for (const id of ids) assert.ok(MOVES[id], `Le coup ${id} doit exister dans MOVES`);

  const yuIds = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));
  assert.equal(yuIds.length, 33, `le set compte 33 entrées (33 trouvées: ${yuIds.length})`);
});

// ===========================================================================
// 4 Normaux
// ===========================================================================

test('Yu Normale Neutre: flèche simple qui retombe si personne n’est touché', () => {
  const engine = newFight();
  step1(engine, { attackA: true });
  run(engine, 12);

  const arrow = yuArrows(engine)[0];
  assert.ok(arrow, 'une flèche doit être tirée');
  assert.equal(arrow.kind, 'arrow_simple');
  assert.ok(arrow.gravity > 0, 'la flèche est soumise à la gravité');
  assert.equal(arrow.vanishOnGround, true, 'elle disparaît en touchant le sol');

  // Le tir part bien vers l'avant
  const x0 = arrow.x;
  run(engine, 10);
  const stillThere = yuArrows(engine)[0];
  if (stillThere) assert.ok(stillThere.x > x0, 'la flèche avance vers l’avant');
});

test('Yu Normale Neutre: chaîne de 3 coups, chacun avec son animation', () => {
  const engine = newFight();
  const chain = [];
  for (let i = 0; i < 90; i++) {
    step1(engine, i % 2 === 0 ? { attackA: true } : {});
    const id = moveId(engine);
    if (id && chain[chain.length - 1] !== id) chain.push(id);
  }
  assert.deepEqual(
    chain.slice(0, 3),
    ['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3'],
    `chaîne jouée: ${chain.join(' → ')}`
  );
  // 3 coups maximum : la série ne produit jamais un 4e coup distinct
  assert.deepEqual(
    [...new Set(chain)].sort(),
    ['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3'],
    'la série reste bornée aux 3 animations de la chaîne'
  );
});

test('Yu Normale Côté: bois de l’arc, flèche en main, tir à bout portant qui repousse', () => {
  const engine = newFight();
  engine.p2.x = 330; // au contact

  const chain = [];
  for (let i = 0; i < 90; i++) {
    step1(engine, i % 2 === 0 ? { attackA: true, right: true } : { right: true });
    const id = moveId(engine);
    if (id && chain[chain.length - 1] !== id) chain.push(id);
  }
  assert.equal(chain[0], 'yu_side_1', 'le 1er coup frappe avec le bois de l’arc');
  assert.ok(chain.includes('yu_side_2'), 'le 2e coup enchaîne');
  assert.ok(chain.includes('yu_side_3'), 'le 3e coup est le tir à bout portant');

  const pointBlank = MOVES.yu_side_3;
  assert.equal(pointBlank.spawnsProjectile.kind, 'arrow_pointblank');
  assert.ok(pointBlank.pushbackHit >= 8, 'le tir à bout portant repousse fortement');
  // À bout portant la flèche touche dans la même frame : on lit l'événement de tir
  assert.ok(
    eventsOf(engine, 'arrow_shot').some((e) => e.kind === 'arrow_pointblank') ||
      sawArrow(engine, 'arrow_pointblank'),
    'le 3e coup tire une flèche à bout portant'
  );
});

test('Yu Normale Haut: pluie de flèches (3 coups)', () => {
  const engine = newFight();
  step1(engine, { attackA: true, up: true });
  assert.equal(moveId(engine), 'yu_up_1');
  run(engine, MOVES.yu_up_1.startup + 2);
  const rain = yuArrows(engine).filter((p) => p.kind === 'arrow_rain');
  assert.ok(rain.length >= 3, `la pluie doit tirer plusieurs flèches (trouvé: ${rain.length})`);
  assert.ok(rain.every((p) => p.gravity > 0 && p.vanishOnGround), 'les flèches retombent');
});

// ===========================================================================
// Normal Bas : la roue crantée des 4 masques
// ===========================================================================

test('Yu Normal Bas: roue crantée, les 4 directions choisissent les 4 masques', () => {
  const expected = { up: 0, right: 1, down: 2, left: 3 };
  for (const [dir, index] of Object.entries(expected)) {
    const engine = newFight();
    wheelPick(engine, dir);
    assert.equal(engine.p1.yuMask, index, `direction ${dir} → masque ${index}`);
    assert.equal(engine.p1.yuMaskTimer, C.YU_MASK_DURATION_FRAMES, 'le masque est neuf');
    assert.notEqual(engine.p1.state, STATE.MASK_WHEEL, 'la roue se referme après le choix');
    assert.ok(
      eventsOf(engine, 'yu_wheel_open').length > 0,
      'l’ouverture de la roue est notifiée aux FX'
    );
    assert.ok(
      eventsOf(engine, 'yu_mask_change').some((e) => e.index === index),
      'le changement de masque est notifié'
    );
  }
});

test('Yu roue: une direction MAINTENUE 0,2 s valide le masque (dont le Bas qui ouvre)', () => {
  // Le Bas maintien choisit Aigle sans qu'on ait à relâcher puis réappuyer
  const engine = newFight();
  step1(engine, { down: true, attackA: true });
  assert.equal(engine.p1.state, STATE.MASK_WHEEL);
  for (let i = 0; i < C.YU_MASK_WHEEL_HOLD_FRAME + 4; i++) step1(engine, { down: true });
  assert.equal(engine.p1.yuMask, 2, 'Bas maintenu → Aigle');
  assert.equal(engine.p1.state, STATE.IDLE, 'la roue se referme sur le choix');

  // Une direction latérale maintenue vaut aussi validation
  const engine2 = newFight();
  step1(engine2, { down: true, attackA: true });
  step1(engine2, {});
  for (let i = 0; i < C.YU_MASK_WHEEL_HOLD_FRAME + 2; i++) step1(engine2, { right: true });
  assert.equal(engine2.p1.yuMask, 1, 'Droite maintenue → Loup');
});

test('Yu roue: on peut changer de masque même en en portant déjà un', () => {
  const engine = newFight();
  wheelPick(engine, 'right'); // Loup
  assert.equal(engine.p1.yuMask, 1);
  run(engine, 10);

  wheelPick(engine, 'left'); // Renard (remplace le Loup)
  assert.equal(engine.p1.yuMask, 3, 'le masque porté est simplement remplacé');
  assert.equal(engine.p1.yuMaskTimer, C.YU_MASK_DURATION_FRAMES, 'le nouveau masque repart à 5 s');
  assert.deepEqual(engine.p1.yuMaskBroken, [false, false, false, false], 'aucun masque brisé');

  // Et on peut même rééquiper le même masque pour repartir sur 5 s
  run(engine, 20);
  engine.p1.yuMaskTimer = 30;
  wheelPick(engine, 'left');
  assert.equal(engine.p1.yuMaskTimer, C.YU_MASK_DURATION_FRAMES, 'rééquiper rafraîchit la durée');
});

test('Yu roue: valider avec Haut ne fait pas sauter Yu', () => {
  const engine = newFight();
  step1(engine, { down: true, attackA: true });
  step1(engine, {});
  step1(engine, { up: true });
  assert.equal(engine.p1.yuMask, 0, 'Haut → Ours');
  for (let i = 0; i < 20; i++) step1(engine, { up: true });
  assert.equal(engine.p1.grounded, true, 'Haut maintenu après le choix ne déclenche pas de saut');
  assert.equal(engine.p1.state, STATE.IDLE);

  // Une fois la touche relâchée, le contrôle revient normalement
  run(engine, 3, {});
  step1(engine, { up: true });
  assert.equal(engine.p1.state, STATE.JUMP, 'après relâchement, Haut redevient un saut');
});

test('Yu masque: tient 5 s puis se brise et devient inutilisable pour le round', () => {
  const engine = newFight();
  wheelPick(engine, 'right'); // Loup
  assert.equal(engine.p1.yuMask, 1);

  // Toujours porté après 4,9 s
  run(engine, C.YU_MASK_DURATION_FRAMES - 10);
  assert.equal(engine.p1.yuMask, 1, 'le masque tient presque 5 s');

  run(engine, 20);
  assert.equal(engine.p1.yuMask, -1, 'le masque se brise à 5 s');
  assert.equal(engine.p1.yuMaskBroken[1], true, 'le masque Loup est brisé');
  assert.ok(eventsOf(engine, 'yu_mask_break').some((e) => e.index === 1), 'le bris est notifié');

  // Une seconde roue refuse le masque brisé
  wheelPick(engine, 'right');
  assert.equal(engine.p1.yuMask, -1, 'un masque brisé ne peut plus être équipé');
  assert.ok(
    eventsOf(engine, 'yu_mask_denied').some((e) => e.index === 1),
    'le refus est notifié'
  );
  run(engine, (C.YU_MASK_WHEEL_FRAMES || 42) + 2);
  assert.notEqual(engine.p1.state, STATE.MASK_WHEEL, 'la roue se referme après un refus');

  // Les autres masques restent disponibles
  wheelPick(engine, 'up');
  assert.equal(engine.p1.yuMask, 0, 'les autres masques restent utilisables');
});

test('Yu masque: sans masque porté, les 4 Spéciaux sont indisponibles', () => {
  const engine = newFight();
  assert.equal(engine.p1.yuMask, -1, 'aucun masque au départ');
  for (const input of [{ special: true }, { special: true, right: true }, { special: true, down: true }, { special: true, up: true }]) {
    step1(engine, input);
    assert.notEqual(engine.p1.state, STATE.ATTACK, 'aucun spécial ne doit partir sans masque');
    run(engine, 20);
  }
});

test('Yu masque: sans masque, les flèches sont neutres et un Spécial tenté émet yu_mask_needed', () => {
  // Flèches sans masque : yuMask "normal", couleur bois neutre (pas "bear")
  const engine = newFight();
  step1(engine, { attackA: true });
  run(engine, MOVES.yu_neutral_1.startup + 1);
  const arrow = yuArrows(engine)[0];
  assert.ok(arrow, 'la flèche neutre part sans masque');
  assert.equal(arrow.yuMask, 'normal', 'masque neutre, pas "bear"');
  assert.equal(arrow.color, '#e2e8f0', 'couleur bois/neutre de la flèche sans masque');

  // Spécial tenté sans masque : feedback explicite au lieu d'un échec silencieux
  const engine2 = newFight();
  engine2.events.length = 0;
  step1(engine2, { special: true });
  assert.ok(
    eventsOf(engine2, 'yu_mask_needed').length > 0,
    'la tentative de Spécial sans masque émet yu_mask_needed'
  );
  assert.notEqual(engine2.p1.state, STATE.ATTACK, 'aucun spécial ne part');
  assert.equal(engine2.p1.yuMask, -1, 'aucun masque n\'est équipé à la place');
});

// ===========================================================================
// MASQUE OURS (marron) — lourd, courte portée, gros recul
// ===========================================================================

test('Yu Ours Neutre: flèche lourde rechargeable, visible dans le dos une fois prête', () => {
  const engine = newFight();
  equip(engine, 0);

  // Pas de flèche lourde rechargée → le coup ne part pas
  step1(engine, { special: true });
  assert.notEqual(engine.p1.state, STATE.ATTACK, 'sans flèche lourde, pas de tir');

  // Recharge terminée → le tir part et consomme la flèche
  engine.p1.yuHeavyCharge = C.YU_HEAVY_ARROW_RECHARGE_FRAMES;
  step1(engine, { special: true });
  assert.equal(moveId(engine), 'yu_bear_neutral');
  assert.equal(engine.p1.yuHeavyCharge, 0, 'la flèche lourde est consommée au tir');
  assert.ok(engine.events.some((e) => e.type === 'yu_heavy_fired'), 'le tir lourd est notifié');

  run(engine, MOVES.yu_bear_neutral.startup + 2);
  const heavy = yuArrows(engine).find((p) => p.kind === 'arrow_heavy');
  assert.ok(heavy, 'une grosse flèche lourde est tirée');
  assert.ok(heavy.heavy > 1, 'la flèche lourde frappe plus fort');
  assert.ok(heavy.width >= 60 && heavy.height >= 20, 'la flèche lourde est massive');
});

test('Yu Ours Côté: impact brise-élan projette jusqu’au coin de l’écran', () => {
  const engine = newFight();
  equip(engine, 0);
  step1(engine, { special: true, right: true });
  assert.equal(moveId(engine), 'yu_bear_side');

  run(engine, MOVES.yu_bear_side.startup + 2);
  const shot = yuArrows(engine).find((p) => p.kind === 'arrow_heavy_short');
  assert.ok(shot, 'flèche courte et très lourde');
  assert.equal(shot.knockbackCorner, true, 'le coup projette jusqu’au coin de l’écran');
});

test('Yu Ours Bas: tir au sol launcher avec onde d’impact', () => {
  const engine = newFight();
  equip(engine, 0);
  step1(engine, { special: true, down: true });
  assert.equal(moveId(engine), 'yu_bear_down');

  const cfg = MOVES.yu_bear_down.spawnsProjectile;
  assert.equal(cfg.kind, 'arrow_launcher');
  assert.ok(cfg.launchVy <= -10, 'l’adversaire est envoyé en l’air');
  assert.ok(cfg.groundBurst && cfg.groundBurst.width >= 100, 'une onde d’impact est créée');

  // La flèche part vers le sol puis éclate en onde de choc
  run(engine, MOVES.yu_bear_down.startup + 1);
  assert.ok(yuArrows(engine).some((p) => p.kind === 'arrow_launcher' || p.kind === 'arrow_shockwave'));

  run(engine, 40);
  assert.ok(
    eventsOf(engine, 'yu_ground_burst').length > 0 ||
      yuArrows(engine).some((p) => p.kind === 'arrow_shockwave'),
    'l’onde d’impact se déclenche au sol'
  );
});

test('Yu Ours Haut: anti-air lourd plaque l’adversaire au sol', () => {
  const engine = newFight();
  equip(engine, 0);
  step1(engine, { special: true, up: true });
  assert.equal(moveId(engine), 'yu_bear_up');

  run(engine, MOVES.yu_bear_up.startup + 2);
  const shot = yuArrows(engine).find((p) => p.kind === 'arrow_heavy_antiair');
  assert.ok(shot, 'flèche anti-air tirée en diagonale');
  assert.ok(shot.vy < 0, 'la flèche monte en diagonale');
  assert.equal(shot.slamDown, true, 'la cible est plaquée au sol');
});

test('Yu Ours: portée réduite et vraie retombée lourde (les flèches s’écrasent au sol)', () => {
  // Frame data exacte des 3 flèches de l’Ours
  const bearNeutral = MOVES.yu_bear_neutral.spawnsProjectile;
  assert.equal(bearNeutral.speed, 9.2, 'Flèche Lourde plus lente');
  assert.equal(bearNeutral.gravity, 0.42);
  assert.equal(bearNeutral.gravityDelay, 12);
  assert.equal(bearNeutral.vanishOnGround, true);
  assert.equal(bearNeutral.lifetime, 46, 'portée plus courte');

  const bearSide = MOVES.yu_bear_side.spawnsProjectile;
  assert.equal(bearSide.speed, 14);
  assert.equal(bearSide.gravity, 0.85, 'Impact Brise-Élan : chute rapide');
  assert.equal(bearSide.gravityDelay, 6);
  assert.equal(bearSide.vanishOnGround, true, 'la flèche retombe au sol au lieu de disparaître en plein vol');
  assert.equal(bearSide.lifetime, 42);
  assert.equal(bearSide.knockbackCorner, true, 'garde la projection jusqu’au coin');

  const bearUp = MOVES.yu_bear_up.spawnsProjectile;
  assert.equal(bearUp.speed, 9.5, 'Anti-Air Lourd moins vite');
  assert.equal(bearUp.vy, -10.5);
  assert.equal(bearUp.gravity, 0.58);
  assert.equal(bearUp.gravityDelay, 4);
  assert.equal(bearUp.vanishOnGround, true, 'il retombe lourdement');
  assert.equal(bearUp.lifetime, 46, 'portée plus courte');

  // Comportement : la Flèche Lourde retombe et s'écrase au sol (aucun impact adverse)
  const engine = newFight();
  equip(engine, 0);
  engine.p1.yuHeavyCharge = C.YU_HEAVY_ARROW_RECHARGE_FRAMES;
  step1(engine, { special: true });
  run(engine, MOVES.yu_bear_neutral.startup + 1);
  const heavy = yuArrows(engine).find((p) => p.kind === 'arrow_heavy');
  assert.ok(heavy, 'flèche lourde en vol');
  let heavyGround = false;
  for (let i = 0; i < 60 && !heavyGround; i++) {
    step1(engine);
    heavyGround = engine.events.some(
      (e) => e.type === 'yu_arrow_ground' && e.ownerId === engine.p1.id
    );
  }
  assert.ok(heavyGround, 'la Flèche Lourde s’écrase au sol');

  // Comportement : l'Impact Brise-Élan retombe lourdement au sol
  const engine2 = newFight();
  equip(engine2, 0);
  step1(engine2, { special: true, right: true });
  run(engine2, MOVES.yu_bear_side.startup + 1);
  assert.ok(yuArrows(engine2).some((p) => p.kind === 'arrow_heavy_short'), 'flèche brise-élan en vol');
  let sideGround = false;
  for (let i = 0; i < 60 && !sideGround; i++) {
    step1(engine2);
    sideGround = engine2.events.some(
      (e) => e.type === 'yu_arrow_ground' && e.ownerId === engine2.p1.id
    );
  }
  assert.ok(sideGround, 'l’Impact Brise-Élan retombe lourdement au sol');
});

// ===========================================================================
// MASQUE LOUP (noir/gris) — fin, très rapide, anti-garde
// ===========================================================================

test('Yu Loup Neutre: double tir rapide de flèches fines', () => {
  const engine = newFight();
  equip(engine, 1);
  step1(engine, { special: true });
  assert.equal(moveId(engine), 'yu_wolf_neutral');

  run(engine, MOVES.yu_wolf_neutral.startup + 2);
  const thin = yuArrows(engine).filter((p) => p.kind === 'arrow_thin');
  assert.equal(thin.length, 2, 'deux flèches fines');
  assert.ok(thin.every((p) => p.width <= 30 && p.height <= 6), 'les flèches du Loup sont fines');
  assert.ok(thin.every((p) => Math.abs(p.vx) >= 20), 'et très rapides');
  assert.ok(thin.every((p) => !p.unblockable), 'le double tir reste bloquable');
  // Les 2 flèches sont nettement décalées sur X (52 px puis 16 px devant Yù)
  const cfg = MOVES.yu_wolf_neutral.spawnsProjectile;
  assert.deepEqual(cfg.shots, [
    { offsetX: 52, offsetY: -94, speed: 22 },
    { offsetX: 16, offsetY: -82, speed: 22 },
  ]);
  const xs = thin.map((p) => p.originX).sort((a, b) => a - b);
  assert.ok(xs[1] - xs[0] >= 30, `décalage net sur X (écart: ${xs[1] - xs[0]} px)`);
});

test('Yu Loup Neutre: les 2 flèches touchent toutes les deux (double hit fiable à 100 %)', () => {
  // Cible immobile à moyenne distance : la 1re flèche touche, la 2e (36 px
  // derrière) rattrape la cible pendant le hitstun — aucun hitstop, aucune
  // invulnérabilité parasite ne fait rater les dégâts de la 2e flèche.
  const engine = newFight();
  equip(engine, 1);
  engine.p2.x = 560;
  step1(engine, { special: true });
  run(engine, 60);

  const hits = eventsOf(engine, 'hit').filter(
    (e) => e.attackerId === engine.p1.id && e.moveId === 'yu_wolf_neutral'
  );
  assert.equal(hits.length, 2, `les DEUX flèches du double tir touchent (hits: ${hits.length})`);
  // 18 puis 18*0.9 (combo scale 2e hit) = 34 dégâts réels
  assert.equal(
    engine.p2.maxHealth - engine.p2.health,
    34,
    `double hit complet (dégâts: ${engine.p2.maxHealth - engine.p2.health})`
  );

  // Même garantie à bout portant : les 2 flèches partent déjà dans la hurtbox
  const engine2 = newFight();
  equip(engine2, 1);
  engine2.p2.x = 380;
  step1(engine2, { special: true });
  run(engine2, 40);
  const hits2 = eventsOf(engine2, 'hit').filter(
    (e) => e.attackerId === engine2.p1.id && e.moveId === 'yu_wolf_neutral'
  );
  assert.equal(hits2.length, 2, `à bout portant aussi, 2 hits (hits: ${hits2.length})`);
});

test('Yu Loup Côté: bond vif + tir en mouvement', () => {
  const engine = newFight();
  equip(engine, 1);
  const x0 = engine.p1.x;
  step1(engine, { special: true, right: true });
  assert.equal(moveId(engine), 'yu_wolf_side');
  run(engine, (MOVES.yu_wolf_side.takeoffFrame || 1) + 1);
  assert.ok(engine.p1.vx >= 10, 'le bond projette Yu vers l’avant');
  assert.equal(engine.p1.grounded, false, 'le bond décolle Yu du sol');

  run(engine, 20);
  assert.ok(engine.p1.x > x0, 'Yu avance pendant le bond');
  assert.ok(sawArrow(engine, 'arrow_thin'), 'une flèche part pendant le bond');
});

test('Yu Loup Côté: direction arrière maintenue → bond arrière, flèche vers l’adversaire', () => {
  const engine = newFight();
  equip(engine, 1);
  step1(engine, { special: true, left: true }); // facing = 1, arrière = gauche
  assert.equal(moveId(engine), 'yu_wolf_side');
  run(engine, (MOVES.yu_wolf_side.takeoffFrame || 1) + 1, { left: true }); // arrière maintenu au takeoff
  assert.ok(engine.p1.vx < 0, `le bond part en arrière (vx: ${engine.p1.vx})`);
  assert.equal(engine.p1.grounded, false, 'le bond décolle Yu du sol');
  run(engine, MOVES.yu_wolf_side.startup + 2, { left: true });
  const arrow = yuArrows(engine).find((p) => p.kind === 'arrow_thin');
  assert.ok(arrow, 'la flèche part quand même');
  assert.ok(arrow.vx > 0, 'la flèche est tirée vers l’adversaire (facing inchangé)');
});

test('Yu Loup: plus de ralentissement yuSlowFrames (hors spec, le Loup reste vif)', () => {
  const engine = newFight();
  equip(engine, 1);
  engine.p2.x = 330; // à portée du perce-bouclier
  step1(engine, { special: true, down: true });
  run(engine, MOVES.yu_wolf_down.startup + 40);
  assert.ok(engine.p2.health < engine.p2.maxHealth, 'la flèche perce-bouclier touche');
  assert.equal(engine.p2.yuSlowFrames, undefined, 'aucun ralentissement posé sur la cible');
  assert.equal(eventsOf(engine, 'yu_slow').length, 0, 'plus d’événement yu_slow');

  // La mécanique est retirée du moteur : plus aucune trace de yuSlowFrames
  // (assertion textuelle, pattern des tests du projet sur les sources)
  const engineSrc = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'src', 'engine.js'),
    'utf8'
  );
  assert.ok(!/\byuSlowFrames\b/.test(engineSrc), 'engine.js ne référence plus yuSlowFrames');
  assert.ok(!/YU_WOLF_SLOW_FRAMES/.test(engineSrc), 'engine.js ne référence plus YU_WOLF_SLOW_FRAMES');
});

test('Yu Loup Bas: flèche perce-bouclier (anti-garde)', () => {
  const engine = newFight();
  equip(engine, 1);
  step1(engine, { special: true, down: true });
  assert.equal(moveId(engine), 'yu_wolf_down');
  run(engine, MOVES.yu_wolf_down.startup + 2);
  const pierce = yuArrows(engine).find((p) => p.kind === 'arrow_pierce');
  assert.ok(pierce, 'flèche perce-bouclier');
  assert.equal(pierce.unblockable, true, 'elle traverse la garde');
});

test('Yu Loup Haut: anti-air quasi instantané', () => {
  const engine = newFight();
  equip(engine, 1);
  const move = MOVES.yu_wolf_up;
  assert.ok(move.startup <= 4, 'le anti-air Loup part quasi instantanément');
  step1(engine, { special: true, up: true });
  assert.equal(moveId(engine), 'yu_wolf_up');
  run(engine, move.startup + 2);
  const shot = yuArrows(engine).find((p) => p.kind === 'arrow_thin_antiair');
  assert.ok(shot, 'flèche fine en diagonale vers le haut');
  assert.ok(shot.vy < 0, 'elle monte');
});

// ===========================================================================
// MASQUE AIGLE (blanc) — tête chercheuse, contrôle des sauts
// ===========================================================================

test('Yu Aigle Neutre: flèche guidée qui courbe vers l’adversaire', () => {
  const engine = newFight();
  equip(engine, 2);
  step1(engine, { special: true });
  assert.equal(moveId(engine), 'yu_eagle_neutral');
  run(engine, MOVES.yu_eagle_neutral.startup + 2);
  const guided = yuArrows(engine).find((p) => p.kind === 'arrow_guided');
  assert.ok(guided, 'flèche blanche guidée');
  assert.ok(guided.homing && guided.homing.y > 0, 'elle courbe pour suivre la cible');
});

test('Yu Aigle Côté: volée chercheuse (plusieurs flèches attirées)', () => {
  const engine = newFight();
  equip(engine, 2);
  step1(engine, { special: true, right: true });
  assert.equal(moveId(engine), 'yu_eagle_side');
  run(engine, MOVES.yu_eagle_side.startup + 2);
  const volley = yuArrows(engine).filter((p) => p.kind === 'arrow_guided');
  assert.ok(volley.length >= 3, `la volée compte plusieurs flèches (trouvé: ${volley.length})`);
  assert.ok(volley.every((p) => p.homing), 'toutes les flèches de la volée sont guidées');
});

test("Yu Aigle Bas: ŒIL DE L'AIGLE — marque piégée sous l'adversaire, puis 3 flèches guidées du ciel", () => {
  const move = MOVES.yu_eagle_down;
  assert.equal(move.id, 'yu_eagle_down', "l'id ne change pas (invariant 33 coups = 33 clips)");
  assert.equal(move.name, "ŒIL DE L'AIGLE");
  assert.ok(!move.spawnsProjectile, 'plus de flèche directe : le coup pose une marque');
  assert.deepEqual(move.placesEagleMark, { delay: 48, shots: 3 });
  assert.equal(C.YU_EAGLE_MARK_DELAY_FRAMES, 48, 'le délai est une constante du moteur');

  // La marque se pose sous l'adversaire, clampée dans la bande 100..420 px devant Yù
  const engine = newFight();
  equip(engine, 2);
  engine.p2.x = 760;
  step1(engine, { special: true, down: true });
  assert.equal(moveId(engine), 'yu_eagle_down');
  run(engine, MOVES.yu_eagle_down.startup + 1);

  const mark = engine.p1.yuEagleMark;
  assert.ok(mark, 'la marque est posée au sol');
  assert.equal(mark.y, C.GROUND_Y);
  assert.equal(mark.x, 720, 'sous la cible (760) clampée à 420 px devant Yù (bande 400..720)');
  assert.ok(
    mark.framesLeft >= C.YU_EAGLE_MARK_DELAY_FRAMES - 5 && mark.framesLeft <= C.YU_EAGLE_MARK_DELAY_FRAMES - 1,
    `compte à rebours de 48 frames en cours (restant: ${mark.framesLeft})`
  );
  assert.equal(mark.shots, 3);
  assert.ok(eventsOf(engine, 'yu_eagle_mark_spawn').length === 1, 'la pose de marque est notifiée');
  assert.equal(
    engine.projectiles.filter((p) => p.ownerId === engine.p1.id).length,
    0,
    "aucune flèche ne part à la pose : c'est un piège céleste"
  );

  // Cible trop proche : la marque ne descend jamais sous 100 px devant Yù
  const engine2 = newFight();
  equip(engine2, 2);
  engine2.p2.x = 380;
  step1(engine2, { special: true, down: true });
  run(engine2, MOVES.yu_eagle_down.startup + 1);
  assert.equal(engine2.p1.yuEagleMark.x, 400, 'clampée à 100 px devant Yù');
  // Cible à mi-bande : la marque tombe pile sous elle
  const engine3 = newFight();
  equip(engine3, 2);
  engine3.p2.x = 620;
  step1(engine3, { special: true, down: true });
  run(engine3, MOVES.yu_eagle_down.startup + 1);
  assert.equal(engine3.p1.yuEagleMark.x, 620, 'pile sous la cible à mi-bande');

  // 48 frames plus tard : la frappe céleste tombe sur la marque
  let strikeSteps = 0;
  let strikes = 0;
  while (strikeSteps < 80 && strikes === 0) {
    step1(engine);
    strikeSteps++;
    strikes += engine.events.filter((e) => e.type === 'yu_eagle_mark_strike').length;
  }
  assert.equal(strikes, 1, 'la frappe céleste est notifiée');
  assert.equal(engine.p1.yuEagleMark, null, 'la marque se consomme à la frappe');

  const sky = engine.projectiles.filter((p) => p.eagleMarkShot);
  assert.equal(sky.length, 3, '3 flèches blanches fondent du ciel');
  assert.ok(sky.every((p) => p.kind === 'arrow_guided' && p.yuMask === 'eagle'), 'flèches blanches guidées');
  assert.deepEqual(
    sky.map((p) => Math.round(p.originX)).sort((a, b) => a - b),
    [665, 720, 775],
    'depuis le ciel à mark.x - 55 / mark.x / mark.x + 55'
  );
  assert.ok(sky.every((p) => p.originY === -60), 'elles partent du ciel (y = -60)');
  assert.ok(sky.every((p) => p.vy > 0), 'chute verticale (vy = 11 au spawn, vx = 0)');
  assert.ok(
    sky.every((p) => p.homing && p.homing.x === 0.22 && p.homing.y === 0.14 && p.homing.frames >= 108),
    'guidage { x: 0.22, y: 0.14, frames: 110 }'
  );
  assert.ok(sky.every((p) => p.vanishOnGround), "elles s'éteignent au sol");
  assert.ok(
    sky.every((p) => p.move === MOVES.yu_eagle_down),
    'les dégâts sont portés par MOVES.yu_eagle_down (46)'
  );
  assert.equal(sky[0].move.damage, 46);

  // Et elles touchent la cible immobile
  run(engine, 90);
  assert.ok(
    eventsOf(engine, 'hit').some((e) => e.moveId === 'yu_eagle_down'),
    'la frappe céleste touche la cible'
  );
  assert.ok(engine.p2.health < engine.p2.maxHealth, 'dégâts réels infligés');
});

test('Yu Aigle Haut: tir sauté en piqué avec 2 flèches guidées vers le bas', () => {
  const engine = newFight();
  equip(engine, 2);
  step1(engine, { special: true, up: true });
  assert.equal(moveId(engine), 'yu_eagle_up');
  assert.ok(MOVES.yu_eagle_up.selfVelY < 0, 'le coup saute vers le haut/arrière');
  run(engine, MOVES.yu_eagle_up.startup + 2);
  assert.ok(engine.p1.y < C.GROUND_Y, 'Yu est en l’air pendant le tir en piqué');
  const dive = yuArrows(engine).filter((p) => p.kind === 'arrow_guided' && p.vy > 0);
  assert.equal(dive.length, 2, 'deux flèches guidées tirées vers le bas');
});

test('Yu Aigle Haut: vraie fuite aérienne haute et lointaine en reculant', () => {
  const move = MOVES.yu_eagle_up;
  // Frame data de la fuite : gros recul + grande hauteur
  assert.equal(move.selfVelX, -11.5, 'recul arrière net');
  assert.equal(move.selfVelY, -19.5, 'grande hauteur de saut');

  const engine = newFight();
  equip(engine, 2);
  const x0 = engine.p1.x;
  const y0 = engine.p1.y;
  step1(engine, { special: true, up: true });
  assert.equal(moveId(engine), 'yu_eagle_up');
  run(engine, move.startup + 2);
  assert.ok(engine.p1.y < y0 - 40, 'Yu décolle haut (selfVelY -19.5)');
  assert.ok(engine.p1.x < x0 - 15, 'Yu part franchement en recul (selfVelX -11.5)');

  // Fuite LOINTAINE : à l'atterrissage, Yù a reculé de plusieurs dizaines de px
  let landed = false;
  for (let i = 0; i < 90 && !landed; i++) {
    step1(engine);
    landed = engine.p1.grounded && engine.p1.state !== STATE.ATTACK;
  }
  assert.ok(landed, 'Yù retombe au sol');
  const retreat = x0 - engine.p1.x;
  assert.ok(retreat >= 60, `fuite aérienne lointaine (recul: ${retreat.toFixed(0)} px)`);

  // Et les 2 flèches guidées partent bien vers le bas pendant la fuite
  const engine2 = newFight();
  equip(engine2, 2);
  step1(engine2, { special: true, up: true });
  run(engine2, MOVES.yu_eagle_up.startup + 2);
  const dive = yuArrows(engine2).filter((p) => p.kind === 'arrow_guided' && p.vy > 0);
  assert.equal(dive.length, 2, '2 flèches guidées vers le bas pendant la fuite');
});

// ===========================================================================
// MASQUE RENARD (orange) — vitesse, illusions, mix-up, stun
// ===========================================================================

test('Yu Renard Neutre: éventail en arc de cercle de 17 flèches, 1 seule vraie', () => {
  // Frame data de l'éventail
  const cfg = MOVES.yu_fox_neutral.spawnsProjectile;
  assert.deepEqual(cfg.mirageFan, { count: 17, fromDeg: -52, toDeg: 52 });
  assert.deepEqual(cfg.mirageRealRange, [5, 11], 'la vraie flèche reste dans les indices centraux');
  assert.equal(cfg.speed, 17);
  assert.equal(cfg.offsetX, 44);
  assert.equal(cfg.offsetY, -92);
  assert.equal(cfg.lifetime, 95);
  assert.equal(cfg.vanishOnGround, true);

  const engine = newFight();
  equip(engine, 3);
  step1(engine, { special: true });
  assert.equal(moveId(engine), 'yu_fox_neutral');
  run(engine, MOVES.yu_fox_neutral.startup + 1);

  const mirage = yuArrows(engine).filter((p) => p.kind === 'arrow_mirage');
  assert.equal(mirage.length, 17, '17 flèches en éventail');
  const real = mirage.filter((p) => !p.isIllusion);
  const illusions = mirage.filter((p) => p.isIllusion);
  assert.equal(real.length, 1, 'une seule vraie flèche');
  assert.equal(illusions.length, 16, '16 flèches illusions');

  // Arc de cercle : angles régulièrement répartis de -52° à +52° devant Yù
  const angles = mirage
    .map((p) => Math.atan2(p.vy, Math.abs(p.vx)) * (180 / Math.PI))
    .sort((a, b) => a - b);
  assert.ok(Math.abs(angles[0] + 52) < 0.6, `bord bas de l'arc ≈ -52° (got ${angles[0].toFixed(2)}°)`);
  assert.ok(Math.abs(angles[16] - 52) < 0.6, `bord haut de l'arc ≈ +52° (got ${angles[16].toFixed(2)}°)`);
  const steps = angles.map((a, i) => (i < 16 ? angles[i + 1] - a : 0)).filter((d) => d > 0);
  assert.ok(steps.every((d) => Math.abs(d - 6.5) < 0.3), 'répartition régulière (~6,5° par flèche)');

  // Même vitesse (17 px/frame) et même taille pour toutes : illusions indiscernables
  assert.ok(
    mirage.every((p) => Math.abs(Math.hypot(p.vx, p.vy) - 17) < 0.35),
    'toutes les flèches avancent à 17 px/frame'
  );
  assert.ok(
    mirage.every((p) => p.width === cfg.width && p.height === cfg.height),
    'les illusions gardent exactement la même taille que la vraie flèche'
  );
  assert.ok(mirage.every((p) => p.vanishOnGround), 'toutes s\'éteignent au sol');
});

test('Yu Renard Neutre: la vraie flèche de l\'éventail est déterministe dans [5..11]', () => {
  const seen = new Set();
  for (let k = 0; k < 8; k++) {
    const engine = newFight();
    equip(engine, 3);
    run(engine, k); // décale la frame de tir (aucun Math.random, rollback-safe)
    step1(engine, { special: true });
    run(engine, MOVES.yu_fox_neutral.startup + 1);
    const real = yuArrows(engine).filter((p) => p.kind === 'arrow_mirage' && !p.isIllusion);
    assert.equal(real.length, 1, 'exactement une vraie flèche par tir');
    // angle → index de l'éventail : angle_i = -52 + 104*i/16
    const ang = (Math.atan2(real[0].vy, Math.abs(real[0].vx)) * 180) / Math.PI;
    const idx = ((ang + 52) * 16) / 104;
    assert.ok(
      idx >= 5 - 0.01 && idx <= 11 + 0.01,
      `la vraie flèche doit rester dans les indices centraux [5..11] (index: ${idx.toFixed(2)})`
    );
    seen.add(Math.round(idx));
  }
  assert.ok(seen.size >= 2, `la vraie flèche varie de façon déterministe (index vus: ${[...seen].join(', ')})`);
});

test('Yu Renard Neutre: seule la vraie flèche de l\'éventail inflige les dégâts', () => {
  const engine = newFight();
  equip(engine, 3);
  engine.p2.x = 460; // dans la trajectoire centrale de l'éventail
  step1(engine, { special: true });
  run(engine, 50);

  const hits = eventsOf(engine, 'hit').filter(
    (e) => e.attackerId === engine.p1.id && e.moveId === 'yu_fox_neutral'
  );
  assert.equal(hits.length, 1, 'les 16 illusions ne touchent jamais, la vraie touche');
  assert.equal(
    engine.p2.maxHealth - engine.p2.health,
    MOVES.yu_fox_neutral.damage,
    `exactement les dégâts du Tir Mirage (${MOVES.yu_fox_neutral.damage})`
  );
});

test('Yu Renard Côté: feinte dans le dos (traversée + clone)', () => {
  const engine = newFight();
  equip(engine, 3);
  engine.events.length = 0;
  step1(engine, { special: true, right: true });
  assert.equal(moveId(engine), 'yu_fox_side');
  assert.ok(engine.p1.yuPassThrough > 0, 'Yu traverse l’adversaire');
  run(engine, MOVES.yu_fox_side.startup + 1);
  assert.ok(engine.p1.yuClone, 'un clone orange reste à la position de départ');
  assert.ok(eventsOf(engine, 'yu_clone_spawn').length > 0, 'le clone est notifié');

  // Le clone finit par tirer puis disparaît
  run(engine, 40);
  assert.ok(sawArrow(engine, 'arrow_mirage'), 'le clone tire une flèche');
  run(engine, 20);
  assert.equal(engine.p1.yuClone, null, 'le clone se dissipe');
});

test('Yu Renard Bas: clone leurre immobile ~3 s qui riposte s’il est frappé (38 dégâts)', () => {
  const engine = newFight();
  equip(engine, 3);
  step1(engine, { special: true, down: true });
  assert.equal(moveId(engine), 'yu_fox_down');
  run(engine, MOVES.yu_fox_down.startup + 2);

  assert.ok(engine.p1.yuDecoy, 'un leurre est posé devant Yu');
  assert.equal(engine.p1.yuDecoy.facing, 1, 'le leurre mémorise son orientation');
  assert.ok(engine.p1.yuDecoy.framesLeft >= C.YU_FOX_DECOY_FRAMES - 5, 'le leurre tient ~3 s');
  assert.equal(
    engine.projectiles.filter((p) => p.ownerId === engine.p1.id).length,
    0,
    'poser le leurre ne tire AUCUNE flèche immédiate'
  );

  // L'adversaire vient frapper le leurre : il disparaît en ripostant à bout portant
  engine.p1.yuDecoy.x = engine.p2.x - 40;
  engine.p2.facing = -1;
  for (let i = 0; i < 40 && engine.p1.yuDecoy; i++) {
    engine.step(emptyInput(), { attackA: true });
    engine.__log.push(...engine.events);
  }
  assert.equal(engine.p1.yuDecoy, null, 'le leurre disparaît quand il est frappé');
  assert.ok(eventsOf(engine, 'yu_decoy_burst').length > 0, 'le leurre riposte');
  // Riposte = flèche orange rapide à bout portant, 38 dégâts normaux via le
  // move dédié YU_FOX_DECOY_SHOT_MOVE (hors MOVES : le set reste à 33 coups)
  const riposte = yuArrows(engine).find((p) => p.decoyShot);
  assert.ok(
    riposte || eventsOf(engine, 'arrow_shot').some((e) => e.fromDecoy),
    'la flèche de riposte du leurre part bien'
  );
  if (riposte) {
    assert.equal(riposte.move.id, 'yu_fox_decoy_shot', 'move dédié de la riposte');
    assert.equal(riposte.move.damage, 38, '38 dégâts normaux');
    assert.equal(riposte.width, 48);
  }
  assert.equal(
    engine.p2.maxHealth - engine.p2.health,
    38,
    `la riposte inflige exactement 38 dégâts (dégâts: ${engine.p2.maxHealth - engine.p2.health})`
  );
});

test('Yu Renard Bas: le leurre riposte quand la hurtbox adverse le touche ou le traverse', () => {
  const engine = newFight();
  equip(engine, 3);
  engine.p2.x = 500;
  step1(engine, { special: true, down: true });
  run(engine, MOVES.yu_fox_down.startup + 2);
  const decoyX = engine.p1.yuDecoy.x; // ~74 px devant Yù
  assert.ok(decoyX > engine.p1.x, 'le leurre est posé devant Yù');

  // L'adversaire marche (aucune attaque) : sa hurtbox traverse le clone → riposte
  for (let i = 0; i < 60 && engine.p1.yuDecoy; i++) {
    engine.step(emptyInput(), { left: true });
    engine.__log.push(...engine.events);
  }
  assert.equal(engine.p1.yuDecoy, null, 'le contact de la hurtbox déclenche la riposte');
  assert.ok(eventsOf(engine, 'yu_decoy_burst').length > 0, 'le leurre éclate au contact');
  assert.ok(
    eventsOf(engine, 'arrow_shot').some((e) => e.fromDecoy),
    'la flèche de riposte part du leurre'
  );
  run(engine, 20); // la flèche rejoint la cible
  assert.equal(
    engine.p2.maxHealth - engine.p2.health,
    38,
    'la riposte à bout portant inflige 38 dégâts'
  );
});

test('Yu Renard Bas: à l’expiration, le leurre tire une dernière fois si l’adversaire est à portée', () => {
  // Adversaire à ≤ 420 px du leurre à l'expiration → riposte finale
  const engine = newFight();
  equip(engine, 3);
  engine.p2.x = 700; // leurre à ~374 : 326 px d'écart, à portée
  step1(engine, { special: true, down: true });
  run(engine, MOVES.yu_fox_down.startup + 2);
  assert.ok(engine.p1.yuDecoy);

  run(engine, C.YU_FOX_DECOY_FRAMES + 2); // personne ne frappe, personne ne touche
  assert.equal(engine.p1.yuDecoy, null, 'le leurre expire');
  assert.ok(eventsOf(engine, 'yu_decoy_burst').length > 0, 'il riposte à l’expiration (cible à portée)');
  // La flèche de riposte finale : move dédié, 38 dégâts, largeur 48, centrée sur le leurre
  const lastShot = yuArrows(engine).find((p) => p.decoyShot);
  assert.ok(lastShot, 'flèche de riposte finale en vol');
  assert.equal(lastShot.move.id, 'yu_fox_decoy_shot', 'move dédié YU_FOX_DECOY_SHOT_MOVE (hors MOVES)');
  assert.equal(lastShot.move.damage, 38, '38 dégâts normaux');
  assert.equal(lastShot.width, 48);
  assert.ok(
    Math.abs(lastShot.originX - 374) <= 1,
    'spawn centré sur le leurre, dirigé vers la cible'
  );
  assert.ok(lastShot.vx > 0, 'dirigée vers la cible (à droite du leurre)');
  run(engine, 40); // la flèche parcourt les ~326 px jusqu'à la cible
  assert.ok(engine.p2.health < engine.p2.maxHealth, 'la riposte finale touche la cible');

  // Adversaire trop loin (> 420 px) : le leurre se dissipe sans riposte
  const engine2 = newFight();
  equip(engine2, 3);
  engine2.p2.x = 1000; // leurre à ~374 : 626 px d'écart, hors de portée
  step1(engine2, { special: true, down: true });
  run(engine2, MOVES.yu_fox_down.startup + 2);
  run(engine2, C.YU_FOX_DECOY_FRAMES + 10);
  assert.equal(engine2.p1.yuDecoy, null, 'le leurre expire aussi');
  assert.equal(
    eventsOf(engine2, 'yu_decoy_burst').length,
    0,
    'hors de portée : aucune riposte à l’expiration'
  );
  assert.ok(eventsOf(engine2, 'yu_decoy_end').length > 0, 'il se dissipe simplement');
  assert.equal(engine2.p2.health, engine2.p2.maxHealth, 'aucun dégât hors de portée');
});

test('Yu Renard Haut: double fantomatique 5 s qui tire en rafale + stun 1,5 s', () => {
  const engine = newFight();
  equip(engine, 3);
  engine.events.length = 0;
  step1(engine, { special: true, up: true });
  assert.equal(moveId(engine), 'yu_fox_up');
  run(engine, MOVES.yu_fox_up.startup + 1);

  assert.ok(engine.p1.yuGhostTimer > 0, 'le double fantomatique apparaît');
  assert.ok(engine.p1.yuGhostTimer >= C.YU_FOX_GHOST_FRAMES - 6, 'il reste ~5 s');
  assert.ok(eventsOf(engine, 'yu_ghost_spawn').length > 0, 'le double est notifié');

  // Rafale : plusieurs flèches fantômes dans la durée de vie
  const before = yuArrows(engine).length;
  run(engine, 60);
  assert.ok(yuArrows(engine).length > before, 'le double tire en rafale');
  assert.equal(MOVES.yu_fox_up.hitstun, C.YU_FOX_STUN_FRAMES, 'le coup applique 1,5 s de stun');
});

test('Yu Renard Haut: flèches du double = move dédié ~16 dégâts, stun 1,5 s UNE seule fois', () => {
  assert.equal(MOVES.yu_fox_up.hitbox, null, 'plus de hitbox géante invisible sur yu_fox_up');

  // Les flèches fantômes portent le move dédié yu_fox_ghost_shot (registre
  // interne du moteur : hors MOVES, donc sans clip 3D ni entrée joueur)
  const engine = newFight();
  equip(engine, 3);
  engine.p2.x = 420; // à portée du double
  step1(engine, { special: true, up: true });
  run(engine, MOVES.yu_fox_up.startup + 1);
  let ghost = null;
  for (let i = 0; i < 60 && !ghost; i++) {
    step1(engine);
    ghost = yuArrows(engine).find((p) => p.ghostShot);
  }
  assert.ok(ghost, 'une flèche fantôme est en vol');
  assert.equal(ghost.move.id, 'yu_fox_ghost_shot', 'move dédié du double fantomatique');
  assert.ok(ghost.move.damage >= 14 && ghost.move.damage <= 18, 'vrais dégâts (~16)');
  assert.ok(ghost.move.hitstun <= 20, 'hitstun normal, pas de stun 1,5 s par flèche');

  // Le stun de 1,5 s ne s'applique qu'à la PREMIÈRE touche : jamais de stunlock infini
  let stunEvents = 0;
  let longestRun = 0;
  let currentRun = 0;
  for (let i = 0; i < 340; i++) {
    step1(engine);
    stunEvents += engine.events.filter((e) => e.type === 'yu_ghost_stun').length;
    if (engine.p2.state === STATE.HITSTUN) {
      currentRun++;
      if (currentRun > longestRun) longestRun = currentRun;
    } else {
      currentRun = 0;
    }
  }
  assert.equal(stunEvents, 1, 'le stun de 1,5 s est posé exactement une fois');
  assert.ok(longestRun <= 92, `pas de stunlock infini (plus long stun continu: ${longestRun}f)`);
});

test('Yu Renard Haut: le double fantomatique reste IMMOBILE à son point de spawn', () => {
  const engine = newFight();
  equip(engine, 3);
  step1(engine, { special: true, up: true });
  run(engine, MOVES.yu_fox_up.startup + 1);

  const ghost = engine.p1.yuGhost;
  assert.ok(ghost, 'le double est invoqué comme entité à position fixe');
  const spawnX = ghost.x;
  const spawnY = ghost.y;
  assert.equal(spawnX, 246, 'point de spawn fixe derrière Yù (300 - 54)');
  assert.equal(spawnY, C.GROUND_Y);
  assert.equal(ghost.facing, 1, 'le double mémorise son orientation');
  assert.ok(
    ghost.framesLeft >= C.YU_FOX_GHOST_FRAMES - 4 && ghost.framesLeft <= C.YU_FOX_GHOST_FRAMES - 2,
    `il vit ~5 s (framesLeft: ${ghost.framesLeft})`
  );
  assert.equal(
    engine.p1.yuGhostTimer,
    ghost.framesLeft,
    'yuGhostTimer reste synchronisé sur yuGhost.framesLeft (compatibilité)'
  );

  // Yù recule loin : le double NE SUIT PLUS Yù
  const yu0 = engine.p1.x;
  for (let i = 0; i < 60; i++) {
    engine.step({ left: true }, emptyInput());
    engine.__log.push(...engine.events);
  }
  assert.ok(
    engine.p1.x < yu0 - 40,
    `Yù a reculé pendant que le double tirait (recul: ${(yu0 - engine.p1.x).toFixed(0)} px)`
  );
  assert.ok(engine.p1.yuGhost, 'le double est toujours actif');
  assert.equal(engine.p1.yuGhost.x, spawnX, 'le double ne bouge pas (IMMOBILE)');
  assert.equal(engine.p1.yuGhost.y, spawnY);
  assert.equal(engine.p1.yuGhostTimer, engine.p1.yuGhost.framesLeft, 'sync du timer maintenue');

  // La salve part de la position FIXE du double, pas de la position courante de Yù
  const shots = engine.projectiles.filter((p) => p.ghostShot);
  assert.ok(shots.length > 0, 'le double a tiré pendant que Yù reculait');
  assert.ok(
    shots.every((p) => p.originX === spawnX && p.originY === spawnY - 96),
    'tiré depuis (f.yuGhost.x, f.yuGhost.y - 96), jamais depuis Yù'
  );

  // Le point de spawn est clampé dans l'arène
  const engine2 = newFight();
  equip(engine2, 3);
  engine2.p1.x = C.STAGE_LEFT + 10;
  step1(engine2, { special: true, up: true });
  run(engine2, MOVES.yu_fox_up.startup + 1);
  assert.ok(engine2.p1.yuGhost, 'double invoqué près du bord');
  assert.equal(
    engine2.p1.yuGhost.x,
    C.STAGE_LEFT + 40,
    'le point de spawn fixe est clampé dans les bornes de l’arène'
  );
});

// ===========================================================================
// SUPER — Pluie des 4 Masques
// ===========================================================================

test('Yu Super: flash + invincibilité, 4 vagues successives, Yu garde le contrôle', () => {
  const engine = newFight();
  engine.p1.meter = C.MAX_METER;
  step1(engine, { super: true });

  assert.equal(moveId(engine), 'yu_super_four_masks');
  assert.ok(engine.p1.meter < C.MAX_METER, 'la jauge est consommée');
  assert.ok(engine.superFlashFrames > 0, 'le flash de démarrage est lancé');

  // Invincibilité au démarrage, pendant que Yu tire sa flèche vers le ciel
  let invulnDuringStartup = false;
  for (let i = 0; i < 40; i++) {
    step1(engine, emptyInput());
    if (engine.p1.invulnFrames > 0) invulnDuringStartup = true;
  }
  assert.ok(invulnDuringStartup, 'Yu est invincible pendant la flèche vers le ciel');
  assert.ok(engine.p1.yuSuperTimer > 0, 'la pluie des 4 masques est active');
  assert.ok(engine.p1.yuSuperTimer <= C.YU_SUPER_DURATION_FRAMES, '4,5 s maximum');

  // Les 4 vagues tombent dans l'ordre Renard → Loup → Aigle → Ours.
  // Les vagues touchent désormais l'adversaire immobile : le hitstop des
  // impacts fige l'horloge, on avance donc jusqu'au bout de la pluie.
  for (let i = 0; i < 900 && engine.p1.yuSuperTimer > 0; i++) step1(engine);
  const waves = [];
  for (const ev of eventsOf(engine, 'yu_super_wave')) {
    if (!waves.includes(ev.mask)) waves.push(ev.mask);
  }
  assert.deepEqual(waves, ['fox', 'wolf', 'eagle', 'bear'], `ordre des vagues: ${waves.join(' → ')}`);
  assert.equal(engine.p1.yuSuperTimer, 0, 'la pluie se termine après ~4,5 s');
  assert.ok(
    yuArrows(engine).length > 0 || sawArrow(engine, 'arrow_super_wave'),
    'les vagues ont bien tiré des flèches'
  );

  // Yu conserve ses mouvements et attaques normales pendant le super
  const engine2 = newFight();
  engine2.p1.meter = C.MAX_METER;
  step1(engine2, { super: true });
  run(engine2, 60);
  assert.ok(engine2.p1.yuSuperTimer > 0, 'la pluie est encore active');
  step1(engine2, { attackA: true });
  assert.equal(moveId(engine2), 'yu_neutral_1', 'Yu attaque normalement pendant la pluie');
});

test('Yu Super: vagues densifiées — 2 flèches par tick pour Renard/Loup/Ours, Aigle raisonnable', () => {
  // Frame data des vagues : Renard/Loup/Ours denses, Aigle guidé donc raisonnable
  assert.deepEqual(
    C.YU_SUPER_WAVES.map((w) => ({ mask: w.mask, every: w.every, shots: w.shots })),
    [
      { mask: 'fox', every: 4, shots: 2 },
      { mask: 'wolf', every: 3, shots: 2 },
      { mask: 'eagle', every: 8, shots: 1 },
      { mask: 'bear', every: 5, shots: 2 },
    ]
  );
  assert.equal(C.YU_SUPER_WAVES[0].illusion, true, 'la vague Renard garde 1 illusion par tick');

  // Densité réelle en vol : on épluche la pluie flèche par flèche (ids uniques)
  const engine = newFight();
  engine.p1.meter = C.MAX_METER;
  engine.p2.x = 760;
  step1(engine, { super: true });
  const seen = { real: new Set(), ill: new Set() };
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
      engine.p1.yuSuperTimer === 0 &&
      engine.projectiles.every((p) => p.kind !== 'arrow_super_wave')
    ) {
      break;
    }
  }
  const ofMask = (set, mask) => [...set].filter((id) => id.includes(`_wave_${mask}`)).length;
  // Renard : 13 ticks × 2 réelles + 1 illusion par tick
  assert.equal(ofMask(seen.real, 'fox'), 26, '2 flèches réelles par tick Renard');
  assert.equal(ofMask(seen.ill, 'fox'), 13, '1 illusion par tick Renard');
  // Loup : 16 ticks × 2 perce-garde
  assert.equal(ofMask(seen.real, 'wolf'), 32, '2 flèches perce-garde par tick Loup');
  // Aigle : 6 ticks × 1 guidée (raisonnable : elles suivent déjà la cible)
  assert.equal(ofMask(seen.real, 'eagle'), 6, '1 flèche guidée par tick Aigle');
  // Ours : 8 ticks × 2 lourdes
  assert.equal(ofMask(seen.real, 'bear'), 16, '2 flèches lourdes par tick Ours');
});

test('Yu Super: un adversaire immobile qui ne bloque pas est franchement touché', () => {
  const engine = newFight();
  engine.p1.meter = C.MAX_METER;
  engine.p2.x = 760; // cible immobile, aucune entrée : elle ne bouge pas, ne bloque pas
  const hp0 = engine.p2.health;
  step1(engine, { super: true });
  let sawWave = false;
  for (let i = 0; i < 900; i++) {
    step1(engine, emptyInput());
    if (engine.projectiles.some((p) => p.kind === 'arrow_super_wave')) sawWave = true;
    if (sawWave && engine.p1.yuSuperTimer === 0 && engine.projectiles.length === 0) break;
  }
  const dmg = hp0 - engine.p2.health;
  assert.ok(
    dmg >= 200,
    `l'adversaire immobile mange franchement les vagues (${dmg} dégâts)`
  );
  const hits = eventsOf(engine, 'hit').filter((e) => e.attackerId === engine.p1.id);
  assert.ok(hits.length >= 8, `plusieurs hits réels (${hits.length})`);
  // Les flèches Loup du Super restent perce-garde et touchent
  assert.ok(
    hits.some((e) => e.moveId === 'yu_super_wave_wolf'),
    'les vagues Loup touchent (unblockable)'
  );
});

test('Yu Super: les vagues visent une bande déterministe autour de la cible (sans Math.random)', () => {
  // Source du moteur : aucun Math.random dans le code de la simulation
  // (les commentaires sont ignorés, le bannisse porte sur le code exécutable)
  const engineSrc = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'src', 'engine.js'),
    'utf8'
  );
  const codeOnly = engineSrc
    .replace(/\/\*[\s\S]*?\*\//g, '') // commentaires de bloc
    .replace(/\/\/[^\n]*/g, ''); // commentaires de ligne
  assert.ok(!/Math\.random/.test(codeOnly), 'engine.js ne contient aucun Math.random');

  // La 1re flèche visée de chaque vague tombe pile sur la cible (offset 0 du
  // motif déterministe) : on compare chaque flèche à la position de la cible
  // au moment où on l'observe — à son spawn, l'offset 0 vise exactement la cible.
  const engine = newFight();
  engine.p1.meter = C.MAX_METER;
  engine.p2.x = 760;
  step1(engine, { super: true });
  const aimed = [];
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
    if (sawWave && engine.p1.yuSuperTimer === 0) break;
  }
  assert.ok(
    aimed.includes('fox') && aimed.includes('wolf') && aimed.includes('bear'),
    `les vagues Renard/Loup/Ours tombent sur la cible dès leur 1er tick (vus: ${[...new Set(aimed)].join(', ')})`
  );
});

test('Yu Super: les Spéciaux restent disponibles pendant la Pluie des 4 Masques (4,5 s)', () => {
  const engine = newFight();
  equip(engine, 2); // Aigle
  engine.p1.meter = C.MAX_METER;
  step1(engine, { super: true });
  run(engine, 60); // la pluie tourne : des arrow_super_wave sont en vol
  assert.ok(engine.p1.yuSuperTimer > 0, 'la pluie est active');
  assert.ok(engine.projectiles.length > 0, 'des vagues sont en vol');

  step1(engine, { special: true }); // flèche guidée pendant le Super
  assert.equal(moveId(engine), 'yu_eagle_neutral', 'le Spécial part même avec des flèches en vol');

  // Et le gatling neutre 1 -> 2 -> 3 s'enchaîne librement, flèches cumulées
  const engine2 = newFight();
  const chain = [];
  for (let i = 0; i < 90; i++) {
    step1(engine2, i % 2 === 0 ? { attackA: true } : {});
    const id = moveId(engine2);
    if (id && chain[chain.length - 1] !== id) chain.push(id);
  }
  assert.deepEqual(
    chain.slice(0, 3),
    ['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3'],
    `chaîne jouée: ${chain.join(' → ')}`
  );
});

// ===========================================================================
// Rollback / réseau
// ===========================================================================

test('Yu: saveState/loadState préserve masques, recharge, entités et super', () => {
  const engine = newFight();
  equip(engine, 2);
  engine.p1.yuMaskTimer = 210;
  engine.p1.yuMaskBroken[1] = true;
  engine.p1.yuHeavyCharge = 123;
  engine.p1.yuSuperTimer = 88;
  engine.p1.yuGhostTimer = 44;
  engine.p1.yuGhostShot = 7;
  engine.p1.yuGhostStunUsed = true;
  // Double fantomatique IMMOBILE : l'entité (position fixe incluse) est snapshottée
  engine.p1.yuGhost = { x: 246, y: C.GROUND_Y, facing: 1, framesLeft: 44, shotIn: 7 };
  // Marque de l'Œil de l'Aigle : snapshottée pour le rollback
  engine.p1.yuEagleMark = { x: 555, y: C.GROUND_Y, framesLeft: 47, shots: 3 };
  engine.p1.yuDecoy = { x: 420, y: C.GROUND_Y, framesLeft: 100, facing: -1 };
  engine.p1.yuClone = { x: 380, y: C.GROUND_Y, framesLeft: 12, shotIn: 4 };
  engine.p1.yuPassThrough = 9;
  engine.p1.yuWheelHover = 3;

  const snap = engine.saveState();

  engine.p1.yuMask = -1;
  engine.p1.yuMaskTimer = 0;
  engine.p1.yuMaskBroken = [false, false, false, false];
  engine.p1.yuHeavyCharge = 0;
  engine.p1.yuSuperTimer = 0;
  engine.p1.yuGhostTimer = 0;
  engine.p1.yuGhostShot = 0;
  engine.p1.yuGhostStunUsed = false;
  engine.p1.yuGhost = null;
  engine.p1.yuEagleMark = null;
  engine.p1.yuDecoy = null;
  engine.p1.yuClone = null;
  engine.p1.yuPassThrough = 0;
  engine.p1.yuWheelHover = -1;

  engine.loadState(snap);

  assert.equal(engine.p1.yuMask, 2);
  assert.equal(engine.p1.yuMaskTimer, 210);
  assert.equal(engine.p1.yuMaskBroken[1], true);
  assert.equal(engine.p1.yuHeavyCharge, 123);
  assert.equal(engine.p1.yuSuperTimer, 88);
  assert.equal(engine.p1.yuGhostTimer, 44);
  assert.equal(engine.p1.yuGhostShot, 7);
  assert.equal(engine.p1.yuGhostStunUsed, true, 'le flag de stun unique survit au rollback');
  assert.deepEqual(
    engine.p1.yuGhost,
    { x: 246, y: C.GROUND_Y, facing: 1, framesLeft: 44, shotIn: 7 },
    'le double fantomatique IMMOBILE survit au rollback (position fixe incluse)'
  );
  assert.deepEqual(
    engine.p1.yuEagleMark,
    { x: 555, y: C.GROUND_Y, framesLeft: 47, shots: 3 },
    'la marque de l’Œil de l’Aigle survit au rollback'
  );
  assert.deepEqual(
    engine.p1.yuDecoy,
    { x: 420, y: C.GROUND_Y, framesLeft: 100, facing: -1 },
    'le leurre survit au rollback avec son orientation'
  );
  assert.deepEqual(engine.p1.yuClone, { x: 380, y: C.GROUND_Y, framesLeft: 12, shotIn: 4 });
  assert.equal(engine.p1.yuPassThrough, 9);
  assert.equal(engine.p1.yuWheelHover, 3);
});

test('Yu: rollback d’une partie en cours — la marque Aigle et le double restent cohérents', () => {
  // Œil de l'Aigle en vol : snapshot → 10 frames → restore → la marque reprend
  // exactement son compte à rebours et frappe au même endroit
  const engine = newFight();
  equip(engine, 2);
  engine.p2.x = 620;
  step1(engine, { special: true, down: true });
  run(engine, MOVES.yu_eagle_down.startup + 1);
  assert.ok(engine.p1.yuEagleMark);

  const snap = engine.saveState();
  const markLeft = engine.p1.yuEagleMark.framesLeft;
  run(engine, 10);
  assert.ok(engine.p1.yuEagleMark.framesLeft <= markLeft - 10, 'le compte à rebours a avancé');
  engine.loadState(snap);
  assert.equal(engine.p1.yuEagleMark.framesLeft, markLeft, 'restauré au compte exact');
  assert.equal(engine.p1.yuEagleMark.x, 620, 'au même endroit');

  // Double fantomatique : snapshot → Yù recule → restore → le double est
  // toujours à sa position fixe d’origine
  const engine2 = newFight();
  equip(engine2, 3);
  step1(engine2, { special: true, up: true });
  run(engine2, MOVES.yu_fox_up.startup + 1);
  const ghostSnap = engine2.saveState();
  run(engine2, 30, { left: true });
  assert.ok(engine2.p1.x < 300, 'Yù a reculé');
  engine2.loadState(ghostSnap);
  assert.equal(engine2.p1.yuGhost.x, 246, 'le double restauré reste au point de spawn fixe');
  assert.equal(engine2.p1.x, 300, 'Yù est restauré à sa position');
  assert.equal(engine2.p1.yuGhostTimer, engine2.p1.yuGhost.framesLeft, 'timer synchronisé après restore');
});

test('Yu: la simulation reste déterministe (aucun Math.random dans les vagues du super)', () => {
  const build = () => {
    const engine = newFight();
    engine.p1.meter = C.MAX_METER;
    return engine;
  };
  const a = build();
  const b = build();
  a.step({ super: true }, emptyInput());
  b.step({ super: true }, emptyInput());
  const sig = (engine) => {
    run(engine, 200);
    return yuArrows(engine)
      .map((p) => `${p.kind}:${Math.round(p.x)}:${Math.round(p.y)}`)
      .join('|');
  };
  assert.equal(sig(a), sig(b), 'deux exécutions identiques produisent les mêmes flèches');
});
