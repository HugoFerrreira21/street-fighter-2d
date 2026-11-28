'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../src/constants');
const MOVES = require('../src/moves');
const { FightEngine, emptyInput } = require('../src/engine');
const { FighterAI } = require('../src/ai');

const { STATE, PHASE } = C;

/** Avance le moteur jusqu'a la phase FIGHT. */
function skipIntro(engine) {
  for (let i = 0; i < C.INTRO_FRAMES + 2; i++) {
    if (engine.phase === PHASE.FIGHT) break;
    engine.step(emptyInput(), emptyInput());
  }
  assert.equal(engine.phase, PHASE.FIGHT, 'Le moteur doit etre en phase FIGHT');
}

/** Avance de N frames avec les inputs donnes (en ignorant le hitstop si demande). */
function stepFrames(engine, count, in1 = {}, in2 = {}) {
  const allEvents = [];
  for (let i = 0; i < count; i++) {
    const ev = engine.step(in1, in2);
    allEvents.push(...ev);
  }
  return allEvents;
}

test('1. Cycle de match : INTRO -> FIGHT -> KO -> ROUND 2 -> MATCH_END (BO3)', () => {
  const engine = new FightEngine();
  assert.equal(engine.phase, PHASE.INTRO);
  assert.equal(engine.roundNumber, 1);

  skipIntro(engine);

  // Round 1 : P1 met P2 KO
  engine.p1.x = 400;
  engine.p2.x = 465;
  engine.p2.health = 20;

  engine.step({ light: true }, {});
  stepFrames(engine, 12);
  assert.equal(engine.phase, PHASE.KO);
  assert.equal(engine.roundWinnerId, 'p1');

  // Attendre la fin du KO puis la transition vers Round 2
  stepFrames(engine, C.KO_FRAMES + C.ROUND_END_FRAMES + 5);
  assert.equal(engine.p1.roundsWon, 1);
  assert.equal(engine.roundNumber, 2);
  assert.equal(engine.p2.health, C.MAX_HEALTH);

  // Round 2 : P1 gagne encore -> MATCH_END
  skipIntro(engine);
  engine.p1.x = 400;
  engine.p2.x = 465;
  engine.p2.health = 20;
  engine.step({ light: true }, {});
  stepFrames(engine, 15 + C.KO_FRAMES);

  assert.equal(engine.phase, PHASE.MATCH_END);
  assert.equal(engine.winnerId, 'p1');
  assert.equal(engine.p1.roundsWon, 2);
});

test('2. Deplacement, limites de stage et collision Pushbox', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  // Limite gauche
  engine.p1.x = C.STAGE_LEFT + 5;
  stepFrames(engine, 20, { left: true }, {});
  assert.equal(engine.p1.x, C.STAGE_LEFT);

  // Collision Pushbox : P1 marche vers P2, ils ne doivent pas se traverser
  engine.p1.x = 400;
  engine.p2.x = 460;
  stepFrames(engine, 30, { right: true }, {});
  assert.ok(
    engine.p2.x - engine.p1.x >= C.PUSHBOX_WIDTH - 2,
    `Les combattants ne doivent pas se traverser (ecart=${engine.p2.x - engine.p1.x})`
  );
});

test('3. Auto-facing apres un saut par-dessus l adversaire (cross-up)', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  engine.p1.x = 450;
  engine.p2.x = 500;
  assert.equal(engine.p1.facing, 1);
  assert.equal(engine.p2.facing, -1);

  // P1 saute vers la droite par-dessus P2
  engine.step({ up: true, right: true }, {});
  stepFrames(engine, 50, {}, {});

  assert.ok(engine.p1.x > engine.p2.x, 'P1 doit avoir atterri a droite de P2');
  assert.equal(engine.p1.facing, -1, 'P1 doit se retourner vers P2');
  assert.equal(engine.p2.facing, 1, 'P2 doit se retourner vers P1');
});

test('4. Coup normal (Jab) : degats, hitstun, hitstop et recul', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  engine.p1.x = 400;
  engine.p2.x = 465;

  const events = [];
  events.push(...engine.step({ light: true }, {}));
  events.push(...stepFrames(engine, 10));

  const hitEvent = events.find((e) => e.type === 'hit');
  assert.ok(hitEvent, 'Un evenement hit doit etre emis');
  assert.equal(engine.p2.health, C.MAX_HEALTH - MOVES.stand_light.damage);
  assert.equal(engine.p2.state, STATE.HITSTUN);
  assert.ok(engine.p2.x > 465, 'P2 doit etre repousse');
});

test('5. Garde haute vs coups Mid et Low (regles Street Fighter)', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  // 5a. Garde debout (Arriere = right pour P2) bloque un coup Mid (Jab)
  engine.p1.x = 400;
  engine.p2.x = 465;
  const evBlock = [];
  evBlock.push(...engine.step({ light: true }, { right: true }));
  evBlock.push(...stepFrames(engine, 10, {}, { right: true }));

  assert.ok(evBlock.some((e) => e.type === 'block'), 'Le Jab doit etre bloque debout');
  assert.equal(engine.p2.health, C.MAX_HEALTH, 'Aucun degat sur un normal bloque');

  // 5b. Garde debout NE bloque PAS un coup Low (Balayette)
  const engine2 = new FightEngine();
  skipIntro(engine2);
  engine2.p1.x = 400;
  engine2.p2.x = 470;
  const evLow = [];
  evLow.push(...engine2.step({ down: true, heavy: true }, { right: true }));
  evLow.push(...stepFrames(engine2, 16, { down: true }, { right: true }));

  assert.ok(evLow.some((e) => e.type === 'hit'), 'La balayette doit toucher une garde debout');
  assert.equal(engine2.p2.state, STATE.KNOCKDOWN, 'La balayette doit provoquer un knockdown');

  // 5c. Garde basse (Bas + Arriere) bloque la Balayette
  const engine3 = new FightEngine();
  skipIntro(engine3);
  engine3.p1.x = 400;
  engine3.p2.x = 470;
  const evCrouchBlock = [];
  evCrouchBlock.push(...engine3.step({ down: true, heavy: true }, { down: true, right: true }));
  evCrouchBlock.push(...stepFrames(engine3, 16, { down: true }, { down: true, right: true }));

  assert.ok(evCrouchBlock.some((e) => e.type === 'block'), 'La garde basse doit bloquer la balayette');
  assert.equal(engine3.p2.health, C.MAX_HEALTH);
});

test('6. Overhead aerien (Jump Heavy) bat la garde basse', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  engine.p1.x = 340;
  engine.p2.x = 490;

  // P1 saute vers P2 puis attaque en descendant pendant que P2 garde bas
  engine.step({ up: true, right: true }, { down: true, right: true });
  stepFrames(engine, 20, {}, { down: true, right: true });
  const events = [];
  events.push(...engine.step({ heavy: true }, { down: true, right: true }));
  events.push(...stepFrames(engine, 20, {}, { down: true, right: true }));

  assert.ok(events.some((e) => e.type === 'hit'), 'Le coup saute (high) doit toucher la garde basse');
  assert.ok(engine.p2.health < C.MAX_HEALTH);
});

test('7. Hadouken : projectile, degats de gratte (chip), motion quart-de-cercle et clash', () => {
  // 7a. Lancement par motion classique ↓ ↘ → + J
  const engine = new FightEngine();
  skipIntro(engine);

  engine.step({ down: true }, {});
  engine.step({ down: true, right: true }, {});
  engine.step({ right: true, light: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'special_fireball');

  // Attendre le spawn du projectile puis son impact sur P2 en garde (chip damage)
  const ev = stepFrames(engine, 110, {}, { right: true });
  assert.ok(ev.some((e) => e.type === 'fireball'), 'Le projectile doit apparaitre');
  assert.ok(ev.some((e) => e.type === 'block'), 'P2 doit bloquer le Hadouken');
  assert.equal(engine.p2.health, C.MAX_HEALTH - MOVES.special_fireball.chipDamage);

  // 7b. Clash entre deux Hadoukens adverses
  const engineClash = new FightEngine();
  skipIntro(engineClash);
  engineClash.step({ special: true }, { special: true });
  const clashEvents = stepFrames(engineClash, 45);
  assert.ok(clashEvents.some((e) => e.type === 'clash'), 'Deux Hadoukens doivent s annuler en clash');
  assert.equal(engineClash.projectiles.length, 0);
});

test('8. Shoryuken : invulnerabilite au demarrage et knockdown', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  engine.p1.x = 400;
  engine.p2.x = 455;

  engine.step({ up: true, special: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'special_uppercut');
  assert.ok(engine.p1.invulnFrames > 0, 'Shoryuken doit donner des frames d invulnerabilite');

  stepFrames(engine, 20);
  assert.equal(engine.p2.state, STATE.KNOCKDOWN);
  assert.equal(engine.p2.health, C.MAX_HEALTH - MOVES.special_uppercut.damage);
});

test('9. Cancel 2-in-1 (Jab -> Hadouken) et combo scaling', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  engine.p1.x = 400;
  engine.p2.x = 465;

  // Lancer Jab
  engine.step({ light: true }, {});
  // Avancer jusqu'a ce que le Jab touche (startup = 4)
  stepFrames(engine, 4);
  assert.equal(engine.p1.moveConnected, true, 'Le Jab doit avoir touche');

  // Passer le hitstop puis cancel immediat en Hadouken
  stepFrames(engine, MOVES.stand_light.hitstop);
  engine.step({ special: true }, {});
  assert.equal(
    engine.p1.currentMove && engine.p1.currentMove.id,
    'special_fireball',
    'Le Jab doit pouvoir etre cancel en Hadouken'
  );
});

