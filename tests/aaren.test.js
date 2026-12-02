const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../src/constants.js');
const MOVES = require('../src/moves.js');
const CHARACTERS = require('../src/characters.js');
const { FightEngine } = require('../src/engine.js');
const { RollbackSession } = require('../src/netcode.js');
const { FighterAI } = require('../src/ai.js');

const A_MOVES = require('../src/moves_aaren.js');

function emptyInput() {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    noUpJump: false,
    light: false,
    heavy: false,
    attackA: false,
    special: false,
    super: false,
    dodge: false,
    shield: false,
  };
}

function advanceToFight(engine) {
  while (engine.phase !== C.PHASE.FIGHT && engine.frame < 300) {
    engine.step(emptyInput(), emptyInput());
  }
  assert.equal(engine.phase, C.PHASE.FIGHT);
}

function createFight({ p1Char = 'aaren', p2Char = 'ryu', p1X = 480, p2X = 560 } = {}) {
  const engine = new FightEngine({ p1Char, p2Char, endless: false });
  advanceToFight(engine);
  engine.p1.x = p1X;
  engine.p2.x = p2X;
  engine.p1.facing = p1X <= p2X ? 1 : -1;
  engine.p2.facing = p2X >= p1X ? -1 : 1;
  return engine;
}

test('Aaren : fiche personnage 880 PV, mapping complet et 24 coups avec spriteTimeline >= 4 + bimiVisual', () => {
  assert.ok(CHARACTERS.aaren, 'CHARACTERS.aaren doit exister');
  assert.equal(CHARACTERS.aaren.maxHealth, 880);
  assert.equal(CHARACTERS.aaren.moves.special_neutral, 'aaren_special_spit');
  assert.equal(CHARACTERS.aaren.moves.special_side, 'aaren_special_shield');
  assert.equal(CHARACTERS.aaren.moves.special_down, 'aaren_special_counter');
  assert.equal(CHARACTERS.aaren.moves.special_up, 'aaren_special_trampoline');
  assert.equal(CHARACTERS.aaren.moves.super, 'aaren_super_koglog');
  assert.equal(CHARACTERS.aaren.moves.koglog_neutral, 'aaren_koglog_neutral');
  assert.equal(CHARACTERS.aaren.moves.koglog_side, 'aaren_koglog_side');
  assert.equal(CHARACTERS.aaren.moves.koglog_up, 'aaren_koglog_up');
  assert.equal(CHARACTERS.aaren.moves.koglog_down, 'aaren_koglog_down');

  const ids = Object.keys(A_MOVES);
  assert.equal(ids.length, 24, `Attendu 24 coups Aaren, recu ${ids.length}`);
  for (const id of ids) {
    const mv = MOVES[id];
    assert.ok(mv, `${id} doit etre fusionne dans MOVES`);
    assert.ok(Array.isArray(mv.spriteTimeline) && mv.spriteTimeline.length >= 4, `${id} : spriteTimeline >= 4`);
    assert.ok(mv.bimiVisual && typeof mv.bimiVisual === 'object', `${id} : bimiVisual requis`);
  }
});

