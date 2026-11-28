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