test('10. Super Art : necessite 100% de jauge, consomme la jauge et bat un Hadouken normal', () => {
  const engine = new FightEngine();
  skipIntro(engine);

  // Sans jauge, Super ne se declenche pas
  engine.p1.meter = 50;
  engine.step({ super: true }, {});
  assert.equal(engine.p1.currentMove, null);

  // Relacher la touche avant de reappuyer
  engine.step({}, {});

  // Avec 100 de jauge, Super se declenche
  engine.p1.meter = 100;
  const ev = engine.step({ super: true }, { special: true });
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'super_beam');
  assert.equal(engine.p1.meter, 0);
  assert.ok(ev.some((e) => e.type === 'super_flash'));

  // Le Super projectile (3 hits) traverse le Hadouken normal de P2 (1 hit) et touche P2
  const after = stepFrames(engine, 90);
  assert.ok(after.some((e) => e.type === 'hit' && e.attackerId === 'p1'));
  assert.ok(engine.p2.health < C.MAX_HEALTH);
});

test('11. Determinisme de la simulation (requis pour le PvP reseau Phase 2)', () => {
  const e1 = new FightEngine();
  const e2 = new FightEngine();

  const script = [
    [{ right: true }, { left: true }],
    [{ right: true, light: true }, { left: true }],
    [{ down: true, heavy: true }, { right: true }],
    [{ special: true }, { up: true, left: true }],
    [{ up: true, special: true }, { heavy: true }],
  ];

  for (let frame = 0; frame < 300; frame++) {
    const pair = script[Math.floor(frame / 15) % script.length];
    e1.step(pair[0], pair[1]);
    e2.step(pair[0], pair[1]);
  }

  assert.equal(e1.frame, e2.frame);
  assert.equal(e1.p1.x, e2.p1.x);
  assert.equal(e1.p1.y, e2.p1.y);
  assert.equal(e1.p1.health, e2.p1.health);
  assert.equal(e1.p2.x, e2.p2.x);
  assert.equal(e1.p2.health, e2.p2.health);
  assert.equal(e1.p1.state, e2.p1.state);
  assert.equal(e1.p2.state, e2.p2.state);
});

test('12. IA PvE : fonctionne sans erreur sur les 3 difficultes', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const engine = new FightEngine();
    const ai1 = new FighterAI('p1', diff);
    const ai2 = new FighterAI('p2', diff);

    for (let i = 0; i < 600; i++) {
      const in1 = ai1.getInput(engine);
      const in2 = ai2.getInput(engine);
      engine.step(in1, in2);
    }

    assert.ok(engine.p1.health >= 0 && engine.p1.health <= C.MAX_HEALTH);
    assert.ok(engine.p2.health >= 0 && engine.p2.health <= C.MAX_HEALTH);
  }
});

// =========================================================
// TESTS SPECIFIQUES SONYA (LOVE SONG — 4 NORMAUX GATLING + 4 SPECIAUX + SUPER 5s)
// =========================================================

test('13. Sonya : stats Whip Zoner (900 PV, vitesse) et Mic Throw (Cote) longue portee', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  assert.equal(engine.p1.maxHealth, 900);
  assert.equal(engine.p1.health, 900);
  assert.ok(engine.p1.walkForwardSpeed > engine.p2.walkForwardSpeed, 'Sonya doit etre plus rapide');

  // A 150px de distance, le Mic Throw 1 (Cote + Attaque) de Sonya touche
  engine.p1.x = 350;
  engine.p2.x = 500;
  const ev = [];
  ev.push(...engine.step({ right: true, attackA: true }, {}));
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_side_1');
  ev.push(...stepFrames(engine, 14));

  assert.ok(ev.some((e) => e.type === 'hit'), 'Mic Throw 1 doit toucher a mi-distance (150px)');
  assert.equal(engine.p2.health, engine.p2.maxHealth - MOVES.sonya_side_1.damage);
});

