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

test('Yu Aigle Bas: flèche en cloche qui retombe en arc', () => {
  const engine = newFight();
  equip(engine, 2);
  step1(engine, { special: true, down: true });
  assert.equal(moveId(engine), 'yu_eagle_down');
  run(engine, MOVES.yu_eagle_down.startup + 2);
  const lob = yuArrows(engine).find((p) => p.kind === 'arrow_arc');
  assert.ok(lob, 'flèche en cloche');
  assert.ok(lob.vy < 0, 'elle part vers le haut');
  assert.ok(lob.gravity > 0, 'puis retombe en arc');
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

// ===========================================================================
// MASQUE RENARD (orange) — vitesse, illusions, mix-up, stun
// ===========================================================================

test('Yu Renard Neutre: tir mirage = 1 vraie flèche + 2 illusions à deux hauteurs', () => {
  const engine = newFight();
  equip(engine, 3);
  step1(engine, { special: true });
  assert.equal(moveId(engine), 'yu_fox_neutral');
  run(engine, MOVES.yu_fox_neutral.startup + 2);

  const mirage = yuArrows(engine).filter((p) => p.kind === 'arrow_mirage');
  const real = mirage.filter((p) => !p.isIllusion);
  const illusions = mirage.filter((p) => p.isIllusion);
  assert.equal(real.length, 1, 'une seule vraie flèche');
  assert.equal(illusions.length, 2, 'deux fausses flèches');
  const ys = new Set(mirage.map((p) => Math.round(p.originY)));
  assert.ok(ys.size >= 3, 'les 3 flèches arrivent à trois hauteurs différentes');
});

test('Yu Renard Neutre: la vraie flèche du mirage change de hauteur (mix-up déterministe)', () => {
  // La VRAIE flèche tourne entre haut (-142), milieu (-92) et bas (-48) selon
  // la frame de tir : vrai mix-up lisible, déterministe (rollback-safe)
  const heights = new Set();
  for (let k = 0; k < 6; k++) {
    const engine = newFight();
    equip(engine, 3);
    run(engine, k); // décale la frame de tir
    step1(engine, { special: true });
    run(engine, MOVES.yu_fox_neutral.startup + 1);
    for (const p of yuArrows(engine)) {
      if (p.kind === 'arrow_mirage' && !p.isIllusion) heights.add(Math.round(p.originY));
    }
  }
  assert.ok(heights.size >= 2, `la vraie flèche doit varier de hauteur (vu: ${[...heights].join(', ')})`);
  for (const y of heights) {
    const rel = y - C.GROUND_Y; // hauteur relative au sol : -142 / -92 / -48
    assert.ok(
      Math.abs(rel + 142) <= 1 || Math.abs(rel + 92) <= 1 || Math.abs(rel + 48) <= 1,
      `hauteur ${rel} hors des 3 hauteurs de la spec`
    );
  }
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

test('Yu Renard Bas: clone leurre immobile ~3 s qui riposte s’il est frappé', () => {
  const engine = newFight();
  equip(engine, 3);
  step1(engine, { special: true, down: true });
  assert.equal(moveId(engine), 'yu_fox_down');
  run(engine, MOVES.yu_fox_down.startup + 2);

  assert.ok(engine.p1.yuDecoy, 'un leurre est posé devant Yu');
  assert.ok(engine.p1.yuDecoy.framesLeft >= C.YU_FOX_DECOY_FRAMES - 5, 'le leurre tient ~3 s');
  assert.equal(
    engine.projectiles.filter((p) => p.ownerId === engine.p1.id).length,
    0,
    'poser le leurre ne tire AUCUNE flèche immédiate'
  );

  // L'adversaire vient frapper le leurre : il disparaît en tirant à bout portant
  engine.p1.yuDecoy.x = engine.p2.x - 40;
  engine.p2.facing = -1;
  for (let i = 0; i < 40 && engine.p1.yuDecoy; i++) {
    engine.step(emptyInput(), { attackA: true });
    engine.__log.push(...engine.events);
  }
  assert.equal(engine.p1.yuDecoy, null, 'le leurre disparaît quand il est frappé');
  assert.ok(eventsOf(engine, 'yu_decoy_burst').length > 0, 'le leurre riposte');
  // À bout portant, la flèche de riposte touche l'agresseur dans la même frame :
  // la trace durable est l'événement de tir du clone + les dégâts sur l'agresseur
  assert.ok(
    eventsOf(engine, 'arrow_shot').some((e) => e.fromClone),
    'le leurre a bien tiré sa flèche de riposte'
  );
  assert.ok(engine.p2.health < engine.p2.maxHealth, 'la riposte touche à bout portant');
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

  // Les 4 vagues tombent dans l'ordre Renard → Loup → Aigle → Ours
  run(engine, C.YU_SUPER_DURATION_FRAMES + 30);
  const waves = [];
  for (const ev of eventsOf(engine, 'yu_super_wave')) {
    if (!waves.includes(ev.mask)) waves.push(ev.mask);
  }
  assert.deepEqual(waves, ['fox', 'wolf', 'eagle', 'bear'], `ordre des vagues: ${waves.join(' → ')}`);
  assert.equal(engine.p1.yuSuperTimer, 0, 'la pluie se termine après ~4,5 s');
  assert.ok(yuArrows(engine).length > 0, 'les vagues ont bien tiré des flèches');

  // Yu conserve ses mouvements et attaques normales pendant le super
  const engine2 = newFight();
  engine2.p1.meter = C.MAX_METER;
  step1(engine2, { super: true });
  run(engine2, 60);
  assert.ok(engine2.p1.yuSuperTimer > 0, 'la pluie est encore active');
  step1(engine2, { attackA: true });
  assert.equal(moveId(engine2), 'yu_neutral_1', 'Yu attaque normalement pendant la pluie');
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
  engine.p1.yuDecoy = { x: 420, y: C.GROUND_Y, framesLeft: 100 };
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
  assert.deepEqual(engine.p1.yuDecoy, { x: 420, y: C.GROUND_Y, framesLeft: 100 });
  assert.deepEqual(engine.p1.yuClone, { x: 380, y: C.GROUND_Y, framesLeft: 12, shotIn: 4 });
  assert.equal(engine.p1.yuPassThrough, 9);
  assert.equal(engine.p1.yuWheelHover, 3);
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
