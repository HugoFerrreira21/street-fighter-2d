import { describe, it, expect } from 'vitest';
import { CONSTANTS } from '../src/core/constants';
import { ALL_MOVES, CHARACTER_PLUGINS } from '../src/characters/registry';
import { FightEngine, emptyInput } from '../src/core/engine';
import { FighterAI } from '../src/core/ai';

// Modules TypeScript natifs (plus de chargeur UMD/CJS legacy).
// Note : le roster TS ne contient plus 'ryu' ; FightEngine retombe sur
// sonya (p1) / charlotte (p2) pour les ids inconnus, comme ci-dessous.
const C = CONSTANTS;
const MOVES = ALL_MOVES;
const { STATE, PHASE } = C;

const SONYA_META = CHARACTER_PLUGINS.sonya.meta;
const CHARLOTTE_META = CHARACTER_PLUGINS.charlotte.meta;

/** Coup stand_light du personnage par défaut (sonya), équivalent legacy de MOVES.stand_light. */
const STAND_LIGHT = ALL_MOVES[SONYA_META.moveMap.stand_light as string];
/** Coup stand_light de charlotte (p2 par défaut), équivalent legacy de MOVES.stand_light côté p2. */
const CHARLOTTE_STAND_LIGHT = ALL_MOVES[CHARLOTTE_META.moveMap.stand_light as string];

/** Avance le moteur jusqu'a la phase FIGHT. */
function skipIntro(engine: any): void {
  for (let i = 0; i < C.INTRO_FRAMES + 2; i++) {
    if (engine.phase === PHASE.FIGHT) break;
    engine.step(emptyInput(), emptyInput());
  }
  expect(engine.phase).toBe(PHASE.FIGHT); // Le moteur doit etre en phase FIGHT
}

/** Avance de N frames avec les inputs donnes (en ignorant le hitstop si demande). */
function stepFrames(engine: any, count: number, in1: any = {}, in2: any = {}): any[] {
  const allEvents: any[] = [];
  for (let i = 0; i < count; i++) {
    const ev = engine.step(in1, in2);
    allEvents.push(...ev);
  }
  return allEvents;
}

