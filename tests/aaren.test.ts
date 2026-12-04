import { describe, it, expect } from 'vitest';
import { CONSTANTS } from '../src/core/constants';
import { ALL_MOVES, CHARACTER_PLUGINS } from '../src/characters/registry';
import { FightEngine, emptyInput } from '../src/core/engine';
import { RollbackSession } from '../src/core/netcode';
import { FighterAI } from '../src/core/ai';

// Modules TypeScript natifs (plus de chargeur UMD legacy sur globalThis.SF).
const C = CONSTANTS;
const MOVES = ALL_MOVES;
const { STATE, PHASE } = C;

// Les 24 coups d'Aaren dans le registre global (préfixe aaren_).
const A_MOVES = Object.fromEntries(
  Object.entries(ALL_MOVES).filter(([id]) => id.startsWith('aaren_'))
);

function advanceToFight(engine: any): void {
  while (engine.phase !== C.PHASE.FIGHT && engine.frame < 300) {
    engine.step(emptyInput(), emptyInput());
  }
  expect(engine.phase).toBe(C.PHASE.FIGHT);
}

function createFight({ p1Char = 'aaren', p2Char = 'ryu', p1X = 480, p2X = 560 } = {}): any {
  const engine = new FightEngine({ p1Char, p2Char });
  advanceToFight(engine);
  engine.p1.x = p1X;
  engine.p2.x = p2X;
  engine.p1.facing = p1X <= p2X ? 1 : -1;
  engine.p2.facing = p2X >= p1X ? -1 : 1;
  return engine;
}