test('14. Sonya Gatling 3 coups max : chaine libre Neutre 1 -> Cote 2 -> Bas 3 (bloque au 4e)', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 400;
  engine.p2.x = 465;

  // Coup 1 : Normal Neutre (Mic Punch 1)
  engine.step({ attackA: true }, {});
  assert.equal(engine.p1.currentMove.id, 'sonya_neutral_1');
  assert.equal(engine.p1.gatlingChain, 1);

  // Avancer jusqu'a l'impact + passer le hitstop
  stepFrames(engine, MOVES.sonya_neutral_1.startup + MOVES.sonya_neutral_1.hitstop + 1);
  assert.equal(engine.p1.moveConnected, true);

  // Coup 2 : enchainement libre sur Normal Cote (Mic Throw 2)
  engine.step({ right: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove.id, 'sonya_side_2');
  assert.equal(engine.p1.gatlingChain, 2);

  stepFrames(engine, MOVES.sonya_side_2.startup + MOVES.sonya_side_2.hitstop + 1);

  // Coup 3 : enchainement libre sur Normal Bas (Whip Takedown 3)
  engine.step({ down: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove.id, 'sonya_down_3');
  assert.equal(engine.p1.gatlingChain, 3);

  stepFrames(engine, MOVES.sonya_down_3.startup + MOVES.sonya_down_3.hitstop + 1);
  assert.equal(engine.p2.state, STATE.KNOCKDOWN, 'Whip Takedown 3 doit faire tomber l adversaire');

  // Tentative d'un 4e normal en plein recovery : doit etre bloquee (3 coups max)
  engine.step({ attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_down_3');
});

test('15. Sonya Z = Direction Haut au sol (sans sauter) -> Arc Whip + Espace = Saut', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  // Maintenir Z (up + noUpJump) sans cliquer ne doit PAS faire sauter Sonya
  stepFrames(engine, 5, { up: true, noUpJump: true }, {});
  assert.equal(engine.p1.grounded, true, 'Z seul avec noUpJump ne doit pas declencher de saut');

  // Z + Clic Gauche -> Normal Haut (Arc Whip 1)
  engine.step({ up: true, noUpJump: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_up_1');
  assert.equal(engine.p1.grounded, true);

  // Attendre fin puis Espace (jump: true) -> Saut !
  stepFrames(engine, 25);
  engine.step({ jump: true, noUpJump: true }, {});
  assert.equal(engine.p1.grounded, false, 'Espace (jump: true) doit declencher le saut');
});

test('16. Sonya Special Neutre (Heart Lasso) : attrape a distance et attire l adversaire', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 300;
  engine.p2.x = 480; // 180px d'ecart

  engine.step({ special: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_special_lasso');

  const ev = stepFrames(engine, 22);
  assert.ok(ev.some((e) => e.type === 'lasso_pull'), 'Heart Lasso (Special Neutre) doit declencher lasso_pull');
  assert.ok(engine.p2.x < 420, `P2 doit avoir ete attire vers Sonya (x=${engine.p2.x})`);
  assert.ok(engine.p2.wrappedFrames > 0, 'P2 doit afficher le lasso enroule');
});

test('17. Sonya Special Cote (Vocal Wave) : 3 mini-hits rapides + petit stun', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 340;
  engine.p2.x = 470; // 130px dans le cone de 180px

  engine.step({ right: true, special: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_special_vocal_wave');

  const ev = stepFrames(engine, 38);
  const hits = ev.filter((e) => e.type === 'hit' && e.attackerId === 'p1');
  assert.equal(hits.length, 3, 'Vocal Wave doit infliger exactement 3 mini-hits');
  assert.ok(engine.p2.health < engine.p2.maxHealth, 'Vocal Wave doit infliger des degats');
});

test('18. Sonya Special Bas (Nuage Rose 5s) : incantation 0.2s interruptible + invisibilite totale + IA aveugle', () => {
  // 18a. Si Sonya est frappee pendant les 0.2s (12 frames) d'incantation, le nuage est annule !
  const eInterrupt = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(eInterrupt);
  eInterrupt.p1.x = 400;
  eInterrupt.p2.x = 460;

  eInterrupt.step({ down: true, special: true }, { light: true });
  assert.equal(eInterrupt.p1.currentMove.id, 'sonya_special_pink_cloud');
  stepFrames(eInterrupt, 15);
  assert.equal(eInterrupt.pinkClouds.length, 0, 'Etre touche pendant les 0.2s doit bloquer le Nuage Rose');

  // 18b. Sans interruption, le nuage apparait apres 12f, dure 5s (300f) et rend les 2 combattants invisibles
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);
  engine.p1.x = 300;
  engine.p2.x = 580;

  engine.step({ down: true, special: true }, {});
  const ev = stepFrames(engine, 14);
  assert.ok(ev.some((e) => e.type === 'pink_cloud_spawn'), 'Le Nuage Rose doit apparaitre apres 0.2s');
  assert.equal(engine.pinkClouds.length, 1);
  assert.equal(engine.isFighterInPinkCloud(engine.p1), true, 'Sonya doit etre invisible dans son nuage');
  assert.equal(engine.isFighterInPinkCloud(engine.p2), false, 'P2 hors du nuage est visible');

  // Si P2 entre dans le nuage, il devient aussi invisible
  engine.p2.x = engine.p1.x + 30;
  assert.equal(engine.isFighterInPinkCloud(engine.p2), true, 'L ennemi dans le nuage est aussi invisible');

  // L'IA perd sa cible quand Sonya est dans le nuage
  const ai = new FighterAI('p2', 'hard');
  engine.p1.currentMove = MOVES.sonya_side_1;
  engine.p1.state = STATE.ATTACK;
  const aiIn = ai.getInput(engine);
  assert.equal(aiIn.heavy, false);
  assert.equal(aiIn.special, false);

  // Le nuage se dissipe au bout de 5 secondes (300 frames)
  stepFrames(engine, 305);
  assert.equal(engine.pinkClouds.length, 0, 'Le Nuage Rose doit se dissiper apres 5 secondes');
});

test('19b. Sonya Special Haut (Spotlight Grapple) : projecteur + fuite au sol et en l air (1x/saut)', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 450;
  engine.p2.x = 560; // Sonya fait face a droite (+1)

  // Sans Q/D -> fuite arriere-haut (gauche)
  engine.step({ up: true, noUpJump: true, special: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_special_spotlight');

  const ev = stepFrames(engine, 10);
  assert.ok(ev.some((e) => e.type === 'spotlight_grapple'), 'Spotlight Grapple doit creer un projecteur');
  assert.ok(engine.p1.spotlightAnchor !== null, 'Le point d ancrage du projecteur doit etre actif');
  assert.equal(engine.p1.grounded, false, 'Sonya doit s elancer dans les airs');
  assert.ok(engine.p1.x < 450, 'Par defaut Spotlight Grapple fuit en arriere-haut');
});

test('19c. Sonya Super Art (Love Song Finale) : Stun 5s (300f) + 1er combo booste +25%', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 340;
  engine.p2.x = 470;
  engine.p1.meter = 100;

  const ev = [];
  ev.push(...engine.step({ super: true }, {}));
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_super_love_song');
  assert.equal(engine.p1.meter, 0);

  // Laisser passer superFlash (24) + startup/active/recovery (42) + hitstop (12) = 78f
  ev.push(...stepFrames(engine, 85));
  assert.ok(ev.some((e) => e.type === 'super_flash'));
  assert.ok(ev.some((e) => e.type === 'love_song_stun'), 'Love Song Finale doit appliquer love_song_stun');
  assert.equal(engine.p2.state, STATE.HITSTUN);
  assert.equal(engine.p2.charmStunActive, true);
  assert.ok(engine.p2.stunFrames > 200, `Le stun doit durer ~5 secondes (restant=${engine.p2.stunFrames})`);

  // Le 1er coup apres le stun beneficie du bonus +25% degats puis passe en fenetre combo normale
  const hpBefore = engine.p2.health;
  engine.p1.x = engine.p2.x - 55;
  engine.step({ attackA: true }, {});
  stepFrames(engine, 12);
  const dmgDealt = hpBefore - engine.p2.health;
  const expectedBoosted = Math.round(MOVES.sonya_neutral_1.damage * 1.25);
  assert.equal(dmgDealt, expectedBoosted, `Le 1er coup sur cible charmee doit infliger +25% (${expectedBoosted})`);
  assert.equal(engine.p2.charmStunActive, false, 'Le charme infini bascule en combo normal apres le 1er coup');
});

// =========================================================
// TESTS FLUIDITE & CONTROLES FACON SMASH BROS
// =========================================================

test('19. Course fluide : acceleration, inertie et derapage (skid)', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  // Acceleration progressive
  engine.step({ right: true }, {});
  const vx1 = engine.p1.vx;
  stepFrames(engine, 10, { right: true }, {});
  const vx11 = engine.p1.vx;
  assert.ok(vx1 > 0 && vx11 > vx1, 'La vitesse doit accelerer progressivement');

  // Inversion brusque -> evenement skid
  const skidEv = engine.step({ left: true }, {});
  assert.ok(skidEv.some((e) => e.type === 'skid'), 'Un changement de direction rapide doit emettre skid');

  // Inertie douce quand on relache
  stepFrames(engine, 10, { right: true }, {});
  const beforeStop = engine.p1.vx;
  engine.step({}, {});
  assert.ok(engine.p1.vx > 0 && engine.p1.vx < beforeStop, 'Inertie douce en relachant la touche');
});

test('20. Suppression du bouclier immobile : Shift seul ne bloque pas, garde SF classique + Roll/Air Dodge (dodge/shield)', () => {
  // Les constantes et etats du bouclier immobile sont supprimes
  assert.equal(C.STATE.SHIELD, undefined, 'STATE.SHIELD ne doit plus exister');
  assert.equal(C.MAX_SHIELD, undefined, 'MAX_SHIELD ne doit plus exister');
  assert.equal(C.SHIELD_DRAIN_PER_FRAME, undefined);
  assert.equal(C.SHIELD_REGEN_PER_FRAME, undefined);

  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);
  assert.equal(engine.p1.shieldHealth, undefined);

  engine.p1.x = 380;
  engine.p2.x = 465;

  // Shift seul (dodge ou shield) sans gauche/droite ne declenche AUCUN bouclier -> P2 reste IDLE et prend le coup
  engine.step({}, { dodge: true });
  assert.equal(engine.p2.state, STATE.IDLE, 'dodge seul ne doit pas activer de bouclier');
  engine.step({}, { shield: true });
  assert.equal(engine.p2.state, STATE.IDLE, 'shield (alias) seul ne doit pas activer de bouclier');

  const evHit = [];
  evHit.push(...engine.step({ down: true, heavy: true }, { dodge: true }));
  evHit.push(...stepFrames(engine, 16, { down: true }, { dodge: true }));
  assert.ok(evHit.some((e) => e.type === 'hit'), 'Maintenir Shift seul ne bloque pas une attaque');
  assert.ok(engine.p2.health < engine.p2.maxHealth);

  // Garde classique Street Fighter (Bas+Arriere bloque un coup Low)
  const engineGuard = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engineGuard);
  engineGuard.p1.x = 380;
  engineGuard.p2.x = 465;
  const evBlock = [];
  evBlock.push(...engineGuard.step({ down: true, heavy: true }, { down: true, right: true }));
  evBlock.push(...stepFrames(engineGuard, 16, { down: true }, { down: true, right: true }));
  assert.ok(evBlock.some((e) => e.type === 'block'), 'Bas+Arriere doit bloquer un coup bas');
  assert.equal(engineGuard.p2.health, engineGuard.p2.maxHealth);

  // Roll et Air Dodge fonctionnent avec input.dodge
  const engineDodge = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engineDodge);
  engineDodge.step({ dodge: true, right: true }, {});
  assert.equal(engineDodge.p1.state, STATE.ROLL, 'dodge + droite doit declencher la roulade');
  stepFrames(engineDodge, C.ROLL_FRAMES + 2);
  engineDodge.step({ up: true }, {});
  stepFrames(engineDodge, 5);
  engineDodge.step({ dodge: true, left: true }, {});
  assert.equal(engineDodge.p1.state, STATE.AIR_DODGE, 'dodge en l air doit declencher Air Dodge');
});

test('21. Roulade (Shift+Dir) traverse l adversaire et Air Dodge (Shift en l air)', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 420;
  engine.p2.x = 480;

  // Roulade a droite a travers P2
  const evRoll = engine.step({ shield: true, right: true }, {});
  assert.equal(engine.p1.state, STATE.ROLL);
  assert.ok(engine.p1.invulnFrames > 0);
  assert.ok(evRoll.some((e) => e.type === 'dodge'));

  stepFrames(engine, C.ROLL_FRAMES + 2);
  assert.ok(engine.p1.x > engine.p2.x, 'La roulade doit permettre de traverser l adversaire');

  // Air Dodge en l'air (1 fois par saut)
  engine.step({ up: true }, {});
  stepFrames(engine, 6);
  engine.step({ shield: true, left: true }, {});
  assert.equal(engine.p1.state, STATE.AIR_DODGE);
  assert.equal(engine.p1.airDodgeUsed, true);
  assert.ok(engine.p1.invulnFrames > 0);
});