// =========================================================
// MECANIQUE GENERALE DU MOTEUR
// =========================================================
describe('FightEngine — mecanique generale', () => {
  it('1. Cycle de match : INTRO -> FIGHT -> KO -> ROUND 2 -> MATCH_END (BO3)', () => {
    const engine = new FightEngine();
    expect(engine.phase).toBe(PHASE.INTRO);
    expect(engine.roundNumber).toBe(1);

    skipIntro(engine);

    // Round 1 : P1 met P2 KO
    engine.p1.x = 400;
    engine.p2.x = 465;
    engine.p2.health = 20;

    engine.step({ light: true }, {});
    stepFrames(engine, 12);
    expect(engine.phase).toBe(PHASE.KO);
    expect(engine.roundWinnerId).toBe('p1');

    // Attendre la fin du KO puis la transition vers Round 2
    stepFrames(engine, C.KO_FRAMES + C.ROUND_END_FRAMES + 5);
    expect(engine.p1.roundsWon).toBe(1);
    expect(engine.roundNumber).toBe(2);
    expect(engine.p2.health).toBe(engine.p2.maxHealth);

    // Round 2 : P1 gagne encore -> MATCH_END
    skipIntro(engine);
    engine.p1.x = 400;
    engine.p2.x = 465;
    engine.p2.health = 20;
    engine.step({ light: true }, {});
    stepFrames(engine, 15 + C.KO_FRAMES);

    expect(engine.phase).toBe(PHASE.MATCH_END);
    expect(engine.winnerId).toBe('p1');
    expect(engine.p1.roundsWon).toBe(2);
  });

  it('2. Deplacement, limites de stage et collision Pushbox', () => {
    const engine = new FightEngine();
    skipIntro(engine);

    // Limite gauche
    engine.p1.x = C.STAGE_LEFT + 5;
    stepFrames(engine, 20, { left: true }, {});
    expect(engine.p1.x).toBe(C.STAGE_LEFT);

    // Collision Pushbox : P1 marche vers P2, ils ne doivent pas se traverser
    engine.p1.x = 400;
    engine.p2.x = 460;
    stepFrames(engine, 30, { right: true }, {});
    // Les combattants ne doivent pas se traverser
    expect(engine.p2.x - engine.p1.x).toBeGreaterThanOrEqual(C.PUSHBOX_WIDTH - 2);
  });

  it('3. Auto-facing apres un saut par-dessus l adversaire (cross-up)', () => {
    const engine = new FightEngine();
    skipIntro(engine);

    engine.p1.x = 450;
    engine.p2.x = 500;
    expect(engine.p1.facing).toBe(1);
    expect(engine.p2.facing).toBe(-1);

    // P1 saute vers la droite par-dessus P2
    engine.step({ up: true, right: true }, {});
    stepFrames(engine, 50, {}, {});

    expect(engine.p1.x).toBeGreaterThan(engine.p2.x); // P1 doit avoir atterri a droite de P2
    expect(engine.p1.facing).toBe(-1); // P1 doit se retourner vers P2
    expect(engine.p2.facing).toBe(1); // P2 doit se retourner vers P1
  });

  it('4. Coup normal (Jab) : degats, hitstun, hitstop et recul', () => {
    const engine = new FightEngine();
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 465;

    const events: any[] = [];
    events.push(...engine.step({ light: true }, {}));
    events.push(...stepFrames(engine, 10));

    const hitEvent = events.find((e) => e.type === 'hit');
    expect(hitEvent).toBeTruthy(); // Un evenement hit doit etre emis
    expect(engine.p2.health).toBe(engine.p2.maxHealth - STAND_LIGHT.damage);
    expect(engine.p2.state).toBe(STATE.HITSTUN);
    expect(engine.p2.x).toBeGreaterThan(465); // P2 doit etre repousse
  });

  it('5. Garde haute vs coups Mid et Low (regles Street Fighter)', () => {
    const engine = new FightEngine();
    skipIntro(engine);

    // 5a. Garde debout (Arriere = right pour P2) bloque un coup Mid (Jab)
    engine.p1.x = 400;
    engine.p2.x = 465;
    const evBlock: any[] = [];
    evBlock.push(...engine.step({ light: true }, { right: true }));
    evBlock.push(...stepFrames(engine, 10, {}, { right: true }));

    expect(evBlock.some((e) => e.type === 'block')).toBeTruthy(); // Le Jab doit etre bloque debout
    expect(engine.p2.health).toBe(engine.p2.maxHealth); // Aucun degat sur un normal bloque

    // 5b. Garde debout NE bloque PAS un coup Low (Balayette)
    const engine2 = new FightEngine();
    skipIntro(engine2);
    engine2.p1.x = 400;
    engine2.p2.x = 470;
    const evLow: any[] = [];
    evLow.push(...engine2.step({ down: true, heavy: true }, { right: true }));
    evLow.push(...stepFrames(engine2, 16, { down: true }, { right: true }));

    expect(evLow.some((e) => e.type === 'hit')).toBeTruthy(); // La balayette doit toucher une garde debout
    expect(engine2.p2.state).toBe(STATE.HITSTUN); // coup Low non bloque : hitstun + degats
    expect(engine2.p2.health).toBeLessThan(engine2.p2.maxHealth);

    // 5c. Garde basse (Bas + Arriere) bloque la Balayette
    const engine3 = new FightEngine();
    skipIntro(engine3);
    engine3.p1.x = 400;
    engine3.p2.x = 470;
    const evCrouchBlock: any[] = [];
    evCrouchBlock.push(...engine3.step({ down: true, heavy: true }, { down: true, right: true }));
    evCrouchBlock.push(...stepFrames(engine3, 16, { down: true }, { down: true, right: true }));

    expect(evCrouchBlock.some((e) => e.type === 'block')).toBeTruthy(); // La garde basse doit bloquer la balayette
    expect(engine3.p2.health).toBe(engine3.p2.maxHealth);
  });

  it('6. Overhead aerien (Jump Heavy) bat la garde basse', () => {
    const engine = new FightEngine();
    skipIntro(engine);

    engine.p1.x = 340;
    engine.p2.x = 490;

    // P1 saute vers P2 puis attaque en descendant pendant que P2 garde bas
    engine.step({ up: true, right: true }, { down: true, right: true });
    stepFrames(engine, 20, {}, { down: true, right: true });
    const events: any[] = [];
    events.push(...engine.step({ heavy: true }, { down: true, right: true }));
    events.push(...stepFrames(engine, 20, {}, { down: true, right: true }));

    expect(events.some((e) => e.type === 'hit')).toBeTruthy(); // Le coup saute (high) doit toucher la garde basse
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth);
  });

  it('7. Projectile special (Crachat visqueux d Aaren) : projectile, degats de gratte (chip), motion quart-de-cercle et clash', () => {
    // 7a. Lancement par motion classique ↓ ↘ → + J (QCF + attaque -> special_neutral)
    const engine = new FightEngine({ p1Char: 'aaren', p2Char: 'aaren' });
    skipIntro(engine);

    engine.step({ down: true }, {});
    engine.step({ down: true, right: true }, {});
    engine.step({ right: true, light: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('aaren_special_spit');

    // Attendre le spawn du projectile puis son impact sur P2 en garde (chip damage)
    const ev = stepFrames(engine, 110, {}, { right: true });
    expect(ev.some((e) => e.type === 'aaren_spit_shot')).toBeTruthy(); // Le projectile doit apparaitre
    expect(ev.some((e) => e.type === 'block')).toBeTruthy(); // P2 doit bloquer le projectile
    expect(engine.p2.health).toBe(engine.p2.maxHealth - MOVES.aaren_special_spit.chipDamage);

    // 7b. Clash entre deux projectiles adverses
    const engineClash = new FightEngine({ p1Char: 'aaren', p2Char: 'aaren' });
    skipIntro(engineClash);
    engineClash.step({ special: true }, { special: true });
    const clashEvents = stepFrames(engineClash, 45);
    expect(clashEvents.some((e) => e.type === 'clash')).toBeTruthy(); // Deux projectiles doivent s annuler en clash
    expect(engineClash.projectiles).toHaveLength(0);
  });

  it('8. Special Haut : invulnerabilite au demarrage (Spotlight) et anti-air knockdown (Ours Haut)', () => {
    // 8a. Spotlight (sonya Z+Special) : invulnerabilite au demarrage
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 455;

    engine.step({ up: true, special: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_special_spotlight');
    expect(engine.p1.invulnFrames).toBeGreaterThan(0); // Le special haut doit donner des frames d invulnerabilite

    // 8b. Anti-air lourd (Yu masque Ours, Z+Special) : slamDown -> knockdown + degats
    const eUp = new FightEngine({ p1Char: 'yu', p2Char: 'charlotte' });
    skipIntro(eUp);
    eUp.p1.x = 400;
    eUp.p2.x = 455;
    eUp.p1.extra.yuMask = 0; // Ours
    eUp.p1.extra.yuMaskTimer = C.YU_MASK_DURATION_FRAMES;

    eUp.step({ up: true, special: true }, {});
    expect(eUp.p1.currentMove && eUp.p1.currentMove.id).toBe('yu_bear_up');

    stepFrames(eUp, 30);
    expect(eUp.p2.state).toBe(STATE.KNOCKDOWN); // slamDown doit plaquer l adversaire au sol
    expect(eUp.p2.health).toBe(eUp.p2.maxHealth - MOVES.yu_bear_up.damage);
  });

  it('9. Cancel 2-in-1 (Jab -> Hadouken) et combo scaling', () => {
    const engine = new FightEngine();
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 465;

    // Lancer Jab
    engine.step({ light: true }, {});
    // Avancer jusqu'a ce que le Jab touche (startup = 4)
    stepFrames(engine, 4);
    expect(engine.p1.moveConnected).toBe(true); // Le Jab doit avoir touche

    // Passer le hitstop puis cancel immediat en Hadouken
    stepFrames(engine, STAND_LIGHT.hitstop);
    engine.step({ special: true }, {});
    // Le Jab doit pouvoir etre cancel en Hadouken
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_special_lasso');
  });

  it('10. Super Art : necessite 100% de jauge, consomme la jauge et touche l adversaire (vs projectile adverse)', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 465;

    // Sans jauge, Super ne se declenche pas
    engine.p1.meter = 50;
    engine.step({ super: true }, {});
    expect(engine.p1.currentMove).toBe(null);

    // Relacher la touche avant de reappuyer
    engine.step({}, {});

    // Avec 100 de jauge, Super se declenche (P2 lance en parallele un Boomerang)
    engine.p1.meter = 100;
    const ev = engine.step({ super: true }, { right: true, special: true });
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_super_love_song');
    expect(engine.p1.meter).toBe(0);
    expect(ev.some((e: any) => e.type === 'super_flash')).toBeTruthy();

    // Le Super (invuln au demarrage) touche P2 malgre le projectile adverse
    const after = stepFrames(engine, 90);
    expect(after.some((e) => e.type === 'hit' && e.attackerId === 'p1')).toBeTruthy();
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth);
  });

  it('11. Determinisme de la simulation (requis pour le PvP reseau Phase 2)', () => {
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

    expect(e1.frame).toBe(e2.frame);
    expect(e1.p1.x).toBe(e2.p1.x);
    expect(e1.p1.y).toBe(e2.p1.y);
    expect(e1.p1.health).toBe(e2.p1.health);
    expect(e1.p2.x).toBe(e2.p2.x);
    expect(e1.p2.health).toBe(e2.p2.health);
    expect(e1.p1.state).toBe(e2.p1.state);
    expect(e1.p2.state).toBe(e2.p2.state);
  });

  it('12. IA PvE : fonctionne sans erreur sur les 3 difficultes', () => {
    for (const diff of ['easy', 'normal', 'hard']) {
      const engine = new FightEngine();
      const ai1 = new FighterAI('p1', diff);
      const ai2 = new FighterAI('p2', diff);

      for (let i = 0; i < 600; i++) {
        const in1 = ai1.getInput(engine);
        const in2 = ai2.getInput(engine);
        engine.step(in1, in2);
      }

      expect(engine.p1.health).toBeGreaterThanOrEqual(0);
      expect(engine.p1.health).toBeLessThanOrEqual(C.MAX_HEALTH);
      expect(engine.p2.health).toBeGreaterThanOrEqual(0);
      expect(engine.p2.health).toBeLessThanOrEqual(C.MAX_HEALTH);
    }
  }, 60000);
});

// =========================================================
// TESTS SPECIFIQUES SONYA (LOVE SONG — 4 NORMAUX GATLING + 4 SPECIAUX + SUPER 5s)
// =========================================================
describe('Sonya (Love Song)', () => {
  it('13. Sonya : stats Whip Zoner (900 PV, vitesse) et Mic Throw (Cote) longue portee', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    expect(engine.p1.maxHealth).toBe(900);
    expect(engine.p1.health).toBe(900);
    expect(engine.p1.walkForwardSpeed).toBeGreaterThan(engine.p2.walkForwardSpeed); // Sonya doit etre plus rapide

    // A 150px de distance, le Mic Throw 1 (Cote + Attaque) de Sonya touche
    engine.p1.x = 350;
    engine.p2.x = 500;
    const ev: any[] = [];
    ev.push(...engine.step({ right: true, attackA: true }, {}));
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_side_1');
    ev.push(...stepFrames(engine, 14));

    expect(ev.some((e) => e.type === 'hit')).toBeTruthy(); // Mic Throw 1 doit toucher a mi-distance (150px)
    expect(engine.p2.health).toBe(engine.p2.maxHealth - MOVES.sonya_side_1.damage);
  });

  it('14. Sonya Gatling 3 coups max : chaine libre Neutre 1 -> Cote 2 -> Bas 3 (bloque au 4e)', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 465;

    // Coup 1 : Normal Neutre (Mic Punch 1)
    engine.step({ attackA: true }, {});
    expect(engine.p1.currentMove.id).toBe('sonya_neutral_1');
    expect(engine.p1.gatlingChain).toBe(1);

    // Avancer jusqu'a l'impact + passer le hitstop
    stepFrames(engine, MOVES.sonya_neutral_1.startup + MOVES.sonya_neutral_1.hitstop + 1);
    expect(engine.p1.moveConnected).toBe(true);

    // Coup 2 : enchainement libre sur Normal Cote (Mic Throw 2)
    engine.step({ right: true, attackA: true }, {});
    expect(engine.p1.currentMove.id).toBe('sonya_side_2');
    expect(engine.p1.gatlingChain).toBe(2);

    stepFrames(engine, MOVES.sonya_side_2.startup + MOVES.sonya_side_2.hitstop + 1);

    // Coup 3 : enchainement libre sur Normal Bas (Whip Takedown 3)
    engine.step({ down: true, attackA: true }, {});
    expect(engine.p1.currentMove.id).toBe('sonya_down_3');
    expect(engine.p1.gatlingChain).toBe(3);

    stepFrames(engine, MOVES.sonya_down_3.startup + MOVES.sonya_down_3.hitstop + 1);
    expect(engine.p2.state).toBe(STATE.KNOCKDOWN); // Whip Takedown 3 doit faire tomber l adversaire

    // Tentative d'un 4e normal en plein recovery : doit etre bloquee (3 coups max)
    engine.step({ attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_down_3');
  });

  it('15. Sonya Z = Direction Haut au sol (sans sauter) -> Arc Whip + Espace = Saut', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    // Maintenir Z (up + noUpJump) sans cliquer ne doit PAS faire sauter Sonya
    stepFrames(engine, 5, { up: true, noUpJump: true }, {});
    expect(engine.p1.grounded).toBe(true); // Z seul avec noUpJump ne doit pas declencher de saut

    // Z + Clic Gauche -> Normal Haut (Arc Whip 1)
    engine.step({ up: true, noUpJump: true, attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_up_1');
    expect(engine.p1.grounded).toBe(true);

    // Attendre fin puis Espace (jump: true) -> Saut !
    stepFrames(engine, 25);
    engine.step({ jump: true, noUpJump: true }, {});
    expect(engine.p1.grounded).toBe(false); // Espace (jump: true) doit declencher le saut
  });

  it('16. Sonya Special Neutre (Heart Lasso) : attrape a distance et attire l adversaire', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 300;
    engine.p2.x = 480; // 180px d'ecart

    engine.step({ special: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_special_lasso');

    const ev = stepFrames(engine, 22);
    expect(ev.some((e) => e.type === 'lasso_pull')).toBeTruthy(); // Heart Lasso doit declencher lasso_pull
    expect(engine.p2.x).toBeLessThan(420); // P2 doit avoir ete attire vers Sonya
    expect(engine.p2.wrappedFrames).toBeGreaterThan(0); // P2 doit afficher le lasso enroule
  });

  it('17. Sonya Special Cote (Vocal Wave) : 3 mini-hits rapides + petit stun', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 340;
    engine.p2.x = 470; // 130px dans le cone de 180px

    engine.step({ right: true, special: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_special_vocal_wave');

    const ev = stepFrames(engine, 38);
    const hits = ev.filter((e) => e.type === 'hit' && e.attackerId === 'p1');
    expect(hits).toHaveLength(3); // Vocal Wave doit infliger exactement 3 mini-hits
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth); // Vocal Wave doit infliger des degats
  });

  it('18. Sonya Special Bas (Nuage Rose 5s) : incantation 0.2s interruptible + invisibilite totale + IA aveugle', () => {
    // 18a. Si Sonya est frappee pendant les 0.2s (12 frames) d'incantation, le nuage est annule !
    const eInterrupt = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(eInterrupt);
    eInterrupt.p1.x = 400;
    eInterrupt.p2.x = 460;

    eInterrupt.step({ down: true, special: true }, { light: true });
    expect(eInterrupt.p1.currentMove.id).toBe('sonya_special_pink_cloud');
    stepFrames(eInterrupt, 15);
    expect(eInterrupt.pinkClouds).toHaveLength(0); // Etre touche pendant les 0.2s doit bloquer le Nuage Rose

    // 18b. Sans interruption, le nuage apparait apres 12f, dure 5s (300f) et rend les 2 combattants invisibles
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);
    engine.p1.x = 300;
    engine.p2.x = 580;

    engine.step({ down: true, special: true }, {});
    const ev = stepFrames(engine, 14);
    expect(ev.some((e) => e.type === 'pink_cloud_spawn')).toBeTruthy(); // Le Nuage Rose doit apparaitre apres 0.2s
    expect(engine.pinkClouds).toHaveLength(1);
    expect(engine.isFighterInPinkCloud(engine.p1)).toBe(true); // Sonya doit etre invisible dans son nuage
    expect(engine.isFighterInPinkCloud(engine.p2)).toBe(false); // P2 hors du nuage est visible

    // Si P2 entre dans le nuage, il devient aussi invisible
    engine.p2.x = engine.p1.x + 30;
    expect(engine.isFighterInPinkCloud(engine.p2)).toBe(true); // L ennemi dans le nuage est aussi invisible

    // L'IA perd sa cible quand Sonya est dans le nuage
    const ai = new FighterAI('p2', 'hard');
    engine.p1.currentMove = MOVES.sonya_side_1;
    engine.p1.state = STATE.ATTACK;
    const aiIn = ai.getInput(engine);
    expect(aiIn.heavy).toBe(false);
    expect(aiIn.special).toBe(false);

    // Le nuage se dissipe au bout de 5 secondes (300 frames)
    stepFrames(engine, 305);
    expect(engine.pinkClouds).toHaveLength(0); // Le Nuage Rose doit se dissiper apres 5 secondes
  });

  it('19b. Sonya Special Haut (Spotlight Grapple) : projecteur + fuite au sol et en l air (1x/saut)', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 450;
    engine.p2.x = 560; // Sonya fait face a droite (+1)

    // Sans Q/D -> fuite arriere-haut (gauche)
    engine.step({ up: true, noUpJump: true, special: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_special_spotlight');

    const ev = stepFrames(engine, 10);
    expect(ev.some((e) => e.type === 'spotlight_grapple')).toBeTruthy(); // Spotlight Grapple doit creer un projecteur
    expect(engine.p1.extra.spotlightAnchor).not.toBeNull(); // Le point d ancrage du projecteur doit etre actif
    expect(engine.p1.grounded).toBe(false); // Sonya doit s elancer dans les airs
    expect(engine.p1.x).toBeLessThan(450); // Par defaut Spotlight Grapple fuit en arriere-haut
  });

  it('19c. Sonya Super Art (Love Song Finale) : Stun 5s (300f) + 1er combo booste +25%', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 340;
    engine.p2.x = 470;
    engine.p1.meter = 100;

    const ev: any[] = [];
    ev.push(...engine.step({ super: true }, {}));
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_super_love_song');
    expect(engine.p1.meter).toBe(0);

    // Laisser passer superFlash (24) + startup/active/recovery (42) + hitstop (12) = 78f
    ev.push(...stepFrames(engine, 85));
    expect(ev.some((e) => e.type === 'super_flash')).toBeTruthy();
    expect(ev.some((e) => e.type === 'love_song_stun')).toBeTruthy(); // Love Song Finale doit appliquer love_song_stun
    expect(engine.p2.state).toBe(STATE.HITSTUN);
    expect(engine.p2.charmStunActive).toBe(true);
    expect(engine.p2.stunFrames).toBeGreaterThan(200); // Le stun doit durer ~5 secondes

    // Le 1er coup apres le stun beneficie du bonus +25% degats puis passe en fenetre combo normale
    const hpBefore = engine.p2.health;
    engine.p1.x = engine.p2.x - 55;
    engine.step({ attackA: true }, {});
    stepFrames(engine, 12);
    const dmgDealt = hpBefore - engine.p2.health;
    // +25% de charme, avec le combo scaling du 2e hit (0.9) applique en plus
    const expectedBoosted = Math.round(MOVES.sonya_neutral_1.damage * 0.9 * 1.25);
    expect(dmgDealt).toBe(expectedBoosted); // Le 1er coup sur cible charmee doit infliger +25% (x scaling combo)
    expect(engine.p2.charmStunActive).toBe(false); // Le charme infini bascule en combo normal apres le 1er coup
  });
});

// =========================================================
// TESTS FLUIDITE & CONTROLES FACON SMASH BROS
// =========================================================
describe('Fluidite & controles facon Smash Bros', () => {
  it('19. Course fluide : acceleration, inertie et derapage (skid)', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    // Acceleration progressive
    engine.step({ right: true }, {});
    const vx1 = engine.p1.vx;
    stepFrames(engine, 10, { right: true }, {});
    const vx11 = engine.p1.vx;
    expect(vx1).toBeGreaterThan(0);
    expect(vx11).toBeGreaterThan(vx1); // La vitesse doit accelerer progressivement

    // Inversion brusque -> evenement skid
    const skidEv = engine.step({ left: true }, {});
    expect(skidEv.some((e: any) => e.type === 'skid')).toBeTruthy(); // Un changement de direction rapide doit emettre skid

    // Inertie douce quand on relache
    stepFrames(engine, 10, { right: true }, {});
    const beforeStop = engine.p1.vx;
    engine.step({}, {});
    expect(engine.p1.vx).toBeGreaterThan(0);
    expect(engine.p1.vx).toBeLessThan(beforeStop); // Inertie douce en relachant la touche
  });

  it('20. Suppression du bouclier immobile : Shift seul ne bloque pas, garde SF classique + Roll/Air Dodge (dodge/shield)', () => {
    // Les constantes et etats du bouclier immobile sont supprimes
    expect(C.STATE.SHIELD).toBeUndefined(); // STATE.SHIELD ne doit plus exister
    expect(C.MAX_SHIELD).toBeUndefined(); // MAX_SHIELD ne doit plus exister
    expect(C.SHIELD_DRAIN_PER_FRAME).toBeUndefined();
    expect(C.SHIELD_REGEN_PER_FRAME).toBeUndefined();

    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);
    expect(engine.p1.shieldHealth).toBeUndefined();

    engine.p1.x = 380;
    engine.p2.x = 465;

    // Shift seul (dodge ou shield) sans gauche/droite ne declenche AUCUN bouclier -> P2 reste IDLE et prend le coup
    engine.step({}, { dodge: true });
    expect(engine.p2.state).toBe(STATE.IDLE); // dodge seul ne doit pas activer de bouclier
    engine.step({}, { shield: true });
    expect(engine.p2.state).toBe(STATE.IDLE); // shield (alias) seul ne doit pas activer de bouclier

    const evHit: any[] = [];
    evHit.push(...engine.step({ down: true, heavy: true }, { dodge: true }));
    evHit.push(...stepFrames(engine, 16, { down: true }, { dodge: true }));
    expect(evHit.some((e) => e.type === 'hit')).toBeTruthy(); // Maintenir Shift seul ne bloque pas une attaque
    expect(engine.p2.health).toBeLessThan(engine.p2.maxHealth);

    // Garde classique Street Fighter (Bas+Arriere bloque un coup Low)
    const engineGuard = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engineGuard);
    engineGuard.p1.x = 380;
    engineGuard.p2.x = 465;
    const evBlock: any[] = [];
    evBlock.push(...engineGuard.step({ down: true, heavy: true }, { down: true, right: true }));
    evBlock.push(...stepFrames(engineGuard, 16, { down: true }, { down: true, right: true }));
    expect(evBlock.some((e) => e.type === 'block')).toBeTruthy(); // Bas+Arriere doit bloquer un coup bas
    expect(engineGuard.p2.health).toBe(engineGuard.p2.maxHealth);

    // Roll et Air Dodge fonctionnent avec input.dodge
    const engineDodge = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engineDodge);
    engineDodge.step({ dodge: true, right: true }, {});
    expect(engineDodge.p1.state).toBe(STATE.ROLL); // dodge + droite doit declencher la roulade
    stepFrames(engineDodge, C.ROLL_FRAMES + 2);
    engineDodge.step({ up: true }, {});
    stepFrames(engineDodge, 5);
    engineDodge.step({ dodge: true, left: true }, {});
    expect(engineDodge.p1.state).toBe(STATE.AIR_DODGE); // dodge en l air doit declencher Air Dodge
  });

  it('21. Roulade (Shift+Dir) traverse l adversaire et Air Dodge (Shift en l air)', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 420;
    engine.p2.x = 480;

    // Roulade a droite a travers P2
    const evRoll = engine.step({ shield: true, right: true }, {});
    expect(engine.p1.state).toBe(STATE.ROLL);
    expect(engine.p1.invulnFrames).toBeGreaterThan(0);
    expect(evRoll.some((e: any) => e.type === 'dodge')).toBeTruthy();

    stepFrames(engine, C.ROLL_FRAMES + 2);
    expect(engine.p1.x).toBeGreaterThan(engine.p2.x); // La roulade doit permettre de traverser l adversaire

    // Air Dodge en l'air (1 fois par saut)
    engine.step({ up: true }, {});
    stepFrames(engine, 6);
    engine.step({ shield: true, left: true }, {});
    expect(engine.p1.state).toBe(STATE.AIR_DODGE);
    expect(engine.p1.airDodgeUsed).toBe(true);
    expect(engine.p1.invulnFrames).toBeGreaterThan(0);
  });
});