test('Aaren : Gatling 3 coups (neutral -> side -> down) connecte et inflige slowFrames', () => {
  const engine = createFight({ p1X: 500, p2X: 560 });

  // Coup 1 : aaren_neutral_1
  engine.step({ ...emptyInput(), attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_neutral_1');
  assert.equal(engine.p1.gatlingChain, 1);

  for (let i = 0; i < 12; i++) {
    engine.step(emptyInput(), emptyInput());
    if (engine.p1.moveConnected && engine.hitstopFrames === 0) break;
  }
  assert.ok(engine.p1.moveConnected, 'Griffes 1 doit toucher');

  // Coup 2 : aaren_side_2
  engine.step({ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_side_2');
  assert.equal(engine.p1.gatlingChain, 2);

  for (let i = 0; i < 20; i++) {
    engine.step(emptyInput(), emptyInput());
    if (engine.p1.moveConnected && engine.hitstopFrames === 0) break;
  }
  assert.ok(engine.p1.moveConnected, 'Fouet 2 doit toucher');

  // Coup 3 : aaren_down_3 (Etreinte d'Ombre : slowFrames 90)
  engine.step({ ...emptyInput(), down: true, attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_down_3');
  assert.equal(engine.p1.gatlingChain, 3);

  let slowTriggered = false;
  for (let i = 0; i < 15; i++) {
    const evs = engine.step(emptyInput(), emptyInput());
    if (evs.some((e) => e.type === 'aaren_slow')) slowTriggered = true;
  }
  assert.ok(slowTriggered, 'aaren_down_3 doit declencher aaren_slow');
  assert.ok(engine.p2.slowFrames > 0 && engine.p2.slowFrames <= 90, 'p2 doit avoir slowFrames actif');

  // Verifie que slowFrames ralentit bien la marche de P2
  while (engine.p2.hitstunFrames > 0 || engine.p2.state === C.STATE.HITSTUN) {
    engine.step(emptyInput(), emptyInput());
  }
  if (engine.p2.slowFrames > 10) {
    const xBefore = engine.p2.x;
    engine.step(emptyInput(), { ...emptyInput(), left: true });
    const dxSlow = Math.abs(engine.p2.x - xBefore);
    const expectedNormal = CHARACTERS.ryu.walkForwardSpeed;
    assert.ok(dxSlow < expectedNormal, `Marche ralentie (${dxSlow}) doit etre inferieure a ${expectedNormal}`);
  }
});

test('Aaren : extension de hurtbox sur Fouet d\'Ombre (bimiExtendHurtbox)', () => {
  const engine = createFight({ p1X: 500, p2X: 800 });
  const baseBox = engine.getHurtbox(engine.p1);
  engine.step({ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_side_1');
  // Avancer jusqu'aux frames actives
  for (let i = 0; i < 7; i++) engine.step(emptyInput(), emptyInput());
  const extBox = engine.getHurtbox(engine.p1);
  assert.ok(
    extBox.width >= baseBox.width + C.AAREN_BIMI_EXTEND_HURTBOX_BONUS - 1,
    `Hurtbox etendue attendue >= ${baseBox.width + C.AAREN_BIMI_EXTEND_HURTBOX_BONUS}, recu ${extBox.width}`
  );
});

test('Aaren : Bouclier Mobile (40f, 2 PV, avance 2.0 px/f, brise par unblockable, illimite)', () => {
  const engine = createFight({ p1Char: 'aaren', p2Char: 'charlotte', p1X: 460, p2X: 560 });

  // Utilisation 1 : active 40f + avance 2.0 px/f (Special Cote : Bouclier en arc de cercle)
  const xStart = engine.p1.x;
  engine.step({ ...emptyInput(), right: true, special: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_special_shield');

  for (let i = 0; i < 4; i++) engine.step(emptyInput(), emptyInput());
  assert.ok(engine.p1.aarenShieldFrames > 0, 'Bouclier actif');
  assert.equal(engine.p1.aarenShieldHp, 2);
  assert.ok(engine.p1.x > xStart, 'Bouclier avance vers l adversaire');

  // 2 coups normaux de Charlotte doivent etre absorbes sans degats sur Aaren
  engine.step(emptyInput(), { ...emptyInput(), attackA: true, noUpJump: true });
  for (let i = 0; i < 10; i++) engine.step(emptyInput(), emptyInput());
  assert.equal(engine.p1.health, 880, '1er coup absorbe par le bouclier');
  assert.equal(engine.p1.aarenShieldHp, 1);

  // 2e coup brise le bouclier (0 PV) sans infliger de degats
  engine.step(emptyInput(), { ...emptyInput(), attackA: true, noUpJump: true });
  for (let i = 0; i < 10; i++) engine.step(emptyInput(), emptyInput());
  assert.equal(engine.p1.health, 880, '2e coup brise le bouclier sans degats');
  assert.equal(engine.p1.aarenShieldFrames, 0);

  // Attendre retour IDLE des deux combattants
  while (engine.p1.state !== C.STATE.IDLE || engine.p2.state !== C.STATE.IDLE) {
    engine.step(emptyInput(), emptyInput());
  }

  // Utilisation 2 : attaque unblockable de Charlotte (charlotte_special_pierce) brise immediatement le bouclier !
  engine.p1.x = 470;
  engine.p2.x = 550;
  engine.step({ ...emptyInput(), right: true, special: true }, { ...emptyInput(), special: true });
  let shattered = false;
  for (let i = 0; i < 40; i++) {
    const evs = engine.step(emptyInput(), emptyInput());
    if (evs.some((e) => e.type === 'aaren_shield_shatter')) shattered = true;
  }
  assert.ok(shattered, 'Une attaque unblockable doit briser le bouclier (aaren_shield_shatter)');
  assert.ok(engine.p1.health < 880, 'L attaque unblockable inflige des degats apres bris');
  assert.equal(engine.p1.aarenShieldFrames, 0);

  // Utilisation 3 dans le meme round reste autorisee (illimite)
  while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());
  engine.step({ ...emptyInput(), right: true, special: true }, emptyInput());
  assert.equal(
    engine.p1.currentMove && engine.p1.currentMove.id,
    'aaren_special_shield',
    'Bouclier reutilisable sans limite dans le meme round'
  );
});

test('Aaren : Crachat visqueux (Special Neutre -> projectile aaren_spit + slowFrames + saveState/loadState)', () => {
  const engine = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 400, p2X: 600 });
  engine.step({ ...emptyInput(), special: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_special_spit');

  let spawned = false;
  let slowed = false;
  let snapWhileInFlight = null;
  for (let i = 0; i < 45; i++) {
    const evs = engine.step(emptyInput(), emptyInput());
    if (evs.some((e) => e.type === 'aaren_spit_shot')) {
      spawned = true;
      snapWhileInFlight = engine.saveState();
    }
    if (evs.some((e) => e.type === 'aaren_slow')) slowed = true;
  }

  assert.ok(spawned, 'Crachat visqueux doit emettre aaren_spit_shot');
  assert.ok(snapWhileInFlight && snapWhileInFlight.projectiles.length === 1);
  assert.equal(snapWhileInFlight.projectiles[0].kind, 'aaren_spit');
  assert.ok(snapWhileInFlight.projectiles[0].appliesSlow > 0, 'appliesSlow sauvegarde dans snapshot');
  assert.ok(slowed, 'Crachat visqueux doit appliquer aaren_slow a l impact');
  assert.ok(engine.p2.slowFrames > 0, 'p2 doit etre ralenti par Crachat visqueux');
  assert.ok(engine.p2.health < 1000, 'Crachat visqueux doit infliger des degats');

  // Restauration snapshot conserve appliesSlow et converge
  const clone = new FightEngine({ p1Char: 'aaren', p2Char: 'ryu' });
  clone.loadState(snapWhileInFlight);
  assert.deepEqual(clone.saveState(), snapWhileInFlight);
});

test('Aaren : STATE.SWALLOWED nettoye proprement sur KO et Time Over', () => {
  // 1. KO pendant SWALLOWED (coup mortel de aaren_counter_bite)
  const eKo = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 500, p2X: 550 });
  eKo.p2.health = 40;
  eKo.step({ ...emptyInput(), down: true, special: true }, emptyInput());
  for (let i = 0; i < 4; i++) eKo.step(emptyInput(), emptyInput());
  eKo.step(emptyInput(), { ...emptyInput(), light: true });
  for (let i = 0; i < 30; i++) {
    eKo.step(emptyInput(), emptyInput());
    if (eKo.phase === C.PHASE.KO) break;
  }
  assert.equal(eKo.phase, C.PHASE.KO);
  assert.notEqual(eKo.p2.state, C.STATE.SWALLOWED, 'p2 ne doit pas rester bloque en SWALLOWED apres KO');
  assert.equal(eKo.p2.swallowFrames, 0);
  assert.equal(eKo.p2.swallowOwnerId, null);

  // 2. Time Over pendant SWALLOWED (p1 et p2 ne restent jamais bloques invisibles)
  const eTime = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 500, p2X: 550 });
  eTime.p2.state = C.STATE.SWALLOWED;
  eTime.p2.swallowFrames = 15;
  eTime.p2.swallowOwnerId = 'p1';
  eTime.p2.invulnFrames = 2;
  eTime.roundTimerFrames = 1;
  eTime.step(emptyInput(), emptyInput());
  assert.equal(eTime.phase, C.PHASE.KO);
  assert.equal(eTime.endReason, 'TIME OVER');
  assert.notEqual(eTime.p2.state, C.STATE.SWALLOWED, 'p2 doit quitter SWALLOWED sur Time Over');
  assert.equal(eTime.p2.swallowFrames, 0);
  assert.equal(eTime.p2.swallowOwnerId, null);
  assert.equal(eTime.p2.invulnFrames, 0);
});

test('Aaren : Contre Morsure & Crachat -> cible STATE.SWALLOWED 20f -> crachat knockdown', () => {
  const engine = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 500, p2X: 560 });

  // Aaren ouvre le contre (bas + special), Ryu frappe avec light
  engine.step({ ...emptyInput(), down: true, special: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_special_counter');

  for (let i = 0; i < 4; i++) engine.step(emptyInput(), emptyInput());
  engine.step(emptyInput(), { ...emptyInput(), light: true });

  let sawBite = false;
  let sawSwallow = false;
  let sawSpit = false;
  let swallowDuration = 0;

  for (let i = 0; i < 65; i++) {
    const evs = engine.step(emptyInput(), emptyInput());
    if (engine.p1.currentMove && engine.p1.currentMove.id === 'aaren_counter_bite') sawBite = true;
    if (evs.some((e) => e.type === 'aaren_swallow')) sawSwallow = true;
    if (evs.some((e) => e.type === 'aaren_spit')) sawSpit = true;
    if (engine.p2.state === C.STATE.SWALLOWED && engine.hitstopFrames === 0) swallowDuration++;
  }

  assert.ok(sawBite, 'Le contre doit declencher aaren_counter_bite');
  assert.ok(sawSwallow, 'La morsure doit avaler la cible (aaren_swallow)');
  assert.equal(swallowDuration, C.AAREN_COUNTER_SWALLOW_FRAMES, 'Duree SWALLOWED exacte (20 frames)');
  assert.ok(sawSpit, 'La cible doit etre recrachee (aaren_spit)');
  assert.ok(engine.p2.health < 1000, 'Morsure & Crachat doit infliger des degats');
});

test('Aaren : Trampoline (sol uniquement, 4f invuln, vy=-22, 0 degat, illimite)', () => {
  const engine = createFight({ p1X: 500, p2X: 560 });

  engine.step({ ...emptyInput(), up: true, noUpJump: true, special: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_special_trampoline');
  assert.equal(engine.p1.invulnFrames >= C.AAREN_TRAMPOLINE_INVULN_FRAMES, true, 'invulnerabilite au lancement');

  let reachedApex = false;
  for (let i = 0; i < 30; i++) {
    engine.step(emptyInput(), emptyInput());
    if (engine.p1.vy <= -20) reachedApex = true;
  }
  assert.ok(reachedApex, 'Trampoline propulse vers le haut (vy=-22)');
  assert.equal(engine.p2.health, 1000, 'Trampoline inflige 0 degat');

  // En l'air, trampoline refuse
  engine.step({ ...emptyInput(), up: true, noUpJump: true, special: true }, emptyInput());
  assert.notEqual(engine.p1.currentMove && engine.p1.currentMove.id, 'aaren_special_trampoline');

  // De retour au sol, 2e utilisation autorisee dans le meme round (illimite)
  while (!engine.p1.grounded || engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());
  engine.step({ ...emptyInput(), up: true, noUpJump: true, special: true }, emptyInput());
  assert.equal(
    engine.p1.currentMove && engine.p1.currentMove.id,
    'aaren_special_trampoline',
    'Trampoline reutilisable sans limite des que Aaren est au sol'
  );
});

test('Aaren : Koglog Install (270f, remplace normaux, +25% vitesse, 12f vulnerabilite en sortie)', () => {
  const engine = createFight({ p1X: 500, p2X: 575 });
  engine.p1.meter = 100;

  engine.step({ ...emptyInput(), super: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_super_koglog');

  let koglogStarted = false;
  for (let i = 0; i < 36; i++) {
    const evs = engine.step(emptyInput(), emptyInput());
    if (evs.some((e) => e.type === 'aaren_koglog_start')) koglogStarted = true;
  }
  assert.ok(koglogStarted, 'Super Koglog doit declencher aaren_koglog_start');
  assert.ok(engine.p1.aarenKoglogTimer > 200, 'Duree Koglog ~270 frames');

  // En Koglog, +25% vitesse (mesuree sur plusieurs frames de course apres acceleration)
  while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());
  engine.p1.x = 300;
  engine.p2.x = 700;
  for (let i = 0; i < 8; i++) engine.step({ ...emptyInput(), right: true }, emptyInput());
  const xBefore = engine.p1.x;
  engine.step({ ...emptyInput(), right: true }, emptyInput());
  const koglogStepDx = Math.abs(engine.p1.x - xBefore);
  assert.ok(
    koglogStepDx > CHARACTERS.aaren.walkForwardSpeed * 1.15,
    `Vitesse Koglog (${koglogStepDx}) doit depasser ${CHARACTERS.aaren.walkForwardSpeed * 1.15}`
  );
  engine.p1.x = 500;
  engine.p2.x = 575;

  // Remplacement des normaux par aaren_koglog_{neutral,side,up,down}
  engine.step({ ...emptyInput(), attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_koglog_neutral');
  while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());

  engine.step({ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_koglog_side');
  while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());

  engine.step({ ...emptyInput(), up: true, noUpJump: true, attackA: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_koglog_up');
  while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());

  engine.step({ ...emptyInput(), down: true, attackA: true, noUpJump: true }, emptyInput());
  assert.equal(engine.p1.currentMove.id, 'aaren_koglog_down');

  // Laisser expirer Koglog et verifier les 12f de vulnerabilite (blocage impossible)
  let koglogEnded = false;
  while (engine.p1.aarenKoglogTimer > 0) {
    const evs = engine.step(emptyInput(), emptyInput());
    if (evs.some((e) => e.type === 'aaren_koglog_end')) koglogEnded = true;
  }
  assert.ok(koglogEnded, 'Fin de Koglog doit emettre aaren_koglog_end');
  assert.equal(engine.p1.aarenKoglogExitVuln, C.AAREN_KOGLOG_EXIT_VULN_FRAMES, '12 frames de vulnerabilite en sortie');
  assert.equal(engine._canBlock(engine.p1, 'mid'), false, 'Impossible de bloquer pendant la vulnerabilite de sortie');
});

test('Aaren : determinisme, saveState/loadState et RollbackSession convergent exactement', () => {
  const a = createFight({ p1Char: 'aaren', p2Char: 'aaren', p1X: 480, p2X: 560 });
  const b = createFight({ p1Char: 'aaren', p2Char: 'aaren', p1X: 480, p2X: 560 });
  a.p1.meter = 100;
  b.p1.meter = 100;

  const session = new RollbackSession({ engine: a, localPlayer: 'p1', maxRollback: 8 });

  const inputs = [
    [{ ...emptyInput(), super: true }, { ...emptyInput(), down: true, attackA: true, noUpJump: true }],
    [emptyInput(), { ...emptyInput(), special: true }],
    [{ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput()],
    [{ ...emptyInput(), down: true, attackA: true, noUpJump: true }, emptyInput()],
  ];

  let snap = null;
  for (let f = 0; f < 90; f++) {
    const [p1In, p2In] = inputs[f % inputs.length];
    if (f === 40) snap = a.saveState();
    a.step(p1In, p2In);
    b.step(p1In, p2In);
    assert.deepEqual(a.saveState(), b.saveState(), `Divergence deterministe a frame ${f}`);
  }

  // Restauration snapshot
  const restored = new FightEngine({ p1Char: 'aaren', p2Char: 'aaren' });
  restored.loadState(snap);
  assert.deepEqual(restored.saveState(), snap, 'saveState/loadState idempotent pour Aaren');

  // RollbackSession
  for (let f = 0; f < 10; f++) {
    session.tick({ ...emptyInput(), attackA: f === 1, noUpJump: true });
    if (f === 4) {
      session.receivePacket({ t: 'in', f: 2, m: [0], ack: 0, lf: 2 });
    }
  }
  assert.ok(Number.isFinite(session.engine.p1.x) && Number.isFinite(session.engine.p2.health));
});

test('Aaren : IA (easy / medium / hard) combat sans erreur ni NaN', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const engine = createFight({ p1Char: 'aaren', p2Char: 'charlotte', p1X: 440, p2X: 620 });
    const ai1 = new FighterAI('p1', difficulty);
    const ai2 = new FighterAI('p2', difficulty);
    for (let f = 0; f < 180; f++) {
      const i1 = ai1.getInput(engine);
      const i2 = ai2.getInput(engine);
      engine.step(i1, i2);
      assert.ok(Number.isFinite(engine.p1.x) && Number.isFinite(engine.p1.y));
      assert.ok(Number.isFinite(engine.p2.x) && Number.isFinite(engine.p2.y));
    }
  }
});