test('22. 4 Normaux directionnels (attackA / Clic Gauche) : Neutre, Cote, Haut (Z), Bas (S)', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  // Neutre + Clic Gauche -> Mic Punch 1
  engine.step({ attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_neutral_1');

  // Attendre fin puis Cote + Clic Gauche -> Mic Throw 1
  stepFrames(engine, 20);
  engine.step({ right: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_side_1');

  // Attendre fin puis Haut (Z) + Clic Gauche -> Arc Whip 1
  stepFrames(engine, 30);
  engine.step({ up: true, noUpJump: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_up_1');

  // Attendre fin puis Bas (S) + Clic Gauche -> Whip Trip 1
  stepFrames(engine, 30);
  engine.step({ down: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_down_1');
});

test('23. Arene elargie : les combattants peuvent aller bien plus loin a gauche et a droite', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  assert.ok(C.STAGE_LEFT < 0, 'La barriere gauche doit etre elargie au-dela de 0');
  assert.ok(C.STAGE_RIGHT > C.STAGE_WIDTH, 'La barriere droite doit etre elargie au-dela de 960');

  engine.p1.x = C.STAGE_LEFT + 10;
  stepFrames(engine, 20, { left: true }, {});
  assert.equal(engine.p1.x, C.STAGE_LEFT);

  engine.p2.x = C.STAGE_RIGHT - 10;
  stepFrames(engine, 20, {}, { right: true });
  assert.equal(engine.p2.x, C.STAGE_RIGHT);
});

test('24. Sonya spriteTimeline : mapping explicite non-lineaire aligne sur startup/active/recovery', () => {
  const sonyaMoves = Object.values(MOVES).filter((m) => m.id.startsWith('sonya_'));
  assert.ok(sonyaMoves.length >= 10, 'Tous les coups de Sonya doivent etre presents');

  for (const m of sonyaMoves) {
    assert.ok(typeof m.spriteAnim === 'string' && m.spriteAnim.length > 0, `${m.id} doit definir spriteAnim`);
    assert.equal(
      m.totalFrames,
      m.startup + m.active + m.recovery,
      `${m.id}.totalFrames doit correspondre a startup + active + recovery`
    );
    assert.ok(Array.isArray(m.spriteTimeline) && m.spriteTimeline.length >= 4, `${m.id} doit definir spriteTimeline`);
    assert.equal(m.spriteTimeline[0].fromFrame, 0, `${m.id}.spriteTimeline doit commencer a la frame 0`);

    let prevFrame = -1;
    for (const entry of m.spriteTimeline) {
      assert.ok(entry.fromFrame > prevFrame, `${m.id}.spriteTimeline doit etre strictement croissant`);
      prevFrame = entry.fromFrame;
    }

    const activeEntry = m.spriteTimeline.find((e) => e.fromFrame === m.startup);
    assert.ok(
      activeEntry,
      `${m.id} doit declencher instantanement sa pose d'impact exactement sur startup (${m.startup})`
    );
  }
});

test('25. Determinisme saveState() / loadState() : restauration exacte en plein combat', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  // Creer un etat riche : Nuage Rose + ripples + projectile + attaque en cours
  engine.p1.x = 320;
  engine.p2.x = 580;
  engine.step({ down: true, special: true }, { special: true });
  stepFrames(engine, 16, { right: true }, {});
  assert.equal(engine.pinkClouds.length, 1);
  assert.equal(engine.projectiles.length, 1);

  const snap = engine.saveState();

  const futureInputs = [
    [{ right: true, attackA: true }, { left: true }],
    [{ right: true }, { left: true, light: true }],
    [{ dodge: true, left: true }, { down: true, heavy: true }],
    [{ up: true, noUpJump: true, special: true }, { right: true }],
  ];

  // Branche A : simuler 40 frames
  for (let i = 0; i < 40; i++) {
    const pair = futureInputs[Math.floor(i / 10) % futureInputs.length];
    engine.step(pair[0], pair[1]);
  }
  const stateAfterA = engine.saveState();

  // Restaurer le snapshot et simuler les memes 40 frames (Branche B)
  engine.loadState(snap);
  for (let i = 0; i < 40; i++) {
    const pair = futureInputs[Math.floor(i / 10) % futureInputs.length];
    engine.step(pair[0], pair[1]);
  }
  const stateAfterB = engine.saveState();

  assert.deepEqual(stateAfterB, stateAfterA, 'loadState + resimulation doit etre 100% identique');
});

test('26. Input Buffer (6f) : Gatling et cancel 2-in-1 declenches meme presses en avance', () => {
  const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 400;
  engine.p2.x = 460;

  // Frame 0 : Sonya lance Mic Punch 1 (startup = 4)
  engine.step({ attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_neutral_1');

  // Relacher 1 frame puis presser attackA 2 frames AVANT la frame de hit (frame 2 < startup 4)
  engine.step({}, {});
  engine.step({ right: true, attackA: true }, {});
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'sonya_neutral_1');
  assert.ok(engine.p1.inputBuffer.attackA >= C.INPUT_BUFFER_FRAMES - 1, 'L entree doit etre mise en buffer');

  // Sans re-appuyer sur attackA, avancer jusqu'apres le hit + hitstop : Mic Throw 2 doit partir tout seul !
  stepFrames(engine, 10, { right: true }, {});
  assert.equal(
    engine.p1.currentMove && engine.p1.currentMove.id,
    'sonya_side_2',
    'Le buffer 6 frames doit declencher automatiquement le 2e coup Gatling a l ouverture de la fenetre'
  );
});

test('27. Input Buffer (6f) : Reversal en sortie de blockstun + snapshot deterministe', () => {
  const engine = new FightEngine({ p1Char: 'ryu', p2Char: 'ryu' });
  skipIntro(engine);

  engine.p1.x = 400;
  engine.p2.x = 465;

  // P2 met P1 en blockstun avec un Jab (blockstun = 10)
  engine.step({ left: true }, { light: true });
  stepFrames(engine, 11, { left: true }, {});
  assert.equal(engine.p1.state, STATE.BLOCKSTUN);

  // Attendre qu'il reste 3 frames de blockstun, puis presser Special (Hadouken) en avance
  while (engine.p1.stunFrames > 3) {
    engine.step({ left: true }, {});
  }
  engine.step({ special: true }, {});
  assert.equal(engine.p1.state, STATE.BLOCKSTUN, 'Encore en blockstun au moment de la pression');

  // Verifier que saveState()/loadState() preserve le buffer
  const snap = engine.saveState();
  assert.ok(snap.p1.inputBuffer.special > 0);
  engine.loadState(snap);

  // Relacher tout : des la sortie de blockstun, le Hadouken doit sortir tout seul !
  stepFrames(engine, 4, {}, {});
  assert.equal(
    engine.p1.currentMove && engine.p1.currentMove.id,
    'special_fireball',
    'Le coup mis en buffer pendant le blockstun doit sortir des la 1ere frame libre'
  );
});

// =========================================================
// TESTS SPECIFIQUES CHARLOTTE (APOLLON · TWIN-BLADE DANCER)
// =========================================================

test('28. Charlotte : stats (940 PV, agilite), 20 coups complets et spriteTimeline non-lineaire', () => {
  const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(engine);

  assert.equal(engine.p1.maxHealth, 940);
  assert.equal(engine.p1.health, 940);
  assert.equal(engine.p1.hasNose, true);
  assert.ok(engine.p1.walkForwardSpeed > engine.p2.walkForwardSpeed, 'Charlotte doit etre plus agile que Ryu');
  assert.equal(engine.p1.doubleTimer, 0);
  assert.equal(engine.p1.doubleMaxTimer, C.CHARLOTTE_DOUBLE_DURATION);

  const charlotteMoves = Object.values(MOVES).filter((m) => m.id.startsWith('charlotte_'));
  assert.equal(charlotteMoves.length, 20, 'Charlotte doit disposer exactement de 20 coups dans MOVES');

  for (const m of charlotteMoves) {
    assert.ok(typeof m.spriteAnim === 'string' && m.spriteAnim.length > 0, `${m.id} doit definir spriteAnim`);
    assert.ok(m.bladeVisual && typeof m.bladeVisual.style === 'string', `${m.id} doit definir bladeVisual`);
    assert.equal(
      m.totalFrames,
      m.startup + m.active + m.recovery,
      `${m.id}.totalFrames doit egaler startup + active + recovery`
    );
    assert.ok(Array.isArray(m.spriteTimeline) && m.spriteTimeline.length >= 4, `${m.id} doit definir spriteTimeline`);
    assert.equal(m.spriteTimeline[0].fromFrame, 0, `${m.id}.spriteTimeline doit commencer a la frame 0`);

    let prevFrame = -1;
    for (const entry of m.spriteTimeline) {
      assert.ok(entry.fromFrame > prevFrame, `${m.id}.spriteTimeline doit etre strictement croissant`);
      prevFrame = entry.fromFrame;
    }

    const activeEntry = m.spriteTimeline.find((e) => e.fromFrame === m.startup);
    assert.ok(activeEntry, `${m.id} doit declencher sa pose active exactement a startup (${m.startup})`);
  }
});

test('29. Charlotte : chaines Gatling 3 coups sur les 4 directions (Neutre, Cote, Haut anti-air, Bas glissade+trip)', () => {
  // 29a. Neutral 1 -> 2 -> 3 + blocage du 4e coup
  const eNeutral = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eNeutral);
  eNeutral.p1.x = 400;
  eNeutral.p2.x = 465;

  eNeutral.step({ attackA: true }, {});
  assert.equal(eNeutral.p1.currentMove.id, 'charlotte_neutral_1');
  assert.equal(eNeutral.p1.gatlingChain, 1);
  stepFrames(eNeutral, MOVES.charlotte_neutral_1.startup + MOVES.charlotte_neutral_1.hitstop + 1);
  assert.equal(eNeutral.p1.moveConnected, true);

  eNeutral.step({ attackA: true }, {});
  assert.equal(eNeutral.p1.currentMove.id, 'charlotte_neutral_2');
  assert.equal(eNeutral.p1.gatlingChain, 2);
  stepFrames(eNeutral, MOVES.charlotte_neutral_2.startup + MOVES.charlotte_neutral_2.hitstop + 1);

  eNeutral.step({ attackA: true }, {});
  assert.equal(eNeutral.p1.currentMove.id, 'charlotte_neutral_3');
  assert.equal(eNeutral.p1.gatlingChain, 3);
  stepFrames(eNeutral, MOVES.charlotte_neutral_3.startup + MOVES.charlotte_neutral_3.hitstop + 1);

  // 4e normal bloque (max 3 coups)
  eNeutral.step({ attackA: true }, {});
  assert.equal(eNeutral.p1.currentMove && eNeutral.p1.currentMove.id, 'charlotte_neutral_3');
  assert.ok(eNeutral.p2.health < eNeutral.p2.maxHealth);

  // 29b. Side 1 -> 2 -> 3 (longue portee)
  const eSide = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eSide);
  eSide.p1.x = 360;
  eSide.p2.x = 490; // 130px

  eSide.step({ right: true, attackA: true }, {});
  assert.equal(eSide.p1.currentMove.id, 'charlotte_side_1');
  stepFrames(eSide, MOVES.charlotte_side_1.startup + MOVES.charlotte_side_1.hitstop + 1);
  assert.equal(eSide.p1.moveConnected, true);

  eSide.step({ right: true, attackA: true }, {});
  assert.equal(eSide.p1.currentMove.id, 'charlotte_side_2');
  stepFrames(eSide, MOVES.charlotte_side_2.startup + MOVES.charlotte_side_2.hitstop + 1);
  assert.equal(eSide.p1.moveConnected, true);

  eSide.step({ right: true, attackA: true }, {});
  assert.equal(eSide.p1.currentMove.id, 'charlotte_side_3');
  stepFrames(eSide, MOVES.charlotte_side_3.startup + MOVES.charlotte_side_3.hitstop + 1);
  assert.equal(eSide.p1.moveConnected, true);

  // 29c. Up 1 -> 2 -> 3 (Pirouette anti-air + launch knockdown sur coup 3)
  const eUp = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eUp);
  eUp.p1.x = 400;
  eUp.p2.x = 460;

  eUp.step({ up: true, noUpJump: true, attackA: true }, {});
  assert.equal(eUp.p1.currentMove.id, 'charlotte_up_1');
  stepFrames(eUp, MOVES.charlotte_up_1.startup + MOVES.charlotte_up_1.hitstop + 1);

  eUp.step({ up: true, noUpJump: true, attackA: true }, {});
  assert.equal(eUp.p1.currentMove.id, 'charlotte_up_2');
  stepFrames(eUp, MOVES.charlotte_up_2.startup + MOVES.charlotte_up_2.hitstop + 1);

  eUp.step({ up: true, noUpJump: true, attackA: true }, {});
  assert.equal(eUp.p1.currentMove.id, 'charlotte_up_3');
  stepFrames(eUp, MOVES.charlotte_up_3.startup + MOVES.charlotte_up_3.hitstop + 1);
  assert.equal(eUp.p2.state, STATE.KNOCKDOWN, 'Pirouette Finale 3 doit projeter en knockdown');
  assert.equal(eUp.p2.grounded, false, 'Pirouette Finale 3 doit lancer l adversaire en l air');

  // 29d. Down 1 (glissade low bat garde debout + tripKnockdownDelay) et Down 1 -> 2 -> 3 (knockdown)
  const eTrip = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eTrip);
  eTrip.p1.x = 380;
  eTrip.p2.x = 480;
  const startX = eTrip.p1.x;

  const evLow = [];
  evLow.push(...eTrip.step({ down: true, attackA: true }, { right: true }));
  assert.equal(eTrip.p1.currentMove.id, 'charlotte_down_1');
  evLow.push(...stepFrames(eTrip, MOVES.charlotte_down_1.startup + MOVES.charlotte_down_1.hitstop + 2, {}, { right: true }));
  assert.ok(evLow.some((e) => e.type === 'hit'), 'Slide Sweep 1 (low) doit battre la garde debout');
  assert.ok(eTrip.p1.x > startX, 'Slide Sweep 1 doit avancer en glissade');

  // Sans enchainement, tripKnockdownDelay declenche le knockdown
  stepFrames(eTrip, 16);
  assert.equal(eTrip.p2.state, STATE.KNOCKDOWN, 'Slide Sweep 1 seul doit faire tomber apres tripKnockdownDelay');

  // Chaine complete Down 1 -> 2 -> 3
  const eDown3 = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eDown3);
  eDown3.p1.x = 380;
  eDown3.p2.x = 465;

  eDown3.step({ down: true, attackA: true }, {});
  assert.equal(eDown3.p1.currentMove.id, 'charlotte_down_1');
  stepFrames(eDown3, MOVES.charlotte_down_1.startup + MOVES.charlotte_down_1.hitstop + 1);

  eDown3.step({ down: true, attackA: true }, {});
  assert.equal(eDown3.p1.currentMove.id, 'charlotte_down_2');
  stepFrames(eDown3, MOVES.charlotte_down_2.startup + MOVES.charlotte_down_2.hitstop + 1);

  eDown3.step({ down: true, attackA: true }, {});
  assert.equal(eDown3.p1.currentMove.id, 'charlotte_down_3');
  stepFrames(eDown3, MOVES.charlotte_down_3.startup + MOVES.charlotte_down_3.hitstop + 1);
  assert.equal(eDown3.p2.state, STATE.KNOCKDOWN, 'Slide Finale 3 doit provoquer un knockdown immediat');
});

test('30. Charlotte Special Neutre (Double Estoc) : Guard Break debout/accroupi + regle lame en vol / Duo', () => {
  // 30a. Brise-Garde contre garde debout
  const eStand = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eStand);
  eStand.p1.x = 360;
  eStand.p2.x = 480;

  const evStand = [];
  evStand.push(...eStand.step({ special: true }, { right: true }));
  assert.equal(eStand.p1.currentMove && eStand.p1.currentMove.id, 'charlotte_special_pierce');
  evStand.push(...stepFrames(eStand, 26, {}, { right: true }));

  assert.ok(evStand.some((e) => e.type === 'guard_break'), 'Double Estoc doit emettre guard_break contre garde debout');
  assert.ok(evStand.some((e) => e.type === 'hit'), 'Double Estoc doit infliger un hit malgre la garde debout');
  assert.equal(eStand.p2.health, eStand.p2.maxHealth - MOVES.charlotte_special_pierce.damage);
  assert.equal(eStand.p2.state, STATE.KNOCKDOWN);

  // 30b. Brise-Garde contre garde accroupie
  const eCrouch = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eCrouch);
  eCrouch.p1.x = 360;
  eCrouch.p2.x = 480;

  const evCrouch = [];
  evCrouch.push(...eCrouch.step({ special: true }, { down: true, right: true }));
  evCrouch.push(...stepFrames(eCrouch, 26, {}, { down: true, right: true }));
  assert.ok(evCrouch.some((e) => e.type === 'guard_break'), 'Double Estoc doit emettre guard_break contre garde basse');
  assert.equal(eCrouch.p2.health, eCrouch.p2.maxHealth - MOVES.charlotte_special_pierce.damage);

  // 30c. Bloque hors Duo quand une demi-lame est en vol, autorise pendant Duo
  const eRule = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eRule);
  eRule.p1.x = 200;
  eRule.p2.x = 850;

  // Lancer Boomerang (30 frames total, projectile actif plus longtemps)
  eRule.step({ right: true, special: true }, {});
  stepFrames(eRule, 31);
  assert.equal(eRule.hasActiveBladeProjectile('p1'), true, 'Le Boomerang doit etre en vol');
  assert.equal(eRule.p1.state, STATE.IDLE);

  // Hors Duo : Double Estoc bloque !
  eRule.step({ special: true }, {});
  assert.equal(eRule.p1.currentMove, null, 'Double Estoc doit etre bloque hors Duo tant qu une lame vole');

  // Relacher puis activer Duo (doubleTimer > 0) : Double Estoc autorise meme avec lame en vol !
  eRule.step({}, {});
  eRule.p1.doubleTimer = 300;
  assert.equal(eRule.hasActiveBladeProjectile('p1'), true);
  eRule.step({ special: true }, {});
  assert.equal(
    eRule.p1.currentMove && eRule.p1.currentMove.id,
    'charlotte_special_pierce',
    'Double Estoc doit etre autorise pendant Duo meme avec une lame en vol'
  );
});