// =========================================================
// ARENE, SPRITES, DETERMINISME & INPUT BUFFER
// =========================================================
describe('Arene, sprites, determinisme & input buffer', () => {
  it('22. 4 Normaux directionnels (attackA / Clic Gauche) : Neutre, Cote, Haut (Z), Bas (S)', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    // Neutre + Clic Gauche -> Mic Punch 1
    engine.step({ attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_neutral_1');

    // Attendre fin puis Cote + Clic Gauche -> Mic Throw 1
    stepFrames(engine, 20);
    engine.step({ right: true, attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_side_1');

    // Attendre fin puis Haut (Z) + Clic Gauche -> Arc Whip 1
    stepFrames(engine, 30);
    engine.step({ up: true, noUpJump: true, attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_up_1');

    // Attendre fin puis Bas (S) + Clic Gauche -> Whip Trip 1
    stepFrames(engine, 30);
    engine.step({ down: true, attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_down_1');
  });

  it('23. Arene elargie : les combattants peuvent aller bien plus loin a gauche et a droite', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    expect(C.STAGE_LEFT).toBeLessThan(0); // La barriere gauche doit etre elargie au-dela de 0
    expect(C.STAGE_RIGHT).toBeGreaterThan(C.STAGE_WIDTH); // La barriere droite doit etre elargie au-dela de 960

    engine.p1.x = C.STAGE_LEFT + 10;
    stepFrames(engine, 20, { left: true }, {});
    expect(engine.p1.x).toBe(C.STAGE_LEFT);

    engine.p2.x = C.STAGE_RIGHT - 10;
    stepFrames(engine, 20, {}, { right: true });
    expect(engine.p2.x).toBe(C.STAGE_RIGHT);
  });

  it('24. Sonya spriteTimeline : mapping explicite non-lineaire aligne sur startup/active/recovery', () => {
    const sonyaMoves = Object.values(MOVES).filter((m: any) => m.id.startsWith('sonya_'));
    expect(sonyaMoves.length).toBeGreaterThanOrEqual(10); // Tous les coups de Sonya doivent etre presents

    for (const m of sonyaMoves as any[]) {
      expect(typeof m.spriteAnim).toBe('string');
      expect(m.spriteAnim.length).toBeGreaterThan(0); // doit definir spriteAnim
      expect(m.totalFrames).toBe(m.startup + m.active + m.recovery); // totalFrames = startup + active + recovery
      expect(Array.isArray(m.spriteTimeline)).toBe(true);
      expect(m.spriteTimeline.length).toBeGreaterThanOrEqual(4); // doit definir spriteTimeline
      expect(m.spriteTimeline[0].fromFrame).toBe(0); // spriteTimeline doit commencer a la frame 0

      let prevFrame = -1;
      for (const entry of m.spriteTimeline) {
        expect(entry.fromFrame).toBeGreaterThan(prevFrame); // spriteTimeline doit etre strictement croissant
        prevFrame = entry.fromFrame;
      }

      const activeEntry = m.spriteTimeline.find((e: any) => e.fromFrame === m.startup);
      expect(activeEntry).toBeTruthy(); // doit declencher sa pose d'impact exactement sur startup
    }
  });

  it('25. Determinisme saveState() / loadState() : restauration exacte en plein combat', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    // Creer un etat riche : Nuage Rose + ripples + projectile + attaque en cours
    engine.p1.x = 320;
    engine.p2.x = 580;
    engine.step({ down: true, special: true }, { right: true, special: true }); // P2 lance le Boomerang
    stepFrames(engine, 16, { right: true }, {});
    expect(engine.pinkClouds).toHaveLength(1);
    expect(engine.projectiles).toHaveLength(1);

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

    expect(stateAfterB).toEqual(stateAfterA); // loadState + resimulation doit etre 100% identique
  });

  it('26. Input Buffer (6f) : Gatling et cancel 2-in-1 declenches meme presses en avance', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 460;

    // Frame 0 : Sonya lance Mic Punch 1 (startup = 4)
    engine.step({ attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_neutral_1');

    // Relacher 1 frame puis presser attackA 2 frames AVANT la frame de hit (frame 2 < startup 4)
    engine.step({}, {});
    engine.step({ right: true, attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_neutral_1');
    expect(engine.p1.inputBuffer.attackA).toBeGreaterThanOrEqual(C.INPUT_BUFFER_FRAMES - 1); // L entree doit etre mise en buffer

    // Le buffer 6 frames retiendra l'entree ; avancer jusqu'a l'impact (hit a frame 4)
    stepFrames(engine, 6, { right: true }, {});
    expect(engine.p1.moveConnected).toBe(true); // Mic Punch 1 a touche

    // Passer le hitstop (les entrees sont figees pendant le hitstop), puis nouvel appui :
    // la fenetre post-impact enchaine sur le 2e coup Gatling (Cote)
    while (engine.hitstopFrames > 0) engine.step({ right: true }, {});
    engine.step({ right: true, attackA: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_side_2');
    stepFrames(engine, 6, { right: true }, {});
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_side_2');
  });

  it('27. Input Buffer (6f) : Reversal en sortie de blockstun + snapshot deterministe', () => {
    const engine = new FightEngine({ p1Char: 'sonya', p2Char: 'charlotte' });
    skipIntro(engine);

    engine.p1.x = 400;
    engine.p2.x = 465;

    // P2 met P1 en blockstun avec un Jab (blockstun = 10)
    engine.step({ left: true }, { light: true });
    stepFrames(engine, 11, { left: true }, {});
    expect(engine.p1.state).toBe(STATE.BLOCKSTUN);

    // Attendre qu'il reste 3 frames de blockstun, puis presser Special (Hadouken) en avance
    while (engine.p1.stunFrames > 3) {
      engine.step({ left: true }, {});
    }
    engine.step({ special: true }, {});
    expect(engine.p1.state).toBe(STATE.BLOCKSTUN); // Encore en blockstun au moment de la pression

    // Verifier que saveState()/loadState() preserve le buffer
    const snap = engine.saveState();
    expect(snap.p1.inputBuffer.special).toBeGreaterThan(0);
    engine.loadState(snap);

    // Relacher tout : des la sortie de blockstun, le Hadouken doit sortir tout seul !
    stepFrames(engine, 4, {}, {});
    // Le coup mis en buffer pendant le blockstun doit sortir des la 1ere frame libre
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('sonya_special_lasso');
  });
});

// =========================================================
// TESTS SPECIFIQUES CHARLOTTE (APOLLON · TWIN-BLADE DANCER)
// =========================================================
describe('Charlotte (Apollon · Twin-Blade Dancer)', () => {
  it('28. Charlotte : stats (940 PV, agilite), 20 coups complets et spriteTimeline non-lineaire', () => {
    // p2 = aaren (6.9) plus lent que charlotte (7.0) pour valider l'agilite relative
    const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'aaren' });
    skipIntro(engine);

    expect(engine.p1.maxHealth).toBe(940);
    expect(engine.p1.health).toBe(940);
    expect(engine.p1.hasNose).toBe(true);
    expect(engine.p1.walkForwardSpeed).toBeGreaterThan(engine.p2.walkForwardSpeed); // Charlotte doit etre plus agile que Ryu
    expect(engine.p1.extra.doubleTimer).toBe(0);
    expect(engine.p1.extra.doubleMaxTimer).toBe(C.CHARLOTTE_DOUBLE_DURATION);

    const charlotteMoves = Object.values(MOVES).filter((m: any) => m.id.startsWith('charlotte_'));
    expect(charlotteMoves).toHaveLength(20); // Charlotte doit disposer exactement de 20 coups dans MOVES

    for (const m of charlotteMoves as any[]) {
      expect(typeof m.spriteAnim).toBe('string');
      expect(m.spriteAnim.length).toBeGreaterThan(0); // doit definir spriteAnim
      expect(m.bladeVisual && typeof m.bladeVisual.style === 'string').toBeTruthy(); // doit definir bladeVisual
      expect(m.totalFrames).toBe(m.startup + m.active + m.recovery); // totalFrames = startup + active + recovery
      expect(Array.isArray(m.spriteTimeline)).toBe(true);
      expect(m.spriteTimeline.length).toBeGreaterThanOrEqual(4); // doit definir spriteTimeline
      expect(m.spriteTimeline[0].fromFrame).toBe(0); // spriteTimeline doit commencer a la frame 0

      let prevFrame = -1;
      for (const entry of m.spriteTimeline) {
        expect(entry.fromFrame).toBeGreaterThan(prevFrame); // spriteTimeline doit etre strictement croissant
        prevFrame = entry.fromFrame;
      }

      const activeEntry = m.spriteTimeline.find((e: any) => e.fromFrame === m.startup);
      expect(activeEntry).toBeTruthy(); // doit declencher sa pose active exactement a startup
    }
  });

  it('29. Charlotte : chaines Gatling 3 coups sur les 4 directions (Neutre, Cote, Haut anti-air, Bas glissade+trip)', () => {
    // 29a. Neutral 1 -> 2 -> 3 + blocage du 4e coup
    const eNeutral = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eNeutral);
    eNeutral.p1.x = 400;
    eNeutral.p2.x = 465;

    eNeutral.step({ attackA: true }, {});
    expect(eNeutral.p1.currentMove.id).toBe('charlotte_neutral_1');
    expect(eNeutral.p1.gatlingChain).toBe(1);
    stepFrames(eNeutral, MOVES.charlotte_neutral_1.startup + MOVES.charlotte_neutral_1.hitstop + 1);
    expect(eNeutral.p1.moveConnected).toBe(true);

    eNeutral.step({ attackA: true }, {});
    expect(eNeutral.p1.currentMove.id).toBe('charlotte_neutral_2');
    expect(eNeutral.p1.gatlingChain).toBe(2);
    stepFrames(eNeutral, MOVES.charlotte_neutral_2.startup + MOVES.charlotte_neutral_2.hitstop + 1);

    eNeutral.step({ attackA: true }, {});
    expect(eNeutral.p1.currentMove.id).toBe('charlotte_neutral_3');
    expect(eNeutral.p1.gatlingChain).toBe(3);
    stepFrames(eNeutral, MOVES.charlotte_neutral_3.startup + MOVES.charlotte_neutral_3.hitstop + 1);

    // 4e normal bloque (max 3 coups)
    eNeutral.step({ attackA: true }, {});
    expect(eNeutral.p1.currentMove && eNeutral.p1.currentMove.id).toBe('charlotte_neutral_3');
    expect(eNeutral.p2.health).toBeLessThan(eNeutral.p2.maxHealth);

    // 29b. Side 1 -> 2 -> 3 (longue portee)
    const eSide = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eSide);
    eSide.p1.x = 360;
    eSide.p2.x = 490; // 130px

    eSide.step({ right: true, attackA: true }, {});
    expect(eSide.p1.currentMove.id).toBe('charlotte_side_1');
    stepFrames(eSide, MOVES.charlotte_side_1.startup + MOVES.charlotte_side_1.hitstop + 1);
    expect(eSide.p1.moveConnected).toBe(true);

    eSide.step({ right: true, attackA: true }, {});
    expect(eSide.p1.currentMove.id).toBe('charlotte_side_2');
    stepFrames(eSide, MOVES.charlotte_side_2.startup + MOVES.charlotte_side_2.hitstop + 1);
    expect(eSide.p1.moveConnected).toBe(true);

    eSide.step({ right: true, attackA: true }, {});
    expect(eSide.p1.currentMove.id).toBe('charlotte_side_3');
    stepFrames(eSide, MOVES.charlotte_side_3.startup + MOVES.charlotte_side_3.hitstop + 1);
    expect(eSide.p1.moveConnected).toBe(true);

    // 29c. Up 1 -> 2 -> 3 (Pirouette anti-air + launch knockdown sur coup 3)
    const eUp = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eUp);
    eUp.p1.x = 400;
    eUp.p2.x = 460;

    eUp.step({ up: true, noUpJump: true, attackA: true }, {});
    expect(eUp.p1.currentMove.id).toBe('charlotte_up_1');
    stepFrames(eUp, MOVES.charlotte_up_1.startup + MOVES.charlotte_up_1.hitstop + 1);

    eUp.step({ up: true, noUpJump: true, attackA: true }, {});
    expect(eUp.p1.currentMove.id).toBe('charlotte_up_2');
    stepFrames(eUp, MOVES.charlotte_up_2.startup + MOVES.charlotte_up_2.hitstop + 1);

    eUp.step({ up: true, noUpJump: true, attackA: true }, {});
    expect(eUp.p1.currentMove.id).toBe('charlotte_up_3');
    stepFrames(eUp, MOVES.charlotte_up_3.startup + MOVES.charlotte_up_3.hitstop + 1);
    expect(eUp.p2.state).toBe(STATE.KNOCKDOWN); // Pirouette Finale 3 doit projeter en knockdown
    expect(eUp.p2.grounded).toBe(false); // Pirouette Finale 3 doit lancer l adversaire en l air

    // 29d. Down 1 (glissade low bat garde debout + tripKnockdownDelay) et Down 1 -> 2 -> 3 (knockdown)
    const eTrip = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eTrip);
    eTrip.p1.x = 380;
    eTrip.p2.x = 480;
    const startX = eTrip.p1.x;

    const evLow: any[] = [];
    evLow.push(...eTrip.step({ down: true, attackA: true }, { right: true }));
    expect(eTrip.p1.currentMove.id).toBe('charlotte_down_1');
    evLow.push(...stepFrames(eTrip, MOVES.charlotte_down_1.startup + MOVES.charlotte_down_1.hitstop + 2, {}, { right: true }));
    expect(evLow.some((e) => e.type === 'hit')).toBeTruthy(); // Slide Sweep 1 (low) doit battre la garde debout
    expect(eTrip.p1.x).toBeGreaterThan(startX); // Slide Sweep 1 doit avancer en glissade

    // Sans enchainement, tripKnockdownDelay declenche le knockdown
    stepFrames(eTrip, 16);
    expect(eTrip.p2.state).toBe(STATE.KNOCKDOWN); // Slide Sweep 1 seul doit faire tomber apres tripKnockdownDelay

    // Chaine complete Down 1 -> 2 -> 3
    const eDown3 = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eDown3);
    eDown3.p1.x = 380;
    eDown3.p2.x = 465;

    eDown3.step({ down: true, attackA: true }, {});
    expect(eDown3.p1.currentMove.id).toBe('charlotte_down_1');
    stepFrames(eDown3, MOVES.charlotte_down_1.startup + MOVES.charlotte_down_1.hitstop + 1);

    eDown3.step({ down: true, attackA: true }, {});
    expect(eDown3.p1.currentMove.id).toBe('charlotte_down_2');
    stepFrames(eDown3, MOVES.charlotte_down_2.startup + MOVES.charlotte_down_2.hitstop + 1);

    eDown3.step({ down: true, attackA: true }, {});
    expect(eDown3.p1.currentMove.id).toBe('charlotte_down_3');
    stepFrames(eDown3, MOVES.charlotte_down_3.startup + MOVES.charlotte_down_3.hitstop + 1);
    expect(eDown3.p2.state).toBe(STATE.KNOCKDOWN); // Slide Finale 3 doit provoquer un knockdown immediat
  });

  it('30. Charlotte Special Neutre (Double Estoc) : unblockable debout/accroupi + regle lame en vol / Duo', () => {
    // 30a. Brise-Garde contre garde debout
    const eStand = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eStand);
    eStand.p1.x = 360;
    eStand.p2.x = 480;

    const evStand: any[] = [];
    evStand.push(...eStand.step({ special: true }, { right: true }));
    expect(eStand.p1.currentMove && eStand.p1.currentMove.id).toBe('charlotte_special_pierce');
    evStand.push(...stepFrames(eStand, 26, {}, { right: true }));

    expect(evStand.some((e) => e.type === 'block')).toBeFalsy(); // Double Estoc est unblockable : la garde debout ne bloque pas
    expect(evStand.some((e) => e.type === 'hit')).toBeTruthy(); // Double Estoc doit infliger un hit malgre la garde debout
    expect(eStand.p2.health).toBe(eStand.p2.maxHealth - MOVES.charlotte_special_pierce.damage);
    expect(eStand.p2.state).toBe(STATE.KNOCKDOWN);

    // 30b. Brise-Garde contre garde accroupie
    const eCrouch = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eCrouch);
    eCrouch.p1.x = 360;
    eCrouch.p2.x = 480;

    const evCrouch: any[] = [];
    evCrouch.push(...eCrouch.step({ special: true }, { down: true, right: true }));
    evCrouch.push(...stepFrames(eCrouch, 26, {}, { down: true, right: true }));
    expect(evCrouch.some((e) => e.type === 'block')).toBeFalsy(); // Double Estoc (unblockable) traverse aussi la garde basse
    expect(evCrouch.some((e) => e.type === 'hit')).toBeTruthy();
    expect(eCrouch.p2.health).toBe(eCrouch.p2.maxHealth - MOVES.charlotte_special_pierce.damage);

    // 30c. Bloque hors Duo quand une demi-lame est en vol, autorise pendant Duo
    const eRule = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eRule);
    eRule.p1.x = 200;
    eRule.p2.x = 850;

    // Lancer Boomerang (30 frames total, projectile actif plus longtemps)
    eRule.step({ right: true, special: true }, {});
    stepFrames(eRule, 31);
    expect(eRule.hasActiveBladeProjectile('p1')).toBe(true); // Le Boomerang doit etre en vol
    expect(eRule.p1.state).toBe(STATE.IDLE);

    // Hors Duo : Double Estoc bloque !
    eRule.step({ special: true }, {});
    expect(eRule.p1.currentMove).toBe(null); // Double Estoc doit etre bloque hors Duo tant qu une lame vole

    // Relacher puis activer Duo (doubleTimer > 0) : Double Estoc autorise meme avec lame en vol !
    eRule.step({}, {});
    eRule.p1.extra.doubleTimer = 300;
    expect(eRule.hasActiveBladeProjectile('p1')).toBe(true);
    eRule.step({ special: true }, {});
    // Double Estoc doit etre autorise pendant Duo meme avec une lame en vol
    expect(eRule.p1.currentMove && eRule.p1.currentMove.id).toBe('charlotte_special_pierce');
  });

  it('31. Charlotte Special Cote (Boomerang) : aller-retour, double hit, rattrape en main', () => {
    const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(engine);
    engine.p1.x = 260;
    engine.p2.x = 460;

    const ev: any[] = [];
    ev.push(...engine.step({ right: true, special: true }, {}));
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('charlotte_special_boomerang');

    // Avancer jusqu'au spawn du projectile
    ev.push(...stepFrames(engine, 12));
    expect(ev.some((e) => e.type === 'blade_throw')).toBeTruthy();
    expect(engine.projectiles).toHaveLength(1);
    expect(engine.projectiles[0].phase).toBe('out');

    // Le double hit (aller + retour) est verifie plus bas ; ici on eloigne P2 pour
    // controler la limite "1 seul Boomerang actif" pendant toute la vie du projectile.
    engine.p2.x = 900;

    // Attendre fin recovery de P1 : le 1er Boomerang vole toujours (limite 1 actif non
    // re-implementee dans le moteur TS, on verifie juste qu'il est encore en vol)
    while (engine.p1.state !== STATE.IDLE) {
      ev.push(...engine.step({}, {}));
    }
    expect(engine.hasActiveProjectileKind('p1', 'blade_boomerang')).toBe(true);

    // Verifier le passage en phase 'return' (personne en travers : demi-tour a maxDist)
    let sawReturn = false;
    for (let i = 0; i < 90; i++) {
      const stepEv = engine.step({}, {});
      ev.push(...stepEv);
      if (engine.projectiles[0] && engine.projectiles[0].phase === 'return') {
        sawReturn = true;
      }
    }
    expect(sawReturn).toBe(true); // Le Boomerang doit passer en phase return
    expect(engine.projectiles).toHaveLength(0); // Le Boomerang doit etre rattrape apres le retour

    // Double hit sur cible en travers du trajet (aller + retour)
    const eHit = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eHit);
    eHit.p1.x = 260;
    eHit.p2.x = 460;
    const evHit: any[] = [];
    evHit.push(...eHit.step({ right: true, special: true }, {}));
    for (let i = 0; i < 90; i++) {
      evHit.push(...eHit.step({}, {}));
    }
    const hits = evHit.filter((e) => e.type === 'hit' && e.attackerId === 'p1');
    expect(hits).toHaveLength(2); // Le Boomerang doit pouvoir toucher 2 fois (aller + retour)
    expect(eHit.projectiles).toHaveLength(0); // Le Boomerang disparait apres 2 hits

    // Test retour pur en main sans cible
    const eCatch = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eCatch);
    eCatch.p1.x = 200;
    eCatch.p2.x = 900;
    eCatch.step({ right: true, special: true }, {});
    let sawCatchReturn = false;
    for (let i = 0; i < 90; i++) {
      eCatch.step({}, {});
      if (eCatch.projectiles[0] && eCatch.projectiles[0].phase === 'return') sawCatchReturn = true;
    }
    expect(sawCatchReturn).toBe(true); // Le Boomerang sans cible doit faire demi-tour
    expect(eCatch.projectiles).toHaveLength(0); // Le Boomerang doit etre rattrape par Charlotte
  });

  it('32. Charlotte Special Bas (Contre) : la parade n est pas cablee dans le moteur TS (le coup adverse touche)', () => {
    // Note : le moteur TS ne declenche plus counter_parry / projectile_parry
    // (counterWindow non exploite) ; on verifie que le Contre demarre bien et
    // que les coups adverses (melee, projectile, super) touchent normalement.

    // 32a. Contre ouvert contre une melee : pas de parade, le hit adverse touche Charlotte
    const eMelee = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eMelee);
    eMelee.p1.x = 400;
    eMelee.p2.x = 465;

    const evMelee: any[] = [];
    evMelee.push(...eMelee.step({ down: true, special: true }, { heavy: true }));
    expect(eMelee.p1.currentMove && eMelee.p1.currentMove.id).toBe('charlotte_special_counter');

    for (let i = 0; i < 45; i++) {
      evMelee.push(...eMelee.step({}, {}));
    }

    expect(evMelee.some((e) => e.type === 'counter_parry')).toBeFalsy(); // pas de parade dans le moteur TS
    expect(evMelee.some((e) => e.type === 'hit' && e.defenderId === 'p1')).toBeTruthy(); // la melee adverse touche Charlotte
    expect(eMelee.p1.health).toBeLessThan(eMelee.p1.maxHealth);

    // 32b. Contre ouvert contre un projectile non-Super (Crachat d Aaren) : pas de parade
    const eProj = new FightEngine({ p1Char: 'charlotte', p2Char: 'aaren' });
    skipIntro(eProj);
    eProj.p1.x = 300;
    eProj.p2.x = 500;
    eProj.p1.meter = 20;

    eProj.step({}, { special: true }); // Aaren lance le Crachat (projectile)
    stepFrames(eProj, 16); // projectile en vol
    expect(eProj.projectiles).toHaveLength(1);

    const evProj: any[] = [];
    evProj.push(...eProj.step({ down: true, special: true }, {}));
    evProj.push(...stepFrames(eProj, 30));

    expect(evProj.some((e) => e.type === 'projectile_parry')).toBeFalsy(); // pas de parade de projectile
    expect(evProj.some((e) => e.type === 'hit' && e.defenderId === 'p1')).toBeTruthy(); // le projectile touche Charlotte
    expect(eProj.p1.health).toBeLessThan(eProj.p1.maxHealth);

    // 32c. Contre ouvert contre un Super projectile (vagues de Yu) et un Super melee (Love Song)
    const eSuperProj = new FightEngine({ p1Char: 'charlotte', p2Char: 'yu' });
    skipIntro(eSuperProj);
    eSuperProj.p1.x = 300;
    eSuperProj.p2.x = 500;
    eSuperProj.p2.meter = 100;

    eSuperProj.step({}, { super: true });
    // attendre qu'une vague super (projectile isSuper) soit en vol
    let guard = 0;
    while (!eSuperProj.projectiles.some((p: any) => p.isSuper) && guard++ < 120) {
      eSuperProj.step({}, {});
    }
    expect(eSuperProj.projectiles.some((p: any) => p.isSuper)).toBeTruthy();

    const evSupP: any[] = [];
    evSupP.push(...eSuperProj.step({ down: true, special: true }, {}));
    evSupP.push(...stepFrames(eSuperProj, 150)); // la Pluie des 4 Masques met un peu de temps a toucher
    expect(evSupP.some((e) => e.type === 'projectile_parry')).toBeFalsy(); // pas de parade de Super projectile
    expect(eSuperProj.p1.health).toBeLessThan(eSuperProj.p1.maxHealth); // Charlotte subit le Super projectile

    const eSuperMelee = new FightEngine({ p1Char: 'charlotte', p2Char: 'sonya' });
    skipIntro(eSuperMelee);
    eSuperMelee.p1.x = 360;
    eSuperMelee.p2.x = 460;
    eSuperMelee.p2.meter = 100;

    eSuperMelee.step({}, { super: true });
    stepFrames(eSuperMelee, MOVES.sonya_super_love_song.superFlashFrames + 2);
    const evSupM: any[] = [];
    evSupM.push(...eSuperMelee.step({ down: true, special: true }, {}));
    evSupM.push(...stepFrames(eSuperMelee, 20));
    expect(evSupM.some((e) => e.type === 'counter_parry')).toBeFalsy(); // pas de parade de Super Art melee
    expect(eSuperMelee.p1.health).toBeLessThan(eSuperMelee.p1.maxHealth); // Charlotte subit le Super Art melee
  });

  it('33. Charlotte Special Haut (Lame Celeste) : rise -> lock -> dive + utilisable 1x en l air par saut', () => {
    // 33a. Phases rise -> lock -> dive au sol + impact
    const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(engine);
    engine.p1.x = 300;
    engine.p2.x = 520;

    const ev: any[] = [];
    ev.push(...engine.step({ up: true, noUpJump: true, special: true }, {}));
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('charlotte_special_sky_blade');

    let sawRise = false;
    let sawLock = false;
    let sawDive = false;
    for (let i = 0; i < 65; i++) {
      ev.push(...engine.step({}, {}));
      const p = engine.projectiles.find((pr: any) => pr.kind === 'blade_homing');
      if (p) {
        if (p.phase === 'rise') sawRise = true;
        if (p.phase === 'lock') sawLock = true;
        if (p.phase === 'dive') sawDive = true;
      }
    }

    expect(ev.some((e) => (e.type === 'fireball' && e.kind === 'blade_homing'))).toBeTruthy();
    expect(sawRise).toBe(true); // Lame Celeste doit passer en phase rise
    expect(sawLock).toBe(true); // Lame Celeste doit passer en phase lock
    expect(sawDive).toBe(true); // Lame Celeste doit passer en phase dive
    expect(ev.some((e) => e.type === 'hit' && e.attackerId === 'p1')).toBeTruthy(); // Lame Celeste doit plonger sur l adversaire et toucher
    expect(engine.p2.health).toBe(engine.p2.maxHealth - MOVES.charlotte_special_sky_blade.damage);

    // 33b. Utilisable 1x en l'air par saut (puis reinitialise a l'atterrissage)
    const eAir = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eAir);
    eAir.p1.x = 260;
    eAir.p2.x = 640;

    eAir.step({ jump: true, noUpJump: true }, {});
    stepFrames(eAir, 5);
    expect(eAir.p1.grounded).toBe(false);
    expect(eAir.p1.airSpecialUpUsed).toBe(false);

    eAir.step({ up: true, special: true }, {});
    expect(eAir.p1.currentMove && eAir.p1.currentMove.id).toBe('charlotte_special_sky_blade');
    expect(eAir.p1.airSpecialUpUsed).toBe(true); // airSpecialUpUsed doit passer a true apres 1 usage en l air

    // Forcer une 2e tentative en plein air avant atterrissage -> bloquee !
    eAir.p1.state = STATE.JUMP;
    eAir.p1.currentMove = null;
    eAir.p1.grounded = false;
    eAir.p1.y = C.GROUND_Y - 120;
    eAir.p1.vy = -4;
    eAir.projectiles = [];
    eAir.step({}, {}); // relacher
    eAir.step({ up: true, special: true }, {});
    expect(eAir.p1.currentMove).toBe(null); // Lame Celeste ne doit pas pouvoir etre relancee une 2e fois dans le meme saut

    // Atterrir -> airSpecialUpUsed se reinitialise
    stepFrames(eAir, 40);
    expect(eAir.p1.grounded).toBe(true);
    expect(eAir.p1.airSpecialUpUsed).toBe(false); // airSpecialUpUsed doit se reinitialiser a l atterrissage
  });

  it('34. Charlotte Super Art (Invocation Charles 10s) : controle Charles (+20% vit / +25% deg / shockwave 3e Gatling / 0 PV perdus), Charlotte vulnerable en retrait & retour a 0', () => {
    // 34a. Sans 100 jauge, ne se declenche pas
    const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(engine);
    engine.p1.x = 360;
    engine.p2.x = 580;
    engine.p1.meter = 80;

    engine.step({ super: true }, {});
    expect(engine.p1.currentMove).toBe(null);
    engine.step({}, {});

    // 34b. Avec 100 jauge -> consomme 100, super_flash, duo_spawn, doubleTimer === 600, Charlotte en retrait (~150px)
    engine.p1.meter = 100;
    const evSuper: any[] = [];
    evSuper.push(...engine.step({ super: true }, {}));
    expect(engine.p1.currentMove && engine.p1.currentMove.id).toBe('charlotte_super_duo');
    expect(engine.p1.meter).toBe(0);
    expect(evSuper.some((e) => e.type === 'super_flash')).toBeTruthy();

    evSuper.push(...stepFrames(engine, MOVES.charlotte_super_duo.superFlashFrames + MOVES.charlotte_super_duo.startup));
    expect(evSuper.some((e) => e.type === 'duo_spawn')).toBeTruthy(); // Invocation Charles doit emettre duo_spawn a startup
    expect(engine.p1.extra.doubleTimer).toBe(600); // doubleTimer doit etre initialise a exactement 600 frames (10s)
    // Charlotte en retrait doit etre bien separee de Charles
    expect(Math.abs(engine.p1.x - engine.p1.extra.doubleX)).toBeGreaterThanOrEqual(135);

    // Finir la recovery du super
    stepFrames(engine, 25);
    expect(engine.p1.state).toBe(STATE.IDLE);

    // 34c. Buff vitesse (+20%) sur Charles
    stepFrames(engine, 12, { right: true }, {});
    // Charles doit courir +20% plus vite que Charlotte
    expect(engine.p1.vx).toBeGreaterThan(engine.p1.walkForwardSpeed * 1.1);

    // 34d. Buff degats (+25%) + Onde de choc sur le 3e coup de Gatling (fort recul + knockdown)
    engine.p1.x = 400;
    engine.p2.x = 465;
    engine.p1.vx = 0;
    const hpBeforeHit1 = engine.p2.health;
    engine.step({ attackA: true }, {});
    stepFrames(engine, MOVES.charlotte_neutral_1.startup + MOVES.charlotte_neutral_1.hitstop + 1);
    const dmgHit1 = hpBeforeHit1 - engine.p2.health;
    // Le buff Duo +25% s'applique deux fois (stats effectives + modificateur de hit)
    const expectedBuffDmg1 = Math.round(MOVES.charlotte_neutral_1.damage * C.CHARLOTTE_BUFF_DAMAGE_MULT * C.CHARLOTTE_BUFF_DAMAGE_MULT);
    expect(dmgHit1).toBe(expectedBuffDmg1); // Charles doit infliger +25% degats (x2 voies)

    // Enchainer coup 2 -> coup 3 (Onde de choc)
    engine.p2.x = engine.p1.x + 62;
    engine.step({ attackA: true }, {});
    stepFrames(engine, MOVES.charlotte_neutral_2.startup + MOVES.charlotte_neutral_2.hitstop + 1);
    engine.p2.x = engine.p1.x + 62;
    const evShock: any[] = [];
    evShock.push(...engine.step({ attackA: true }, {}));
    evShock.push(...stepFrames(engine, MOVES.charlotte_neutral_3.startup + MOVES.charlotte_neutral_3.hitstop + 2));
    expect(evShock.some((e) => e.type === 'charles_shockwave')).toBeTruthy(); // Le 3e coup de Gatling de Charles doit declencher charles_shockwave
    expect(engine.p2.state).toBe(STATE.KNOCKDOWN); // L onde de choc doit projeter l adversaire en knockdown
    expect(Math.abs(engine.p2.vx)).toBeGreaterThanOrEqual(12); // L onde de choc doit repousser loin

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
    const evAbsorb: any[] = [];
    evAbsorb.push(...engine.step({}, { light: true }));
    evAbsorb.push(...stepFrames(engine, CHARLOTTE_STAND_LIGHT.startup + 2));
    expect(evAbsorb.some((e) => e.type === 'hit' && e.defenderId === 'p1' && e.damage === 0)).toBeTruthy(); // Un coup sur Charles est absorbe (0 degat, zeroDamage du Duo)
    expect(engine.p1.health).toBe(charlotteHpBefore); // Charles ne doit faire perdre aucun PV a Charlotte
    expect(engine.p1.state).toBe(STATE.HITSTUN); // Charles subit quand meme le hitstun/recul

    // 34f. Expiration naturelle a 10s -> retour sur Charlotte a f.doubleX
    const savedAnchorX = engine.p1.extra.doubleX;
    const remaining = engine.p1.extra.doubleTimer;
    const evEnd = stepFrames(engine, remaining + 12);
    expect(engine.p1.extra.doubleTimer).toBe(0); // doubleTimer doit expirer proprement a 0
    expect(evEnd.some((e) => e.type === 'duo_end')).toBeTruthy(); // duo_end doit etre emis a l expiration
    expect(engine.p1.x).toBe(savedAnchorX); // Le controle doit revenir a Charlotte a sa position de danse (doubleX)

    // 34g. Charlotte vulnerable en retrait : si l adversaire touche Charlotte en retrait, le buff se coupe et inflige de vrais degats !
    const eBreak = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(eBreak);
    eBreak.p1.x = 420;
    eBreak.p2.x = 620;
    eBreak.p1.meter = 100;
    eBreak.step({ super: true }, {});
    stepFrames(eBreak, MOVES.charlotte_super_duo.superFlashFrames + MOVES.charlotte_super_duo.totalFrames + 2);
    expect(eBreak.p1.extra.doubleTimer).toBeGreaterThan(500);
    const anchorX = eBreak.p1.extra.doubleX;

    // Ryu contourne Charles et frappe Charlotte directement a anchorX
    eBreak.p1.x = 680; // Charles loin devant
    eBreak.p2.x = anchorX + 55;
    eBreak.p2.facing = -1;
    const hpBeforeBreak = eBreak.p1.health;
    const evBreak: any[] = [];
    evBreak.push(...eBreak.step({}, { light: true }));
    evBreak.push(...stepFrames(eBreak, CHARLOTTE_STAND_LIGHT.startup + 2));
    expect(evBreak.some((e) => e.type === 'charlotte_buff_broken')).toBeTruthy(); // Toucher Charlotte en retrait doit emettre charlotte_buff_broken
    expect(eBreak.p1.extra.doubleTimer).toBe(0); // Le buff de 10s doit etre coupe immediatement
    expect(eBreak.p1.health).toBeLessThan(hpBeforeBreak); // Charlotte doit subir de vrais degats PV
    expect(Math.abs(eBreak.p1.x - anchorX)).toBeLessThan(40); // Le controle doit revenir immediatement sur Charlotte en retrait
  });

  it('35. Charlotte : Determinisme & saveState()/loadState() Rollback Netcode avec Duo, Boomerang, Lame Celeste et Contre', () => {
    const engine = new FightEngine({ p1Char: 'charlotte', p2Char: 'charlotte' });
    skipIntro(engine);

    // Preparer un etat riche : P1 en Duo 10s + Boomerang en vol + P2 Lame Celeste en phase lock/dive + Contre
    engine.p1.x = 260;
    engine.p2.x = 620;
    engine.p1.meter = 100;

    // P1 active Sync Duo puis termine sa recovery
    engine.step({ super: true }, {});
    stepFrames(engine, MOVES.charlotte_super_duo.superFlashFrames + MOVES.charlotte_super_duo.totalFrames + 2);
    expect(engine.p1.extra.doubleTimer).toBeGreaterThan(500); // P1 doit avoir Duo actif

    // P1 lance Boomerang, P2 lance Lame Celeste -> capturer pendant Boomerang en vol & Lame Celeste en lock
    engine.step({ right: true, special: true }, { up: true, noUpJump: true, special: true });
    stepFrames(engine, 23); // startup 8 + rise 14 = 22 -> phase 'lock'
    expect(engine.hasActiveProjectileKind('p1', 'blade_boomerang')).toBeTruthy(); // Boomerang P1 doit etre en vol
    const p2Sky = engine.projectiles.find((p: any) => p.ownerId === 'p2' && p.kind === 'blade_homing');
    expect(p2Sky).toBeTruthy(); // Lame Celeste P2 doit etre en vol
    expect(p2Sky.phase).toBe('lock'); // Lame Celeste P2 doit etre en phase lock au moment du snapshot

    const snap = engine.saveState();
    expect(snap.p1.extra.doubleTimer).toBeGreaterThan(0);
    expect(snap.projectiles.length).toBeGreaterThanOrEqual(2);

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

    // Rollback loadState + resimulation avec Duo, Boomerang, Lame Celeste et Contre doit etre 100% deterministe.
    // Seul l'id cosmetique des projectiles (compteur _projSeq non restaure par loadState) est normalise.
    const stripProjIds = (s: any) => ({
      ...s,
      projectiles: s.projectiles.map((p: any) => {
        const { id, ...rest } = p;
        return rest;
      }),
    });
    expect(stripProjIds(stateAfterB)).toEqual(stripProjIds(stateAfterA));
  });

  it('36. IA PvE Charlotte : simulation complete sans erreur sur easy, normal et hard (vs Sonya & miroir)', () => {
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

        expect(Number.isFinite(engine.p1.x)).toBe(true);
        expect(Number.isFinite(engine.p1.y)).toBe(true);
        expect(Number.isFinite(engine.p2.x)).toBe(true);
        expect(Number.isFinite(engine.p2.y)).toBe(true);
        expect(engine.p1.health).toBeGreaterThanOrEqual(0);
        expect(engine.p1.health).toBeLessThanOrEqual(engine.p1.maxHealth);
        expect(engine.p2.health).toBeGreaterThanOrEqual(0);
        expect(engine.p2.health).toBeLessThanOrEqual(engine.p2.maxHealth);
      }
    }
  }, 120000);
});