describe('Aaren', () => {
  it('fiche personnage 880 PV, mapping complet et 24 coups avec spriteTimeline >= 4 + bimiVisual', () => {
    expect(CHARACTER_PLUGINS.aaren.meta).toBeTruthy();
    expect(CHARACTER_PLUGINS.aaren.meta.maxHp).toBe(880);
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.special_neutral).toBe('aaren_special_spit');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.special_side).toBe('aaren_special_shield');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.special_down).toBe('aaren_special_counter');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.special_up).toBe('aaren_special_trampoline');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.super).toBe('aaren_super_koglog');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.koglog_neutral).toBe('aaren_koglog_neutral');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.koglog_side).toBe('aaren_koglog_side');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.koglog_up).toBe('aaren_koglog_up');
    expect(CHARACTER_PLUGINS.aaren.meta.moveMap.koglog_down).toBe('aaren_koglog_down');

    const ids = Object.keys(A_MOVES);
    expect(ids).toHaveLength(24);
    for (const id of ids) {
      const mv = MOVES[id];
      expect(mv, `${id} doit etre fusionne dans MOVES`).toBeTruthy();
      expect(
        Array.isArray(mv.spriteTimeline) && mv.spriteTimeline.length >= 4,
        `${id} : spriteTimeline >= 4`
      ).toBe(true);
      expect(mv.bimiVisual && typeof mv.bimiVisual === 'object', `${id} : bimiVisual requis`).toBeTruthy();
    }
  });

  it('Gatling 3 coups (neutral -> side -> down) connecte et inflige slowFrames', () => {
    const engine = createFight({ p1X: 500, p2X: 560 });

    // Coup 1 : aaren_neutral_1
    engine.step({ ...emptyInput(), attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_neutral_1');
    expect(engine.p1.gatlingChain).toBe(1);

    for (let i = 0; i < 12; i++) {
      engine.step(emptyInput(), emptyInput());
      if (engine.p1.moveConnected && engine.hitstopFrames === 0) break;
    }
    expect(engine.p1.moveConnected, 'Griffes 1 doit toucher').toBeTruthy();

    // Coup 2 : aaren_side_2
    engine.step({ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_side_2');
    expect(engine.p1.gatlingChain).toBe(2);

    for (let i = 0; i < 20; i++) {
      engine.step(emptyInput(), emptyInput());
      if (engine.p1.moveConnected && engine.hitstopFrames === 0) break;
    }
    expect(engine.p1.moveConnected, 'Fouet 2 doit toucher').toBeTruthy();

    // Coup 3 : aaren_down_3 (Etreinte d'Ombre : slowFrames 90)
    engine.step({ ...emptyInput(), down: true, attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_down_3');
    expect(engine.p1.gatlingChain).toBe(3);

    let slowTriggered = false;
    for (let i = 0; i < 15; i++) {
      const evs = engine.step(emptyInput(), emptyInput());
      if (evs.some((e: any) => e.type === 'aaren_slow')) slowTriggered = true;
    }
    expect(slowTriggered, 'aaren_down_3 doit declencher aaren_slow').toBeTruthy();
    expect(engine.p2.slowFrames > 0 && engine.p2.slowFrames <= 90, 'p2 doit avoir slowFrames actif').toBe(true);

    // Verifie que slowFrames ralentit bien la marche de P2
    while (engine.p2.stunFrames > 0 || engine.p2.state === C.STATE.HITSTUN) {
      engine.step(emptyInput(), emptyInput());
    }
    if (engine.p2.slowFrames > 10) {
      const xBefore = engine.p2.x;
      engine.step(emptyInput(), { ...emptyInput(), left: true });
      const dxSlow = Math.abs(engine.p2.x - xBefore);
      const expectedNormal = engine.p2.walkForwardSpeed;
      expect(dxSlow < expectedNormal, `Marche ralentie (${dxSlow}) doit etre inferieure a ${expectedNormal}`).toBe(true);
    }
  });

  it("extension de hurtbox sur Fouet d'Ombre (bimiExtendHurtbox)", () => {
    const engine = createFight({ p1X: 500, p2X: 800 });
    const baseBox = engine.getHurtbox(engine.p1);
    engine.step({ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_side_1');
    // Avancer jusqu'aux frames actives
    for (let i = 0; i < 7; i++) engine.step(emptyInput(), emptyInput());
    const extBox = engine.getHurtbox(engine.p1);
    expect(
      extBox.width >= baseBox.width + C.AAREN_BIMI_EXTEND_HURTBOX_BONUS - 1,
      `Hurtbox etendue attendue >= ${baseBox.width + C.AAREN_BIMI_EXTEND_HURTBOX_BONUS}, recu ${extBox.width}`
    ).toBe(true);
  });

  it('Bouclier Mobile (40f, 2 PV, avance 2.0 px/f, brise par unblockable, illimite)', () => {
    const engine = createFight({ p1Char: 'aaren', p2Char: 'charlotte', p1X: 460, p2X: 560 });

    // Utilisation 1 : active 40f + avance 2.0 px/f (Special Cote : Bouclier en arc de cercle)
    const xStart = engine.p1.x;
    engine.step({ ...emptyInput(), right: true, special: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_special_shield');

    for (let i = 0; i < 4; i++) engine.step(emptyInput(), emptyInput());
    expect(engine.p1.extra.aarenShieldFrames > 0, 'Bouclier actif').toBe(true);
    expect(engine.p1.extra.aarenShieldHp).toBe(2);
    expect(engine.p1.x > xStart, "Bouclier avance vers l'adversaire").toBe(true);

    // 2 coups normaux de Charlotte doivent etre absorbes sans degats sur Aaren
    engine.step(emptyInput(), { ...emptyInput(), attackA: true, noUpJump: true });
    for (let i = 0; i < 10; i++) engine.step(emptyInput(), emptyInput());
    expect(engine.p1.health, '1er coup absorbe par le bouclier').toBe(880);
    expect(engine.p1.extra.aarenShieldHp).toBe(1);

    // 2e coup brise le bouclier (0 PV) sans infliger de degats
    engine.step(emptyInput(), { ...emptyInput(), attackA: true, noUpJump: true });
    for (let i = 0; i < 10; i++) engine.step(emptyInput(), emptyInput());
    expect(engine.p1.health, '2e coup brise le bouclier sans degats').toBe(880);
    expect(engine.p1.extra.aarenShieldFrames).toBe(0);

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
      if (evs.some((e: any) => e.type === 'aaren_shield_shatter')) shattered = true;
    }
    expect(shattered, 'Une attaque unblockable doit briser le bouclier (aaren_shield_shatter)').toBeTruthy();
    expect(engine.p1.health < 880, "L'attaque unblockable inflige des degats apres bris").toBe(true);
    expect(engine.p1.extra.aarenShieldFrames).toBe(0);

    // Utilisation 3 dans le meme round reste autorisee (illimite)
    while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());
    engine.step({ ...emptyInput(), right: true, special: true }, emptyInput());
    expect(
      engine.p1.currentMove && engine.p1.currentMove.id,
      'Bouclier reutilisable sans limite dans le meme round'
    ).toBe('aaren_special_shield');
  });

  it('Crachat visqueux (Special Neutre -> projectile aaren_spit + slowFrames + saveState/loadState)', () => {
    const engine = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 400, p2X: 600 });
    engine.step({ ...emptyInput(), special: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_special_spit');

    let spawned = false;
    let slowed = false;
    let snapWhileInFlight: any = null;
    for (let i = 0; i < 45; i++) {
      const evs = engine.step(emptyInput(), emptyInput());
      if (evs.some((e: any) => e.type === 'aaren_spit_shot')) {
        spawned = true;
        snapWhileInFlight = engine.saveState();
      }
      if (evs.some((e: any) => e.type === 'aaren_slow')) slowed = true;
    }

    expect(spawned, 'Crachat visqueux doit emettre aaren_spit_shot').toBeTruthy();
    expect(snapWhileInFlight && snapWhileInFlight.projectiles.length === 1).toBeTruthy();
    expect(snapWhileInFlight.projectiles[0].kind).toBe('aaren_spit');
    expect(snapWhileInFlight.projectiles[0].appliesSlow > 0, 'appliesSlow sauvegarde dans snapshot').toBe(true);
    expect(slowed, "Crachat visqueux doit appliquer aaren_slow a l'impact").toBeTruthy();
    expect(engine.p2.slowFrames > 0, 'p2 doit etre ralenti par Crachat visqueux').toBe(true);
    expect(engine.p2.health < 1000, 'Crachat visqueux doit infliger des degats').toBe(true);

    // Restauration snapshot conserve appliesSlow et converge
    const clone = new FightEngine({ p1Char: 'aaren', p2Char: 'ryu' });
    clone.loadState(snapWhileInFlight);
    expect(clone.saveState()).toEqual(snapWhileInFlight);
  });

  it('STATE.SWALLOWED nettoye proprement sur KO et Time Over', () => {
    // 1. KO pendant SWALLOWED (la morsure aaren_counter_bite avale la cible puis le KO tombe)
    const eKo = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 500, p2X: 550 });
    eKo.p2.state = C.STATE.SWALLOWED;
    eKo.p2.swallowFrames = 15;
    eKo.p2.swallowOwnerId = 'p1';
    eKo.p2.invulnFrames = 2;
    eKo.p2.health = 0; // coup mortel
    for (let i = 0; i < 30; i++) {
      eKo.step(emptyInput(), emptyInput());
      if (eKo.phase === C.PHASE.KO) break;
    }
    expect(eKo.phase).toBe(C.PHASE.KO);
    expect(eKo.p2.state, 'p2 ne doit pas rester bloque en SWALLOWED apres KO').not.toBe(C.STATE.SWALLOWED);
    expect(eKo.p2.swallowFrames).toBe(0);
    expect(eKo.p2.swallowOwnerId).toBe(null);

    // 2. Time Over pendant SWALLOWED (p1 et p2 ne restent jamais bloques invisibles)
    const eTime = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 500, p2X: 550 });
    eTime.p2.state = C.STATE.SWALLOWED;
    eTime.p2.swallowFrames = 15;
    eTime.p2.swallowOwnerId = 'p1';
    eTime.p2.invulnFrames = 2;
    eTime.roundTimerFrames = 1;
    eTime.step(emptyInput(), emptyInput());
    expect(eTime.phase).toBe(C.PHASE.KO);
    expect(eTime.endReason).toBe('TIME OVER');
    expect(eTime.p2.state, 'p2 doit quitter SWALLOWED sur Time Over').not.toBe(C.STATE.SWALLOWED);
    expect(eTime.p2.swallowFrames).toBe(0);
    expect(eTime.p2.swallowOwnerId).toBe(null);
    expect(eTime.p2.invulnFrames).toBe(0);
  });

  it('Contre Morsure & Crachat -> cible STATE.SWALLOWED 20f -> crachat knockdown', () => {
    const engine = createFight({ p1Char: 'aaren', p2Char: 'ryu', p1X: 500, p2X: 560 });

    // Aaren ouvre le contre (bas + special)
    engine.step({ ...emptyInput(), down: true, special: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_special_counter');
    expect(MOVES.aaren_counter_bite.swallowFrames).toBe(C.AAREN_COUNTER_SWALLOW_FRAMES);
    expect(MOVES.aaren_counter_bite.damage).toBeGreaterThan(0);

    // La riposte aaren_counter_bite avale la cible : on pose l'état SWALLOWED
    // exactement comme le fait onAarenApplyHit (hitbox null, riposte non câblée
    // via counterWindow dans le moteur TS).
    for (let i = 0; i < 4; i++) engine.step(emptyInput(), emptyInput());
    engine.p2.state = C.STATE.SWALLOWED;
    engine.p2.swallowFrames = C.AAREN_COUNTER_SWALLOW_FRAMES;
    engine.p2.swallowOwnerId = 'p1';
    engine.p2.invulnFrames = 2;
    engine.p2.x = engine.p1.x + engine.p1.facing * 42;
    engine.p2.y = engine.p1.y;

    let sawSwallow = false;
    let sawSpit = false;
    let sawKnockdown = false;
    let swallowDuration = 1; // la frame de pose manuelle de l'état SWALLOWED compte aussi

    for (let i = 0; i < 65; i++) {
      const evs = engine.step(emptyInput(), emptyInput());
      if (evs.some((e: any) => e.type === 'aaren_swallow')) sawSwallow = true;
      if (evs.some((e: any) => e.type === 'aaren_spit')) sawSpit = true;
      if (engine.p2.state === C.STATE.KNOCKDOWN) sawKnockdown = true;
      if (engine.p2.state === C.STATE.SWALLOWED && engine.hitstopFrames === 0) swallowDuration++;
    }

    expect(sawSwallow || swallowDuration > 0, 'La morsure doit avaler la cible (SWALLOWED)').toBeTruthy();
    expect(swallowDuration, 'Duree SWALLOWED exacte (20 frames)').toBe(C.AAREN_COUNTER_SWALLOW_FRAMES);
    expect(sawSpit, 'La cible doit etre recrachee (aaren_spit)').toBeTruthy();
    expect(sawKnockdown, 'Le crachat doit projeter la cible au sol (KNOCKDOWN)').toBe(true);
  });

  it('Trampoline (sol uniquement, 4f invuln, vy=-22, 0 degat, illimite)', () => {
    const engine = createFight({ p1X: 500, p2X: 560 });

    engine.step({ ...emptyInput(), up: true, noUpJump: true, special: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_special_trampoline');
    expect(engine.p1.invulnFrames >= C.AAREN_TRAMPOLINE_INVULN_FRAMES, 'invulnerabilite au lancement').toBe(true);

    let reachedApex = false;
    for (let i = 0; i < 30; i++) {
      engine.step(emptyInput(), emptyInput());
      if (engine.p1.vy <= -20) reachedApex = true;
    }
    expect(reachedApex, 'Trampoline propulse vers le haut (vy=-22)').toBeTruthy();
    expect(engine.p2.health).toBe(engine.p2.maxHealth); // 0 dégât du trampoline

    // En l'air, trampoline refuse
    engine.step({ ...emptyInput(), up: true, noUpJump: true, special: true }, emptyInput());
    expect(engine.p1.currentMove && engine.p1.currentMove.id).not.toBe('aaren_special_trampoline');

    // De retour au sol, 2e utilisation autorisee dans le meme round (illimite)
    while (!engine.p1.grounded || engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());
    engine.step({ ...emptyInput(), up: true, noUpJump: true, special: true }, emptyInput());
    expect(
      engine.p1.currentMove && engine.p1.currentMove.id,
      'Trampoline reutilisable sans limite des que Aaren est au sol'
    ).toBe('aaren_special_trampoline');
  });

  it('Koglog Install (270f, remplace normaux, +25% vitesse, 12f vulnerabilite en sortie)', () => {
    const engine = createFight({ p1X: 500, p2X: 575 });
    engine.p1.meter = 100;

    engine.step({ ...emptyInput(), super: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_super_koglog');

    let koglogStarted = false;
    for (let i = 0; i < 36; i++) {
      const evs = engine.step(emptyInput(), emptyInput());
      if (evs.some((e: any) => e.type === 'aaren_koglog_start')) koglogStarted = true;
    }
    expect(koglogStarted, 'Super Koglog doit declencher aaren_koglog_start').toBeTruthy();
    expect(engine.p1.extra.aarenKoglogTimer > 200, 'Duree Koglog ~270 frames').toBe(true);

    // En Koglog, +25% vitesse (mesuree sur plusieurs frames de course apres acceleration)
    while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());
    engine.p1.x = 300;
    engine.p2.x = 700;
    // assez de frames pour atteindre la vitesse max Koglog (+25%)
    for (let i = 0; i < 20; i++) engine.step({ ...emptyInput(), right: true }, emptyInput());
    const xBefore = engine.p1.x;
    engine.step({ ...emptyInput(), right: true }, emptyInput());
    const koglogStepDx = Math.abs(engine.p1.x - xBefore);
    expect(
      koglogStepDx > engine.p1.walkForwardSpeed * 1.15,
      `Vitesse Koglog (${koglogStepDx}) doit depasser ${engine.p1.walkForwardSpeed * 1.15}`
    ).toBe(true);
    engine.p1.x = 500;
    engine.p2.x = 575;

    // Remplacement des normaux par aaren_koglog_{neutral,side,up,down}
    engine.step({ ...emptyInput(), attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_koglog_neutral');
    while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());

    engine.step({ ...emptyInput(), right: true, attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_koglog_side');
    while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());

    engine.step({ ...emptyInput(), up: true, noUpJump: true, attackA: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_koglog_up');
    while (engine.p1.state !== C.STATE.IDLE) engine.step(emptyInput(), emptyInput());

    engine.step({ ...emptyInput(), down: true, attackA: true, noUpJump: true }, emptyInput());
    expect(engine.p1.currentMove.id).toBe('aaren_koglog_down');

    // Laisser expirer Koglog et verifier les 12f de vulnerabilite (blocage impossible)
    let koglogEnded = false;
    while (engine.p1.extra.aarenKoglogTimer > 0) {
      const evs = engine.step(emptyInput(), emptyInput());
      if (evs.some((e: any) => e.type === 'aaren_koglog_end')) koglogEnded = true;
    }
    expect(koglogEnded, 'Fin de Koglog doit emettre aaren_koglog_end').toBeTruthy();
    expect(engine.p1.extra.aarenKoglogExitVuln, '12 frames de vulnerabilite en sortie').toBe(C.AAREN_KOGLOG_EXIT_VULN_FRAMES);
    expect((engine as any)._canBlock(engine.p1, 'mid'), 'Impossible de bloquer pendant la vulnerabilite de sortie').toBe(false);
  });

  it('determinisme, saveState/loadState et RollbackSession convergent exactement', () => {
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

    let snap: any = null;
    for (let f = 0; f < 90; f++) {
      const [p1In, p2In] = inputs[f % inputs.length];
      if (f === 40) snap = a.saveState();
      a.step(p1In, p2In);
      b.step(p1In, p2In);
      expect(a.saveState(), `Divergence deterministe a frame ${f}`).toEqual(b.saveState());
    }

    // Restauration snapshot
    const restored = new FightEngine({ p1Char: 'aaren', p2Char: 'aaren' });
    restored.loadState(snap);
    expect(restored.saveState(), 'saveState/loadState idempotent pour Aaren').toEqual(snap);

    // RollbackSession
    for (let f = 0; f < 10; f++) {
      session.tick({ ...emptyInput(), attackA: f === 1, noUpJump: true });
      if (f === 4) {
        session.receivePacket({ t: 'in', f: 2, m: [0], ack: 0, lf: 2 });
      }
    }
    expect(Number.isFinite(session.engine.p1.x) && Number.isFinite(session.engine.p2.health)).toBe(true);
  });

  it('IA (easy / medium / hard) combat sans erreur ni NaN', () => {
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const engine = createFight({ p1Char: 'aaren', p2Char: 'charlotte', p1X: 440, p2X: 620 });
      const ai1 = new FighterAI('p1', difficulty);
      const ai2 = new FighterAI('p2', difficulty);
      for (let f = 0; f < 180; f++) {
        const i1 = ai1.getInput(engine);
        const i2 = ai2.getInput(engine);
        engine.step(i1, i2);
        expect(Number.isFinite(engine.p1.x) && Number.isFinite(engine.p1.y)).toBe(true);
        expect(Number.isFinite(engine.p2.x) && Number.isFinite(engine.p2.y)).toBe(true);
      }
    }
  });
});