test('31. Charlotte Special Cote (Boomerang) : aller-retour, double hit, limite 1 actif', () => {
  const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(engine);
  engine.p1.x = 260;
  engine.p2.x = 460;

  const ev = [];
  ev.push(...engine.step({ right: true, special: true }, {}));
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'charlotte_special_boomerang');

  // Avancer jusqu'au spawn du projectile
  ev.push(...stepFrames(engine, 12));
  assert.ok(ev.some((e) => e.type === 'blade_throw' && e.kind === 'blade_boomerang'));
  assert.equal(engine.projectiles.length, 1);
  assert.equal(engine.projectiles[0].phase, 'out');

  // Attendre fin recovery (en incluant hitstop du 1er hit) et tenter un 2e Boomerang pendant que le 1er vole -> bloque !
  while (engine.p1.state !== STATE.IDLE) {
    ev.push(...engine.step({}, {}));
  }
  assert.equal(engine.hasActiveProjectileKind('p1', 'blade_boomerang'), true);
  engine.step({ right: true, special: true }, {});
  assert.equal(engine.p1.currentMove, null, 'Impossible de lancer un 2e Boomerang tant que le 1er est actif');

  // Verifier le passage en phase 'return' et le double hit
  let sawReturn = false;
  for (let i = 0; i < 90; i++) {
    const stepEv = engine.step({}, {});
    ev.push(...stepEv);
    if (engine.projectiles[0] && engine.projectiles[0].phase === 'return') {
      sawReturn = true;
    }
  }
  assert.equal(sawReturn, true, 'Le Boomerang doit passer en phase return');
  const hits = ev.filter((e) => e.type === 'hit' && e.attackerId === 'p1');
  assert.equal(hits.length, 2, 'Le Boomerang doit pouvoir toucher 2 fois (aller + retour)');
  assert.equal(engine.projectiles.length, 0, 'Le Boomerang doit disparaitre apres 2 hits ou retour en main');

  // Test retour pur en main sans cible
  const eCatch = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eCatch);
  eCatch.p1.x = 200;
  eCatch.p2.x = 900;
  eCatch.step({ right: true, special: true }, {});
  let sawCatchReturn = false;
  for (let i = 0; i < 90; i++) {
    eCatch.step({}, {});
    if (eCatch.projectiles[0] && eCatch.projectiles[0].phase === 'return') sawCatchReturn = true;
  }
  assert.equal(sawCatchReturn, true, 'Le Boomerang sans cible doit faire demi-tour');
  assert.equal(eCatch.projectiles.length, 0, 'Le Boomerang doit etre rattrape par Charlotte');
});

test('32. Charlotte Special Bas (Contre) : pare melee -> Riposte 2 hits invuln, pare projectile +12 jauge, battu par Super', () => {
  // 32a. Parade melee -> charlotte_counter_riposte (invulnerable, 2 hits, knockdown)
  const eMelee = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eMelee);
  eMelee.p1.x = 400;
  eMelee.p2.x = 465;

  const evMelee = [];
  evMelee.push(...eMelee.step({ down: true, special: true }, { heavy: true }));
  assert.equal(eMelee.p1.currentMove && eMelee.p1.currentMove.id, 'charlotte_special_counter');

  // Avancer jusqu'a la parade (startup heavy Ryu = 9, counter window = [3, 21))
  let triggeredRiposte = false;
  let riposteInvuln = false;
  for (let i = 0; i < 45; i++) {
    evMelee.push(...eMelee.step({}, {}));
    if (eMelee.p1.currentMove && eMelee.p1.currentMove.id === 'charlotte_counter_riposte') {
      triggeredRiposte = true;
      if (eMelee.p1.invulnFrames > 0) riposteInvuln = true;
    }
  }

  assert.ok(evMelee.some((e) => e.type === 'counter_parry'), 'Le Contre doit emettre counter_parry contre une melee');
  assert.equal(triggeredRiposte, true, 'Le Contre doit lancer charlotte_counter_riposte');
  assert.equal(riposteInvuln, true, 'charlotte_counter_riposte doit conferer des frames d invulnerabilite');
  assert.equal(eMelee.p1.health, eMelee.p1.maxHealth, 'Charlotte ne doit subir aucun degat lors d un contre reussi');
  const riposteHits = evMelee.filter((e) => e.type === 'hit' && e.attackerId === 'p1');
  assert.equal(riposteHits.length, 2, 'charlotte_counter_riposte doit infliger exactement 2 hits');
  assert.equal(eMelee.p2.state, STATE.KNOCKDOWN, 'La riposte doit mettre l adversaire au sol');

  // 32b. Parade projectile non-Super (Hadouken) -> detruit le projectile + gain +12 jauge
  const eProj = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eProj);
  eProj.p1.x = 300;
  eProj.p2.x = 500;
  eProj.p1.meter = 20;

  eProj.step({}, { special: true }); // Ryu lance Hadouken (startup 13)
  stepFrames(eProj, 16); // Hadouken en vol
  assert.equal(eProj.projectiles.length, 1);

  const meterBefore = eProj.p1.meter;
  const evProj = [];
  evProj.push(...eProj.step({ down: true, special: true }, {}));
  const meterAfterWhiff = eProj.p1.meter; // +4 meterGainWhiff
  evProj.push(...stepFrames(eProj, 16));

  assert.ok(evProj.some((e) => e.type === 'projectile_parry'), 'Le Contre doit parer un projectile non-Super');
  assert.equal(eProj.projectiles.length, 0, 'Le projectile pare doit etre detruit');
  assert.equal(eProj.p1.meter, meterAfterWhiff + 12, 'La parade de projectile doit accorder +12 de jauge');
  assert.ok(eProj.p1.meter >= meterBefore + 12);
  assert.equal(eProj.p1.health, eProj.p1.maxHealth);

  // 32c. Ne pare PAS un Super Art (Super Hadouken projectile ET Love Song Finale melee)
  const eSuperProj = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eSuperProj);
  eSuperProj.p1.x = 300;
  eSuperProj.p2.x = 500;
  eSuperProj.p2.meter = 100;

  eSuperProj.step({}, { super: true });
  stepFrames(eSuperProj, MOVES.super_beam.superFlashFrames + MOVES.super_beam.startup + 2);
  assert.equal(eSuperProj.projectiles.length, 1);
  assert.equal(eSuperProj.projectiles[0].isSuper, true);

  const evSupP = [];
  evSupP.push(...eSuperProj.step({ down: true, special: true }, {}));
  evSupP.push(...stepFrames(eSuperProj, 18));
  assert.ok(!evSupP.some((e) => e.type === 'projectile_parry'), 'Le Contre ne doit PAS parer un Super projectile');
  assert.ok(eSuperProj.p1.health < eSuperProj.p1.maxHealth, 'Charlotte doit subir le Super projectile');

  const eSuperMelee = new FightEngine({ p1Char: 'charlotte', p2Char: 'sonya' });
  skipIntro(eSuperMelee);
  eSuperMelee.p1.x = 360;
  eSuperMelee.p2.x = 460;
  eSuperMelee.p2.meter = 100;

  eSuperMelee.step({}, { super: true });
  stepFrames(eSuperMelee, MOVES.sonya_super_love_song.superFlashFrames + 2);
  const evSupM = [];
  evSupM.push(...eSuperMelee.step({ down: true, special: true }, {}));
  evSupM.push(...stepFrames(eSuperMelee, 20));
  assert.ok(!evSupM.some((e) => e.type === 'counter_parry'), 'Le Contre ne doit PAS parer un Super Art melee');
  assert.ok(eSuperMelee.p1.health < eSuperMelee.p1.maxHealth, 'Charlotte doit subir le Super Art melee');
});

test('33. Charlotte Special Haut (Lame Celeste) : rise -> lock -> dive + utilisable 1x en l air par saut', () => {
  // 33a. Phases rise -> lock -> dive au sol + impact
  const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(engine);
  engine.p1.x = 300;
  engine.p2.x = 520;

  const ev = [];
  ev.push(...engine.step({ up: true, noUpJump: true, special: true }, {}));
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'charlotte_special_sky_blade');

  let sawRise = false;
  let sawLock = false;
  let sawDive = false;
  for (let i = 0; i < 65; i++) {
    ev.push(...engine.step({}, {}));
    const p = engine.projectiles.find((pr) => pr.kind === 'blade_homing');
    if (p) {
      if (p.phase === 'rise') sawRise = true;
      if (p.phase === 'lock') sawLock = true;
      if (p.phase === 'dive') sawDive = true;
    }
  }

  assert.ok(ev.some((e) => e.type === 'blade_throw' && e.kind === 'blade_homing'));
  assert.equal(sawRise, true, 'Lame Celeste doit passer en phase rise');
  assert.equal(sawLock, true, 'Lame Celeste doit passer en phase lock');
  assert.equal(sawDive, true, 'Lame Celeste doit passer en phase dive');
  assert.ok(ev.some((e) => e.type === 'hit' && e.attackerId === 'p1'), 'Lame Celeste doit plonger sur l adversaire et toucher');
  assert.equal(engine.p2.health, engine.p2.maxHealth - MOVES.charlotte_special_sky_blade.damage);

  // 33b. Utilisable 1x en l'air par saut (puis reinitialise a l'atterrissage)
  const eAir = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eAir);
  eAir.p1.x = 260;
  eAir.p2.x = 640;

  eAir.step({ jump: true, noUpJump: true }, {});
  stepFrames(eAir, 5);
  assert.equal(eAir.p1.grounded, false);
  assert.equal(eAir.p1.airSpecialUpUsed, false);

  eAir.step({ up: true, special: true }, {});
  assert.equal(eAir.p1.currentMove && eAir.p1.currentMove.id, 'charlotte_special_sky_blade');
  assert.equal(eAir.p1.airSpecialUpUsed, true, 'airSpecialUpUsed doit passer a true apres 1 usage en l air');

  // Forcer une 2e tentative en plein air avant atterrissage -> bloquee !
  eAir.p1.state = STATE.JUMP;
  eAir.p1.currentMove = null;
  eAir.p1.grounded = false;
  eAir.p1.y = C.GROUND_Y - 120;
  eAir.p1.vy = -4;
  eAir.projectiles = [];
  eAir.step({}, {}); // relacher
  eAir.step({ up: true, special: true }, {});
  assert.equal(eAir.p1.currentMove, null, 'Lame Celeste ne doit pas pouvoir etre relancee une 2e fois dans le meme saut');

  // Atterrir -> airSpecialUpUsed se reinitialise
  stepFrames(eAir, 40);
  assert.equal(eAir.p1.grounded, true);
  assert.equal(eAir.p1.airSpecialUpUsed, false, 'airSpecialUpUsed doit se reinitialiser a l atterrissage');
});

test('34. Charlotte Super Art (Invocation Charles 10s) : controle Charles (+20% vit / +25% deg / shockwave 3e Gatling / 0 PV perdus), Charlotte vulnerable en retrait & retour a 0', () => {
  // 34a. Sans 100 jauge, ne se declenche pas
  const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(engine);
  engine.p1.x = 360;
  engine.p2.x = 580;
  engine.p1.meter = 80;

  engine.step({ super: true }, {});
  assert.equal(engine.p1.currentMove, null);
  engine.step({}, {});

  // 34b. Avec 100 jauge -> consomme 100, super_flash, duo_spawn, doubleTimer === 600, Charlotte en retrait (~150px)
  engine.p1.meter = 100;
  const evSuper = [];
  evSuper.push(...engine.step({ super: true }, {}));
  assert.equal(engine.p1.currentMove && engine.p1.currentMove.id, 'charlotte_super_duo');
  assert.equal(engine.p1.meter, 0);
  assert.ok(evSuper.some((e) => e.type === 'super_flash'));

  evSuper.push(...stepFrames(engine, MOVES.charlotte_super_duo.superFlashFrames + MOVES.charlotte_super_duo.startup));
  assert.ok(evSuper.some((e) => e.type === 'duo_spawn'), 'Invocation Charles doit emettre duo_spawn a startup');
  assert.equal(engine.p1.doubleTimer, 600, 'doubleTimer doit etre initialise a exactement 600 frames (10s)');
  assert.ok(
    Math.abs(engine.p1.x - engine.p1.doubleX) >= 135,
    `Charlotte en retrait doit etre bien separee de Charles (ecart=${Math.abs(engine.p1.x - engine.p1.doubleX)})`
  );

  // Finir la recovery du super
  stepFrames(engine, 25);
  assert.equal(engine.p1.state, STATE.IDLE);

  // 34c. Buff vitesse (+20%) sur Charles
  stepFrames(engine, 12, { right: true }, {});
  assert.ok(
    engine.p1.vx > engine.p1.walkForwardSpeed * 1.1,
    `Charles doit courir +20% plus vite que Charlotte (vx=${engine.p1.vx}, base=${engine.p1.walkForwardSpeed})`
  );

  // 34d. Buff degats (+25%) + Onde de choc sur le 3e coup de Gatling (fort recul + knockdown)
  engine.p1.x = 400;
  engine.p2.x = 465;
  engine.p1.vx = 0;
  const hpBeforeHit1 = engine.p2.health;
  engine.step({ attackA: true }, {});
  stepFrames(engine, MOVES.charlotte_neutral_1.startup + MOVES.charlotte_neutral_1.hitstop + 1);
  const dmgHit1 = hpBeforeHit1 - engine.p2.health;
  const expectedBuffDmg1 = Math.round(MOVES.charlotte_neutral_1.damage * C.CHARLOTTE_BUFF_DAMAGE_MULT);
  assert.equal(dmgHit1, expectedBuffDmg1, `Charles doit infliger +25% degats (got ${dmgHit1}, expected ${expectedBuffDmg1})`);

  // Enchainer coup 2 -> coup 3 (Onde de choc)
  engine.p2.x = engine.p1.x + 62;
  engine.step({ attackA: true }, {});
  stepFrames(engine, MOVES.charlotte_neutral_2.startup + MOVES.charlotte_neutral_2.hitstop + 1);
  engine.p2.x = engine.p1.x + 62;
  const evShock = [];
  evShock.push(...engine.step({ attackA: true }, {}));
  evShock.push(...stepFrames(engine, MOVES.charlotte_neutral_3.startup + MOVES.charlotte_neutral_3.hitstop + 2));
  assert.ok(evShock.some((e) => e.type === 'charles_shockwave'), 'Le 3e coup de Gatling de Charles doit declencher charles_shockwave');
  assert.equal(engine.p2.state, STATE.KNOCKDOWN, 'L onde de choc doit projeter l adversaire en knockdown');
  assert.ok(Math.abs(engine.p2.vx) >= 12, `L onde de choc doit repousser loin (vx=${engine.p2.vx})`);

  // 34e. Charles absorbe les degats PV (0 PV perdus sur Charles, mais hitstun normal)
  stepFrames(engine, 60);
  engine.p1.x = 420;
  engine.p1.state = STATE.IDLE;
  engine.p1.currentMove = null;
  engine.p1.invulnFrames = 0;
  engine.p2.x = 480;
  engine.p2.state = STATE.IDLE;
  engine.p2.currentMove = null;
  engine.p2.facing = -1;
  const charlotteHpBefore = engine.p1.health;
  const evAbsorb = [];
  evAbsorb.push(...engine.step({}, { light: true }));
  evAbsorb.push(...stepFrames(engine, MOVES.stand_light.startup + 2));
  assert.ok(evAbsorb.some((e) => e.type === 'hit' && e.charlesAbsorbed === true), 'Un coup sur Charles doit etre absorbe');
  assert.equal(engine.p1.health, charlotteHpBefore, 'Charles ne doit faire perdre aucun PV a Charlotte');
  assert.equal(engine.p1.state, STATE.HITSTUN, 'Charles subit quand meme le hitstun/recul');

  // 34f. Expiration naturelle a 10s -> retour sur Charlotte a f.doubleX
  const savedAnchorX = engine.p1.doubleX;
  const remaining = engine.p1.doubleTimer;
  const evEnd = stepFrames(engine, remaining + 12);
  assert.equal(engine.p1.doubleTimer, 0, 'doubleTimer doit expirer proprement a 0');
  assert.ok(evEnd.some((e) => e.type === 'duo_end'), 'duo_end doit etre emis a l expiration');
  assert.equal(engine.p1.x, savedAnchorX, 'Le controle doit revenir a Charlotte a sa position de danse (doubleX)');

  // 34g. Charlotte vulnerable en retrait : si l adversaire touche Charlotte en retrait, le buff se coupe et inflige de vrais degats !
  const eBreak = new FightEngine({ p1Char: 'charlotte', p2Char: 'ryu' });
  skipIntro(eBreak);
  eBreak.p1.x = 420;
  eBreak.p2.x = 620;
  eBreak.p1.meter = 100;
  eBreak.step({ super: true }, {});
  stepFrames(eBreak, MOVES.charlotte_super_duo.superFlashFrames + MOVES.charlotte_super_duo.totalFrames + 2);
  assert.ok(eBreak.p1.doubleTimer > 500);
  const anchorX = eBreak.p1.doubleX;

  // Ryu contourne Charles et frappe Charlotte directement a anchorX
  eBreak.p1.x = 680; // Charles loin devant
  eBreak.p2.x = anchorX + 55;
  eBreak.p2.facing = -1;
  const hpBeforeBreak = eBreak.p1.health;
  const evBreak = [];
  evBreak.push(...eBreak.step({}, { light: true }));
  evBreak.push(...stepFrames(eBreak, MOVES.stand_light.startup + 2));
  assert.ok(evBreak.some((e) => e.type === 'charlotte_buff_broken'), 'Toucher Charlotte en retrait doit emettre charlotte_buff_broken');
  assert.equal(eBreak.p1.doubleTimer, 0, 'Le buff de 10s doit etre coupe immediatement');
  assert.ok(eBreak.p1.health < hpBeforeBreak, 'Charlotte doit subir de vrais degats PV');
  assert.ok(Math.abs(eBreak.p1.x - anchorX) < 40, 'Le controle doit revenir immediatement sur Charlotte en retrait');
});

test('35. Charlotte : Determinisme & saveState()/loadState() Rollback Netcode avec Duo, Boomerang, Lame Celeste et Contre', () => {
  const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
  skipIntro(engine);

  // Preparer un etat riche : P1 en Duo 10s + Boomerang en vol + P2 Lame Celeste en phase lock/dive + Contre
  engine.p1.x = 260;
  engine.p2.x = 620;
  engine.p1.meter = 100;

  // P1 active Sync Duo puis termine sa recovery
  engine.step({ super: true }, {});
  stepFrames(engine, MOVES.charlotte_super_duo.superFlashFrames + MOVES.charlotte_super_duo.totalFrames + 2);
  assert.ok(engine.p1.doubleTimer > 500, 'P1 doit avoir Duo actif');

  // P1 lance Boomerang, P2 lance Lame Celeste -> capturer pendant Boomerang en vol & Lame Celeste en lock
  engine.step({ right: true, special: true }, { up: true, noUpJump: true, special: true });
  stepFrames(engine, 23); // startup 8 + rise 14 = 22 -> phase 'lock'
  assert.ok(engine.hasActiveProjectileKind('p1', 'blade_boomerang'), 'Boomerang P1 doit etre en vol');
  const p2Sky = engine.projectiles.find((p) => p.ownerId === 'p2' && p.kind === 'blade_homing');
  assert.ok(p2Sky, 'Lame Celeste P2 doit etre en vol');
  assert.equal(p2Sky.phase, 'lock', 'Lame Celeste P2 doit etre en phase lock au moment du snapshot');

  const snap = engine.saveState();
  assert.ok(snap.p1.doubleTimer > 0);
  assert.ok(snap.projectiles.length >= 2);

  const script = [
    [{ right: true, attackA: true }, { down: true, special: true }],
    [{ right: true }, { left: true, attackA: true }],
    [{ special: true }, { dodge: true, left: true }],
    [{ down: true, attackA: true }, { right: true, special: true }],
    [{ up: true, noUpJump: true, attackA: true }, { left: true }],
  ];

  // Branche A : avancer 60 frames
  for (let i = 0; i < 60; i++) {
    const pair = script[Math.floor(i / 12) % script.length];
    engine.step(pair[0], pair[1]);
  }
  const stateAfterA = engine.saveState();

  // Rollback vers snap puis re-simuler les memes 60 frames (Branche B)
  engine.loadState(snap);
  for (let i = 0; i < 60; i++) {
    const pair = script[Math.floor(i / 12) % script.length];
    engine.step(pair[0], pair[1]);
  }
  const stateAfterB = engine.saveState();

  assert.deepEqual(
    stateAfterB,
    stateAfterA,
    'Rollback loadState + resimulation avec Duo, Boomerang, Lame Celeste et Contre doit etre 100% deterministe'
  );
});

test('36. IA PvE Charlotte : simulation complete sans erreur sur easy, normal et hard (vs Sonya & miroir)', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    for (const p2Char of ['sonya', 'charlotte']) {
      const engine = new FightEngine({ p1Char: 'charlotte', p2Char });
      const ai1 = new FighterAI('p1', diff);
      const ai2 = new FighterAI('p2', diff);

      for (let i = 0; i < 600; i++) {
        const in1 = ai1.getInput(engine);
        const in2 = ai2.getInput(engine);
        engine.step(in1, in2);
      }

      assert.ok(Number.isFinite(engine.p1.x) && Number.isFinite(engine.p1.y));
      assert.ok(Number.isFinite(engine.p2.x) && Number.isFinite(engine.p2.y));
      assert.ok(engine.p1.health >= 0 && engine.p1.health <= engine.p1.maxHealth);
      assert.ok(engine.p2.health >= 0 && engine.p2.health <= engine.p2.maxHealth);
    }
  }
});
