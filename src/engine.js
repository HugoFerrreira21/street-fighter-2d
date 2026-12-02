(function (root) {
  'use strict';

  const C =
    typeof module !== 'undefined' && module.exports
      ? require('./constants')
      : root.SF.CONSTANTS;
  const MOVES =
    typeof module !== 'undefined' && module.exports
      ? require('./moves')
      : root.SF.MOVES;
  const CHARACTERS =
    typeof module !== 'undefined' && module.exports
      ? require('./characters')
      : root.SF.CHARACTERS;

  const { STATE, PHASE } = C;

  /**
   * Coup dédié aux flèches du Double Fantomatique (Renard Haut) : vrais dégâts
   * et hitstun normal. Vit volontairement hors du registre MOVES : ce coup
   * n'est jamais déclenché par une entrée joueur, il n'a donc ni clip 3D ni
   * entrée dans MOVE_CLIP_MAP (les tests wiring comptent 33 coups jouables).
   * Le stun de 1,5 s du double est appliqué UNE fois par invocation par le
   * moteur (flag yuGhostStunUsed), jamais par cette frame data.
   */
  const YU_FOX_GHOST_SHOT_MOVE = {
    id: 'yu_fox_ghost_shot',
    name: 'Flèche Fantôme',
    category: 'special',
    hitLevel: 'mid',
    damage: 16,
    chipDamage: 2,
    hitstun: 14,
    blockstun: 8,
    hitstop: 4,
    knockdown: false,
    pushbackHit: 3,
    pushbackBlock: 3,
    meterGainHit: 0,
    meterGainBlock: 0,
    meterGainWhiff: 0,
    cancelable: false,
  };

  /**
   * Coup dédié à la riposte du Clone Leurre (Renard Bas) : flèche orange
   * rapide à bout portant qui inflige ses 38 dégâts normaux. Vit volontairement
   * hors du registre MOVES (le set reste à 33 coups jouables = 33 clips 3D) :
   * ce coup n'est jamais déclenché par une entrée joueur.
   */
  const YU_FOX_DECOY_SHOT_MOVE = {
    id: 'yu_fox_decoy_shot',
    name: 'Riposte du Leurre',
    category: 'special',
    hitLevel: 'mid',
    damage: 38,
    chipDamage: 6,
    hitstun: 18,
    blockstun: 11,
    hitstop: 6,
    knockdown: false,
    pushbackHit: 5,
    pushbackBlock: 4,
    meterGainHit: 0,
    meterGainBlock: 0,
    meterGainWhiff: 0,
    cancelable: false,
  };

  function emptyInput() {
    return {
      left: false,
      right: false,
      up: false,
      jump: false,
      noUpJump: false,
      down: false,
      light: false,
      heavy: false,
      special: false,
      super: false,
      dodge: false,
      shield: false,
      attackA: false,
    };
  }

  function cloneInput(inp) {
    return {
      left: Boolean(inp.left),
      right: Boolean(inp.right),
      up: Boolean(inp.up),
      jump: Boolean(inp.jump),
      noUpJump: Boolean(inp.noUpJump),
      down: Boolean(inp.down),
      light: Boolean(inp.light),
      heavy: Boolean(inp.heavy),
      special: Boolean(inp.special),
      super: Boolean(inp.super),
      dodge: Boolean(inp.dodge),
      shield: Boolean(inp.shield),
      attackA: Boolean(inp.attackA),
    };
  }

  function snapshotFighter(f) {
    const sa = f.spotlightAnchor;
    return {
      id: f.id,
      charId: f.charId,
      name: f.name,
      color: f.color,
      accent: f.accent,
      secondary: f.secondary,
      hairColor: f.hairColor,
      skinColor: f.skinColor,
      hasNose: f.hasNose,
      walkForwardSpeed: f.walkForwardSpeed,
      walkBackwardSpeed: f.walkBackwardSpeed,
      jumpVelocity: f.jumpVelocity,
      jumpForwardSpeed: f.jumpForwardSpeed,
      jumpBackwardSpeed: f.jumpBackwardSpeed,
      x: f.x,
      y: f.y,
      vx: f.vx,
      vy: f.vy,
      facing: f.facing,
      grounded: f.grounded,
      maxHealth: f.maxHealth,
      health: f.health,
      displayHealth: f.displayHealth,
      meter: f.meter,
      roundsWon: f.roundsWon,
      state: f.state,
      stateFrame: f.stateFrame,
      stunFrames: f.stunFrames,
      invulnFrames: f.invulnFrames,
      airDodgeUsed: f.airDodgeUsed,
      airSpecialUpUsed: f.airSpecialUpUsed,
      rollDir: f.rollDir,
      bewitchedFrames: f.bewitchedFrames,
      confusedFrames: f.confusedFrames,
      wrappedFrames: f.wrappedFrames,
      charmStunActive: f.charmStunActive,
      charmComboBonus: f.charmComboBonus,
      tripKnockdownTimer: f.tripKnockdownTimer,
      spotlightDir: f.spotlightDir,
      spotlightAnchor: sa ? { x: sa.x, y: sa.y, life: sa.life, maxLife: sa.maxLife } : null,
      doubleTimer: f.doubleTimer,
      doubleMaxTimer: f.doubleMaxTimer,
      doubleX: f.doubleX,
      doubleY: f.doubleY,
      doubleFacing: f.doubleFacing,
      doubleAttacking: f.doubleAttacking,
      duoSyncHitDone: f.duoSyncHitDone,
      nextDuoHitFrame: f.nextDuoHitFrame,
      counterParriedThisMove: f.counterParriedThisMove,
      yuMask: f.yuMask,
      yuMaskTimer: f.yuMaskTimer,
      yuMaskBroken: f.yuMaskBroken.slice(),
      yuWheelHover: f.yuWheelHover,
      yuWheelHoldFrames: f.yuWheelHoldFrames,
      yuWheelDirKey: f.yuWheelDirKey,
      yuWheelLock: f.yuWheelLock,
      yuWheelRelease: f.yuWheelRelease,
      yuHeavyCharge: f.yuHeavyCharge,
      yuSuperTimer: f.yuSuperTimer,
      yuGhostTimer: f.yuGhostTimer,
      yuGhostShot: f.yuGhostShot,
      yuGhostStunUsed: Boolean(f.yuGhostStunUsed),
      yuGhost: f.yuGhost
        ? {
            x: f.yuGhost.x,
            y: f.yuGhost.y,
            facing: f.yuGhost.facing,
            framesLeft: f.yuGhost.framesLeft,
            shotIn: f.yuGhost.shotIn,
          }
        : null,
      yuEagleMark: f.yuEagleMark
        ? {
            x: f.yuEagleMark.x,
            y: f.yuEagleMark.y,
            framesLeft: f.yuEagleMark.framesLeft,
            shots: f.yuEagleMark.shots,
          }
        : null,
      yuDecoy: f.yuDecoy
        ? { x: f.yuDecoy.x, y: f.yuDecoy.y, framesLeft: f.yuDecoy.framesLeft, facing: f.yuDecoy.facing }
        : null,
      yuClone: f.yuClone
        ? { x: f.yuClone.x, y: f.yuClone.y, framesLeft: f.yuClone.framesLeft, shotIn: f.yuClone.shotIn }
        : null,
      yuPassThrough: f.yuPassThrough,
      slowFrames: f.slowFrames || 0,
      aarenShieldFrames: f.aarenShieldFrames || 0,
      aarenShieldHp: f.aarenShieldHp || 0,
      aarenKoglogTimer: f.aarenKoglogTimer || 0,
      aarenKoglogExitVuln: f.aarenKoglogExitVuln || 0,
      swallowFrames: f.swallowFrames || 0,
      swallowOwnerId: f.swallowOwnerId || null,
      currentMoveId: f.currentMove ? f.currentMove.id : null,
      gatlingChain: f.gatlingChain,
      moveHasHit: f.moveHasHit,
      moveConnected: f.moveConnected,
      moveHitsDone: f.moveHitsDone,
      nextHitFrame: f.nextHitFrame,
      projectileSpawned: f.projectileSpawned,
      pinkCloudSpawned: f.pinkCloudSpawned,
      comboCount: f.comboCount,
      comboTimer: f.comboTimer,
      lastMoveName: f.lastMoveName,
      frameAdvantage: f.frameAdvantage,
      prevInput: cloneInput(f.prevInput),
      dirHistory: f.dirHistory.slice(),
      inputBuffer: cloneInputBuffer(f.inputBuffer),
    };
  }

  function createEmptyInputBuffer() {
    return {
      light: 0,
      heavy: 0,
      special: 0,
      super: 0,
      attackA: 0,
      jump: 0,
      dodge: 0,
    };
  }

  function cloneInputBuffer(buf) {
    if (!buf) return createEmptyInputBuffer();
    return {
      light: buf.light || 0,
      heavy: buf.heavy || 0,
      special: buf.special || 0,
      super: buf.super || 0,
      attackA: buf.attackA || 0,
      jump: buf.jump || 0,
      dodge: buf.dodge || 0,
    };
  }

  function restoreFighter(target, snap) {
    const def = CHARACTERS[snap.charId] || CHARACTERS.ryu;
    target.id = snap.id;
    target.charId = snap.charId;
    target.name = snap.name;
    target.color = snap.color;
    target.accent = snap.accent;
    target.secondary = snap.secondary;
    target.hairColor = snap.hairColor;
    target.skinColor = snap.skinColor;
    target.hasNose = snap.hasNose;
    target.walkForwardSpeed = snap.walkForwardSpeed;
    target.walkBackwardSpeed = snap.walkBackwardSpeed;
    target.jumpVelocity = snap.jumpVelocity;
    target.jumpForwardSpeed = snap.jumpForwardSpeed;
    target.jumpBackwardSpeed = snap.jumpBackwardSpeed;
    target.moveMap = def.moves;
    target.x = snap.x;
    target.y = snap.y;
    target.vx = snap.vx;
    target.vy = snap.vy;
    target.facing = snap.facing;
    target.grounded = snap.grounded;
    target.maxHealth = snap.maxHealth;
    target.health = snap.health;
    target.displayHealth = snap.displayHealth;
    target.meter = snap.meter;
    target.roundsWon = snap.roundsWon;
    target.state = snap.state;
    target.stateFrame = snap.stateFrame;
    target.stunFrames = snap.stunFrames;
    target.invulnFrames = snap.invulnFrames;
    target.airDodgeUsed = snap.airDodgeUsed;
    target.airSpecialUpUsed = snap.airSpecialUpUsed;
    target.rollDir = snap.rollDir;
    target.bewitchedFrames = snap.bewitchedFrames;
    target.confusedFrames = snap.confusedFrames;
    target.wrappedFrames = snap.wrappedFrames;
    target.charmStunActive = snap.charmStunActive;
    target.charmComboBonus = snap.charmComboBonus;
    target.tripKnockdownTimer = snap.tripKnockdownTimer;
    target.spotlightDir = snap.spotlightDir;
    const sa = snap.spotlightAnchor;
    target.spotlightAnchor = sa ? { x: sa.x, y: sa.y, life: sa.life, maxLife: sa.maxLife } : null;
    target.doubleTimer = snap.doubleTimer;
    target.doubleMaxTimer = snap.doubleMaxTimer;
    target.doubleX = snap.doubleX;
    target.doubleY = snap.doubleY;
    target.doubleFacing = snap.doubleFacing;
    target.doubleAttacking = snap.doubleAttacking;
    target.duoSyncHitDone = snap.duoSyncHitDone;
    target.nextDuoHitFrame = snap.nextDuoHitFrame;
    target.counterParriedThisMove = snap.counterParriedThisMove;
    target.yuMask = snap.yuMask === undefined ? -1 : snap.yuMask;
    target.yuMaskTimer = snap.yuMaskTimer || 0;
    target.yuMaskBroken = Array.isArray(snap.yuMaskBroken)
      ? snap.yuMaskBroken.slice(0, 4)
      : [false, false, false, false];
    target.yuWheelHover = snap.yuWheelHover === undefined ? -1 : snap.yuWheelHover;
    target.yuWheelHoldFrames = snap.yuWheelHoldFrames || 0;
    target.yuWheelDirKey = snap.yuWheelDirKey || '';
    target.yuWheelLock = snap.yuWheelLock || 0;
    target.yuWheelRelease = snap.yuWheelRelease || '';
    target.yuHeavyCharge = snap.yuHeavyCharge || 0;
    target.yuSuperTimer = snap.yuSuperTimer || 0;
    target.yuGhostTimer = snap.yuGhostTimer || 0;
    target.yuGhostShot = snap.yuGhostShot || 0;
    target.yuGhostStunUsed = Boolean(snap.yuGhostStunUsed);
    target.yuGhost = snap.yuGhost
      ? {
          x: snap.yuGhost.x,
          y: snap.yuGhost.y,
          facing: snap.yuGhost.facing === undefined ? 1 : snap.yuGhost.facing,
          framesLeft: snap.yuGhost.framesLeft,
          shotIn: snap.yuGhost.shotIn,
        }
      : null;
    target.yuEagleMark = snap.yuEagleMark
      ? {
          x: snap.yuEagleMark.x,
          y: snap.yuEagleMark.y,
          framesLeft: snap.yuEagleMark.framesLeft,
          shots: snap.yuEagleMark.shots,
        }
      : null;
    target.yuDecoy = snap.yuDecoy
      ? {
          x: snap.yuDecoy.x,
          y: snap.yuDecoy.y,
          framesLeft: snap.yuDecoy.framesLeft,
          facing: snap.yuDecoy.facing === undefined ? 1 : snap.yuDecoy.facing,
        }
      : null;
    target.yuClone = snap.yuClone
      ? { x: snap.yuClone.x, y: snap.yuClone.y, framesLeft: snap.yuClone.framesLeft, shotIn: snap.yuClone.shotIn }
      : null;
    target.yuPassThrough = snap.yuPassThrough || 0;
    target.slowFrames = snap.slowFrames || 0;
    target.aarenShieldFrames = snap.aarenShieldFrames || 0;
    target.aarenShieldHp = snap.aarenShieldHp || 0;
    target.aarenKoglogTimer = snap.aarenKoglogTimer || 0;
    target.aarenKoglogExitVuln = snap.aarenKoglogExitVuln || 0;
    target.swallowFrames = snap.swallowFrames || 0;
    target.swallowOwnerId = snap.swallowOwnerId || null;
    target.currentMove = snap.currentMoveId ? (MOVES[snap.currentMoveId] || null) : null;
    target.gatlingChain = snap.gatlingChain;
    target.moveHasHit = snap.moveHasHit;
    target.moveConnected = snap.moveConnected;
    target.moveHitsDone = snap.moveHitsDone;
    target.nextHitFrame = snap.nextHitFrame;
    target.projectileSpawned = snap.projectileSpawned;
    target.pinkCloudSpawned = snap.pinkCloudSpawned;
    target.comboCount = snap.comboCount;
    target.comboTimer = snap.comboTimer;
    target.lastMoveName = snap.lastMoveName;
    target.frameAdvantage = snap.frameAdvantage;
    target.prevInput = cloneInput(snap.prevInput);
    target.dirHistory = snap.dirHistory.slice();
    target.inputBuffer = cloneInputBuffer(snap.inputBuffer);
  }

  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /** Graine déterministe par masque (vagues du Super) : aucun Math.random dans la simulation. */
  function hashMask(mask) {
    return { bear: 1, wolf: 2, eagle: 3, fox: 4 }[mask] || 1;
  }

  /**
   * Calcule la direction numpad relative a l'orientation du combattant (facing: 1 ou -1)
   * 7 8 9
   * 4 5 6   (6 = avant, 4 = arriere, 2 = bas, 8 = haut)
   * 1 2 3
   */
  function getNumpadDir(input, facing) {
    const forward = facing === 1 ? input.right : input.left;
    const back = facing === 1 ? input.left : input.right;
    const x = (forward ? 1 : 0) - (back ? 1 : 0);
    const y = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    return 5 + x + y * 3;
  }

  function createFighter(id, x, facing, charId, isMirrorP2 = false) {
    const def = CHARACTERS[charId] || CHARACTERS.ryu;
    const defaultP2Ryu = id === 'p2' && def.id === 'ryu';
    const color = defaultP2Ryu
      ? '#fb7185'
      : isMirrorP2
        ? '#c084fc'
        : def.color;
    const accent = defaultP2Ryu
      ? '#ffe4e6'
      : isMirrorP2
        ? '#f3e8ff'
        : def.accent;

    return {
      id,
      charId: def.id,
      name: `${id.toUpperCase()} · ${def.name}`,
      color,
      accent,
      secondary: def.secondary,
      hairColor: def.hairColor,
      skinColor: def.skinColor,
      hasNose: def.hasNose !== false,

      walkForwardSpeed: def.walkForwardSpeed,
      walkBackwardSpeed: def.walkBackwardSpeed,
      jumpVelocity: def.jumpVelocity,
      jumpForwardSpeed: def.jumpForwardSpeed,
      jumpBackwardSpeed: def.jumpBackwardSpeed,
      moveMap: def.moves,

      x,
      y: C.GROUND_Y,
      vx: 0,
      vy: 0,
      facing,
      grounded: true,

      maxHealth: def.maxHealth,
      health: def.maxHealth,
      displayHealth: def.maxHealth,
      meter: 0,
      roundsWon: 0,

      state: STATE.IDLE,
      stateFrame: 0,
      stunFrames: 0,
      invulnFrames: 0,

      // Esquives (Roulade & Air Dodge)
      airDodgeUsed: false,
      airSpecialUpUsed: false,
      rollDir: 0,

      // Statuts speciaux (Sonya Nuage Rose / Lasso / Love Song Stun 5s / Whip Trip)
      bewitchedFrames: 0,
      confusedFrames: 0,
      wrappedFrames: 0,
      charmStunActive: false,
      charmComboBonus: false,
      tripKnockdownTimer: 0,
      spotlightDir: 0,
      spotlightAnchor: null,

      // Statuts speciaux (Charlotte Sync Duo 10s / Contre)
      doubleTimer: 0,
      doubleMaxTimer: C.CHARLOTTE_DOUBLE_DURATION,
      doubleX: x,
      doubleY: C.GROUND_Y,
      doubleFacing: facing,
      doubleAttacking: false,
      duoSyncHitDone: false,
      nextDuoHitFrame: 0,
      counterParriedThisMove: false,

      // Statuts speciaux Yu (Artémis · The Hunter — masques temporaires 5 s)
      yuMask: -1, // index du masque porte (-1 = aucun)
      yuMaskTimer: 0, // frames restantes avant bris (YU_MASK_DURATION_FRAMES)
      yuMaskBroken: [false, false, false, false], // masques brises = indisponibles pour le round
      yuWheelHover: -1, // masque survole dans la roue crantee
      yuWheelHoldFrames: 0, // frames de maintien de la direction pointee
      yuWheelDirKey: '', // direction actuellement pointee
      yuWheelLock: 0, // frames d'entrees avalees apres validation
      yuWheelRelease: '', // direction a relacher avant de reprendre le controle
      yuHeavyCharge: 0, // recharge de la fleche lourde (masque Ours)
      yuSuperTimer: 0, // Pluie des 4 Masques en cours
      yuGhostTimer: 0, // double fantomatique (Renard haut) — synchronisé sur yuGhost
      yuGhostShot: 0,
      yuGhostStunUsed: false, // stun 1,5 s du double : appliqué une seule fois par invocation
      yuGhost: null, // double fantomatique IMMOBILE : position de spawn fixe (rollback-safe)
      yuEagleMark: null, // marque de l'Œil de l'Aigle posée au sol (rollback-safe)
      yuDecoy: null, // clone leurre immobile (Renard bas)
      yuClone: null, // clone de la feinte dans le dos (Renard cote)
      yuPassThrough: 0, // frames de traversee de l'adversaire (cross-up)

      // Statuts speciaux Aaren & Bimi (Koglog) + slow generique
      slowFrames: 0,
      aarenShieldFrames: 0,
      aarenShieldHp: 0,
      aarenKoglogTimer: 0,
      aarenKoglogExitVuln: 0,
      swallowFrames: 0,
      swallowOwnerId: null,

      currentMove: null,
      gatlingChain: 0,
      moveHasHit: false,
      moveConnected: false,
      moveHitsDone: 0,
      nextHitFrame: 0,
      projectileSpawned: false,
      pinkCloudSpawned: false,

      comboCount: 0,
      comboTimer: 0,
      lastMoveName: '',
      frameAdvantage: 0,

      prevInput: emptyInput(),
      dirHistory: [],
      inputBuffer: createEmptyInputBuffer(),
    };
  }

  class FightEngine {
    constructor(options = {}) {
      this.p1CharId = options.p1Char || 'ryu';
      this.p2CharId = options.p2Char || 'ryu';
      this.resetMatch();
    }

    setCharacters(p1CharId, p2CharId) {
      this.p1CharId = CHARACTERS[p1CharId] ? p1CharId : 'ryu';
      this.p2CharId = CHARACTERS[p2CharId] ? p2CharId : 'ryu';
      this.resetMatch();
    }

    _getMove(f, slot) {
      const moveId = f.moveMap && f.moveMap[slot];
      if (!moveId) return null;
      if (Array.isArray(moveId)) {
        return MOVES[moveId[0]] || null;
      }
      // Coups dépendants du masque porté (Yu) : { byMask: [ours, loup, aigle, renard] }
      if (typeof moveId === 'object' && Array.isArray(moveId.byMask)) {
        const idx = f.yuMask;
        if (idx === undefined || idx < 0) return null; // aucun masque porté : spécial indisponible
        const id = moveId.byMask[idx];
        return id ? MOVES[id] || null : null;
      }
      return MOVES[moveId] || null;
    }

    _getGatlingMove(f, dir, step) {
      if (f.charId === 'aaren' && (f.aarenKoglogTimer || 0) > 0) {
        const kId = f.moveMap && f.moveMap[`koglog_${dir}`];
        if (kId && MOVES[kId]) return MOVES[kId];
      }
      const list = f.moveMap && f.moveMap[`normal_${dir}`];
      if (!Array.isArray(list) || list.length === 0) return null;
      const idx = clamp(step - 1, 0, list.length - 1);
      return MOVES[list[idx]] || null;
    }

    _resolveNormalDir(input) {
      if (input.up) return 'up';
      if (input.down) return 'down';
      if (input.left || input.right) return 'side';
      return 'neutral';
    }

    isFighterInPinkCloud(f) {
      if (!this.pinkClouds || this.pinkClouds.length === 0) return false;
      for (const cloud of this.pinkClouds) {
        if (
          Math.abs(f.x - cloud.x) <= cloud.radiusX &&
          f.y >= C.GROUND_Y - cloud.height
        ) {
          return true;
        }
      }
      return false;
    }

    resetMatch() {
      this.frame = 0;
      this.roundNumber = 1;
      this.phase = PHASE.INTRO;
      this.phaseFrame = 0;
      this.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;

      this.hitstopFrames = 0;
      this.superFlashFrames = 0;
      this.superFlashOwner = null;
      this.shakeFrames = 0;
      this.shakeIntensity = 0;

      this.winnerId = null;
      this.roundWinnerId = null;
      this.endReason = '';

      const isMirror = this.p1CharId === this.p2CharId;
      this.p1 = createFighter('p1', 280, 1, this.p1CharId, false);
      this.p2 = createFighter('p2', 680, -1, this.p2CharId, isMirror);

      this.projectiles = [];
      this.pinkClouds = [];
      this.events = [];
    }

    resetRound() {
      const p1Rounds = this.p1.roundsWon;
      const p2Rounds = this.p2.roundsWon;
      const p1Meter = Math.min(C.MAX_METER, this.p1.meter);
      const p2Meter = Math.min(C.MAX_METER, this.p2.meter);
      const p1Name = this.p1.name;
      const p2Name = this.p2.name;
      const isMirror = this.p1CharId === this.p2CharId;

      this.p1 = createFighter('p1', 280, 1, this.p1CharId, false);
      this.p2 = createFighter('p2', 680, -1, this.p2CharId, isMirror);

      this.p1.name = p1Name;
      this.p2.name = p2Name;
      this.p1.roundsWon = p1Rounds;
      this.p2.roundsWon = p2Rounds;
      this.p1.meter = p1Meter;
      this.p2.meter = p2Meter;

      this.phase = PHASE.INTRO;
      this.phaseFrame = 0;
      this.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;
      this.hitstopFrames = 0;
      this.superFlashFrames = 0;
      this.superFlashOwner = null;
      this.roundWinnerId = null;
      this.endReason = '';
      this.projectiles = [];
      this.pinkClouds = [];
    }

    /**
     * Capture un instantane complet et independant de l'etat mutable du match
     * (deterministe, rapide et sans JSON.stringify, pret pour le Rollback Netcode).
     */
    saveState() {
      const projectiles = new Array(this.projectiles.length);
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        projectiles[i] = {
          id: p.id,
          ownerId: p.ownerId,
          kind: p.kind,
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy || 0,
          width: p.width,
          height: p.height,
          facing: p.facing,
          moveId: p.move ? p.move.id : null,
          hitsRemaining: p.hitsRemaining,
          hitCooldown: p.hitCooldown,
          lifetime: p.lifetime,
          isSuper: p.isSuper,
          color: p.color,
          accent: p.accent,
          phase: p.phase || 'straight',
          phaseTimer: p.phaseTimer || 0,
          originX: p.originX !== undefined ? p.originX : p.x,
          originY: p.originY !== undefined ? p.originY : p.y,
          maxDist: p.maxDist || 0,
          returnSpeed: p.returnSpeed || 0,
          diveSpeed: p.diveSpeed || 0,
          spinAngle: p.spinAngle || 0,
          returnedHitDone: Boolean(p.returnedHitDone),
          duoBoosted: Boolean(p.duoBoosted),
          yuMask: p.yuMask || null,
          unblockable: Boolean(p.unblockable),
          isIllusion: Boolean(p.isIllusion),
          heavy: p.heavy !== undefined ? p.heavy : 1,
          gravity: p.gravity || 0,
          gravityDelay: p.gravityDelay || 0,
          vanishOnGround: Boolean(p.vanishOnGround),
          homing: p.homing ? { x: p.homing.x || 0, y: p.homing.y || 0, frames: p.homing.frames || 0 } : null,
          knockbackCorner: Boolean(p.knockbackCorner),
          launchVy: p.launchVy !== undefined ? p.launchVy : null,
          slamDown: Boolean(p.slamDown),
          groundBurst: p.groundBurst
            ? { width: p.groundBurst.width, height: p.groundBurst.height, life: p.groundBurst.life }
            : null,
          groundBurstDone: Boolean(p.groundBurstDone),
          antiair: Boolean(p.antiair),
          ghostShot: Boolean(p.ghostShot),
          decoyShot: Boolean(p.decoyShot),
          eagleMarkShot: Boolean(p.eagleMarkShot),
          appliesSlow: p.appliesSlow || 0,
        };
      }

      const pinkClouds = new Array(this.pinkClouds.length);
      for (let i = 0; i < this.pinkClouds.length; i++) {
        const c = this.pinkClouds[i];
        const ripples = new Array(c.ripples.length);
        for (let r = 0; r < c.ripples.length; r++) {
          const rp = c.ripples[r];
          ripples[r] = {
            x: rp.x,
            y: rp.y,
            radius: rp.radius,
            life: rp.life,
            maxLife: rp.maxLife,
          };
        }
        pinkClouds[i] = {
          ownerId: c.ownerId,
          x: c.x,
          y: c.y,
          radiusX: c.radiusX,
          height: c.height,
          framesLeft: c.framesLeft,
          maxFrames: c.maxFrames,
          ripples,
        };
      }

      return {
        p1CharId: this.p1CharId,
        p2CharId: this.p2CharId,
        frame: this.frame,
        roundNumber: this.roundNumber,
        phase: this.phase,
        phaseFrame: this.phaseFrame,
        roundTimerFrames: this.roundTimerFrames,
        hitstopFrames: this.hitstopFrames,
        superFlashFrames: this.superFlashFrames,
        superFlashOwner: this.superFlashOwner,
        shakeFrames: this.shakeFrames,
        shakeIntensity: this.shakeIntensity,
        winnerId: this.winnerId,
        roundWinnerId: this.roundWinnerId,
        endReason: this.endReason,
        p1: snapshotFighter(this.p1),
        p2: snapshotFighter(this.p2),
        projectiles,
        pinkClouds,
      };
    }

    /**
     * Restaure l'etat exact du moteur a partir d'un instantane produit par saveState().
     * Clones defensifs inclus : un meme instantane peut etre recharge plusieurs fois sans mutation.
     */
    loadState(snapshot) {
      if (!snapshot) return;
      this.p1CharId = snapshot.p1CharId;
      this.p2CharId = snapshot.p2CharId;
      this.frame = snapshot.frame;
      this.roundNumber = snapshot.roundNumber;
      this.phase = snapshot.phase;
      this.phaseFrame = snapshot.phaseFrame;
      this.roundTimerFrames = snapshot.roundTimerFrames;
      this.hitstopFrames = snapshot.hitstopFrames;
      this.superFlashFrames = snapshot.superFlashFrames;
      this.superFlashOwner = snapshot.superFlashOwner;
      this.shakeFrames = snapshot.shakeFrames;
      this.shakeIntensity = snapshot.shakeIntensity;
      this.winnerId = snapshot.winnerId;
      this.roundWinnerId = snapshot.roundWinnerId;
      this.endReason = snapshot.endReason;

      restoreFighter(this.p1, snapshot.p1);
      restoreFighter(this.p2, snapshot.p2);

      const projectiles = new Array(snapshot.projectiles.length);
      for (let i = 0; i < snapshot.projectiles.length; i++) {
        const p = snapshot.projectiles[i];
        projectiles[i] = {
          id: p.id,
          ownerId: p.ownerId,
          kind: p.kind,
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy || 0,
          width: p.width,
          height: p.height,
          facing: p.facing,
          move: p.moveId ? (MOVES[p.moveId] || null) : null,
          hitsRemaining: p.hitsRemaining,
          hitCooldown: p.hitCooldown,
          lifetime: p.lifetime,
          isSuper: p.isSuper,
          color: p.color,
          accent: p.accent,
          phase: p.phase || 'straight',
          phaseTimer: p.phaseTimer || 0,
          originX: p.originX !== undefined ? p.originX : p.x,
          originY: p.originY !== undefined ? p.originY : p.y,
          maxDist: p.maxDist || 0,
          returnSpeed: p.returnSpeed || 0,
          diveSpeed: p.diveSpeed || 0,
          spinAngle: p.spinAngle || 0,
          returnedHitDone: Boolean(p.returnedHitDone),
          duoBoosted: Boolean(p.duoBoosted),
          yuMask: p.yuMask || null,
          unblockable: Boolean(p.unblockable),
          isIllusion: Boolean(p.isIllusion),
          heavy: p.heavy !== undefined ? p.heavy : 1,
          gravity: p.gravity || 0,
          gravityDelay: p.gravityDelay || 0,
          vanishOnGround: Boolean(p.vanishOnGround),
          homing: p.homing ? { x: p.homing.x || 0, y: p.homing.y || 0, frames: p.homing.frames || 0 } : null,
          knockbackCorner: Boolean(p.knockbackCorner),
          launchVy: p.launchVy !== undefined ? p.launchVy : null,
          slamDown: Boolean(p.slamDown),
          groundBurst: p.groundBurst
            ? { width: p.groundBurst.width, height: p.groundBurst.height, life: p.groundBurst.life }
            : null,
          groundBurstDone: Boolean(p.groundBurstDone),
          antiair: Boolean(p.antiair),
          ghostShot: Boolean(p.ghostShot),
          decoyShot: Boolean(p.decoyShot),
          eagleMarkShot: Boolean(p.eagleMarkShot),
          appliesSlow: p.appliesSlow || 0,
        };
      }
      this.projectiles = projectiles;

      const pinkClouds = new Array(snapshot.pinkClouds.length);
      for (let i = 0; i < snapshot.pinkClouds.length; i++) {
        const c = snapshot.pinkClouds[i];
        const ripples = new Array(c.ripples.length);
        for (let r = 0; r < c.ripples.length; r++) {
          const rp = c.ripples[r];
          ripples[r] = {
            x: rp.x,
            y: rp.y,
            radius: rp.radius,
            life: rp.life,
            maxLife: rp.maxLife,
          };
        }
        pinkClouds[i] = {
          ownerId: c.ownerId,
          x: c.x,
          y: c.y,
          radiusX: c.radiusX,
          height: c.height,
          framesLeft: c.framesLeft,
          maxFrames: c.maxFrames,
          ripples,
        };
      }
      this.pinkClouds = pinkClouds;
      this.events = [];
    }

    getHurtbox(f) {
      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK &&
          f.currentMove &&
          (f.currentMove.id.includes('crouch_') || f.currentMove.normalDir === 'down')) ||
        (f.state === STATE.BLOCKSTUN && f.prevInput.down);

      const height =
        f.state === STATE.KNOCKDOWN || f.state === STATE.KO
          ? 34
          : isCrouching
            ? C.CROUCH_HEIGHT
            : C.STAND_HEIGHT;

      let width =
        f.state === STATE.KNOCKDOWN || f.state === STATE.KO
          ? 110
          : C.HURTBOX_WIDTH;

      let x = f.x - width / 2;
      // Passif d'Aaren & Bimi : Bimi reste lie a Aaren pendant ses attaques d'allonge -> hurtbox etendue vers l'avant
      if (
        f.charId === 'aaren' &&
        f.state === STATE.ATTACK &&
        f.currentMove &&
        f.currentMove.bimiExtendHurtbox
      ) {
        const bonus = C.AAREN_BIMI_EXTEND_HURTBOX_BONUS || 26;
        if (f.facing === -1) x -= bonus;
        width += bonus;
      }

      return {
        x,
        y: f.y - height,
        width,
        height,
      };
    }

    getPushbox(f) {
      return {
        x: f.x - C.PUSHBOX_WIDTH / 2,
        y: f.y - 110,
        width: C.PUSHBOX_WIDTH,
        height: 110,
      };
    }

    getActiveHitbox(f) {
      if (f.state !== STATE.ATTACK || !f.currentMove || !f.currentMove.hitbox) {
        return null;
      }
      const m = f.currentMove;
      const inActive =
        f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active;
      if (!inActive) return null;

      const hb = m.hitbox;
      const duoBonus =
        f.doubleTimer > 0 && m.id !== 'charlotte_super_duo'
          ? C.CHARLOTTE_DUO_RANGE_BONUS
          : 0;
      const width = hb.width + duoBonus;
      const x =
        f.facing === 1
          ? f.x + hb.offsetX
          : f.x - hb.offsetX - width;

      return {
        x,
        y: f.y + hb.offsetY,
        width,
        height: hb.height,
      };
    }

    hasActiveProjectile(ownerId) {
      return this.projectiles.some((p) => p.ownerId === ownerId);
    }

    hasActiveProjectileKind(ownerId, kind) {
      return this.projectiles.some((p) => p.ownerId === ownerId && p.kind === kind);
    }

    hasActiveBladeProjectile(ownerId) {
      return this.projectiles.some(
        (p) =>
          p.ownerId === ownerId &&
          (p.kind === 'blade_boomerang' || p.kind === 'blade_homing')
      );
    }

    _canUseMove(f, move) {
      if (!move) return false;
      if (move.groundedOnly && !f.grounded) {
        return false;
      }
      if (move.aarenTrampoline && !f.grounded) {
        return false;
      }
      // Double Estoc Lourd (requiresBothBlades) : indisponible hors Super Duo si une demi-lame est en vol
      if (
        move.requiresBothBlades &&
        f.doubleTimer <= 0 &&
        this.hasActiveBladeProjectile(f.id)
      ) {
        return false;
      }
      // Flèche lourde de l'Ours : il faut que la recharge soit terminée
      if (move.requiresHeavyArrow && (f.yuHeavyCharge || 0) < C.YU_HEAVY_ARROW_RECHARGE_FRAMES) {
        return false;
      }
      if (move.spawnsProjectile) {
        const kind = move.spawnsProjectile.kind;
        if (kind === 'blade_boomerang' || kind === 'blade_homing') {
          if (this.hasActiveProjectileKind(f.id, kind)) return false;
        } else if (typeof kind === 'string' && kind.startsWith('arrow')) {
          // Toutes les flèches de Yu peuvent coexister : gatling libre
          // (yu_neutral_1 -> 2 -> 3), tirs en rafale et spéciaux/Super en même
          // temps que la Pluie des 4 Masques tourne (4,5 s).
        } else if (this.hasActiveProjectile(f.id)) {
          return false;
        }
      }
      return true;
    }

    _isInCounterWindow(f) {
      if (f.state !== STATE.ATTACK || !f.currentMove || !f.currentMove.counterWindow) {
        return false;
      }
      const cw = f.currentMove.counterWindow;
      return f.stateFrame >= cw.start && f.stateFrame < cw.end;
    }

    getCharlotteAnchorHurtbox(f) {
      if (!f || f.charId !== 'charlotte' || (f.doubleTimer || 0) <= 0) return null;
      const width = C.HURTBOX_WIDTH;
      const height = C.STAND_HEIGHT;
      const ax = f.doubleX !== undefined ? f.doubleX : f.x;
      const ay = C.GROUND_Y;
      return {
        x: ax - width / 2,
        y: ay - height,
        width,
        height,
      };
    }

    _updateDouble(f, opp) {
      if (f.doubleTimer <= 0) {
        f.doubleAttacking = false;
        return;
      }
      // Pendant les 10s, le joueur controle Charles (f.x, f.y) et Charlotte danse en retrait a (f.doubleX, GROUND_Y)
      f.doubleY = C.GROUND_Y;
      if (opp && opp.x !== f.doubleX) {
        f.doubleFacing = opp.x > f.doubleX ? 1 : -1;
      }
      f.doubleAttacking = false;
    }

    _returnControlToCharlotte(f, broken = false) {
      const oldX = f.x;
      const oldY = f.y;
      const anchorX = clamp(
        f.doubleX !== undefined ? f.doubleX : f.x,
        C.STAGE_LEFT,
        C.STAGE_RIGHT
      );
      f.doubleTimer = 0;
      f.doubleAttacking = false;
      f.duoSyncHitDone = false;
      f.nextDuoHitFrame = 0;
      f.x = anchorX;
      f.y = C.GROUND_Y;
      f.vx = 0;
      f.vy = 0;
      f.grounded = true;
      f.facing = f.doubleFacing || f.facing;
      f.currentMove = null;
      f.gatlingChain = 0;
      if (!broken) {
        f.state = STATE.IDLE;
        f.stateFrame = 0;
        f.stunFrames = 0;
        f.invulnFrames = Math.max(f.invulnFrames, 10);
        this.events.push({
          type: 'duo_end',
          ownerId: f.id,
          x: f.x,
          y: f.y - 80,
          oldX,
          oldY,
        });
      }
    }

    /**
     * Equipe un masque de Yu (0=Ours, 1=Loup, 2=Aigle, 3=Renard).
     * Un masque brisé est définitivement indisponible pour le round.
     */
    _equipYuMask(f, index) {
      const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
      if (index < 0 || index >= masks.length) return false;
      if (!f.yuMaskBroken) f.yuMaskBroken = [false, false, false, false];
      if (f.yuMaskBroken[index]) {
        this.events.push({
          type: 'yu_mask_denied',
          ownerId: f.id,
          mask: masks[index],
          index,
          x: f.x,
          y: f.y - 112,
        });
        return false;
      }
      f.yuMask = index;
      f.yuMaskTimer = C.YU_MASK_DURATION_FRAMES || 300;
      f.yuWheelHover = -1;
      this.events.push({
        type: 'yu_mask_change',
        ownerId: f.id,
        mask: masks[index],
        maskName: (C.YU_MASK_NAMES || {})[masks[index]] || masks[index],
        index,
        duration: f.yuMaskTimer,
        x: f.x,
        y: f.y - 112,
      });
      return true;
    }

    /** Le masque porté se brise : il ne pourra plus être réutilisé dans ce round. */
    _breakYuMask(f) {
      const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
      const index = f.yuMask;
      if (index < 0) return;
      if (!f.yuMaskBroken) f.yuMaskBroken = [false, false, false, false];
      f.yuMaskBroken[index] = true;
      f.yuMask = -1;
      f.yuMaskTimer = 0;
      this.events.push({
        type: 'yu_mask_break',
        ownerId: f.id,
        mask: masks[index],
        maskName: (C.YU_MASK_NAMES || {})[masks[index]] || masks[index],
        index,
        x: f.x,
        y: f.y - 112,
      });
    }

    /** Spawn des volées de Yu (flèches simples, lourdes, guidées, mirage, pluie...). */
    _spawnYuShots(f, m) {
      const cfg = m.spawnsProjectile || {};
      const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
      const maskColors = C.YU_MASK_COLORS || {};
      // Sans masque porté : flèche neutre "normal" (bois), sauf masque forcé par le coup
      const mask =
        f.yuMask >= 0
          ? masks[f.yuMask]
          : m.maskIndex !== undefined && m.maskIndex >= 0
            ? masks[m.maskIndex]
            : 'normal';
      // Tir Mirage (Renard) : la position de la VRAIE flèche tourne de façon
      // déterministe entre les hauteurs (rollback-safe, aucun Math.random)
      // pour créer un vrai mix-up haut/milieu/bas lisible par l'adversaire.
      const mirageCount = cfg.miragePick || 0;
      const mirageReal = mirageCount > 0 ? (this.frame + f.stateFrame) % mirageCount : -1;
      // Éventail Mirage (Renard Neutre) : 17 flèches en arc de cercle devant
      // Yù, générées ici à partir de la frame data (vx = facing*17*cos(a),
      // vy = 17*sin(a), angles réguliers de fromDeg à toDeg).
      const fan = cfg.mirageFan || null;
      let fanReal = -1;
      let shots = Array.isArray(cfg.shots) && cfg.shots.length ? cfg.shots : [{}];
      if (fan) {
        const count = Math.max(1, fan.count || 17);
        const fromDeg = fan.fromDeg !== undefined ? fan.fromDeg : -52;
        const toDeg = fan.toDeg !== undefined ? fan.toDeg : 52;
        const fanSpeed = cfg.speed || 17;
        shots = [];
        for (let i = 0; i < count; i++) {
          const deg = fromDeg + ((toDeg - fromDeg) * i) / Math.max(1, count - 1);
          const rad = (deg * Math.PI) / 180;
          shots.push({ fanVx: Math.cos(rad) * fanSpeed, fanVy: Math.sin(rad) * fanSpeed });
        }
        // 1 seule VRAIE flèche, déterministe (rollback-safe), dans les indices
        // centraux touchables (mirageRealRange, ex. [5..11])
        const range = Array.isArray(cfg.mirageRealRange) ? cfg.mirageRealRange : [0, count - 1];
        const lo = Math.min(range[0] || 0, range[1] || 0);
        const hi = Math.max(range[0] || 0, range[1] || 0);
        fanReal = lo + ((this.frame + f.stateFrame) % (hi - lo + 1));
      }
      let fired = 0;

      for (let s = 0; s < shots.length; s++) {
        const shot = shots[s];
        const width = shot.width || cfg.width || 36;
        const height = shot.height || cfg.height || 8;
        const speed = shot.speed !== undefined ? shot.speed : cfg.speed || 12;
        const offsetX = shot.offsetX !== undefined ? shot.offsetX : cfg.offsetX || 46;
        const offsetY = shot.offsetY !== undefined ? shot.offsetY : cfg.offsetY || -88;
        const spawnX = f.x + f.facing * offsetX;
        const spawnY = f.y + offsetY;
        const homing = shot.homing || cfg.homing || null;
        // Mirage : seul le slot désigné (mirageReal ou fanReal) est réel
        const isIllusion = fan
          ? s !== fanReal
          : mirageCount > 0
            ? s !== mirageReal
            : Boolean(shot.illusion);

        const projectile = {
          id: `${f.id}_${this.frame}_yu${s}`,
          ownerId: f.id,
          kind: shot.kind || cfg.kind || 'arrow_simple',
          x: spawnX,
          y: spawnY,
          vx: fan ? f.facing * shot.fanVx : f.facing * speed,
          vy: fan ? shot.fanVy : shot.vy !== undefined ? shot.vy : cfg.vy || 0,
          width,
          height,
          facing: f.facing,
          move: m,
          hitsRemaining: shot.hits || cfg.hits || 1,
          hitCooldown: 0,
          lifetime: (shot.lifetime || cfg.lifetime || 140) | 0,
          isSuper: Boolean(cfg.isSuper),
          unblockable: Boolean(shot.unblockable || cfg.unblockable),
          yuMask: mask,
          color: maskColors[mask] || f.color,
          accent: '#ffffff',
          phase: 'straight',
          phaseTimer: 0,
          originX: spawnX,
          originY: spawnY,
          maxDist: 0,
          returnSpeed: 0,
          diveSpeed: 0,
          spinAngle: 0,
          returnedHitDone: false,
          duoBoosted: false,
          isIllusion,
          heavy: shot.heavy || cfg.heavy || 1,
          gravity: shot.gravity !== undefined ? shot.gravity : cfg.gravity || 0,
          gravityDelay: cfg.gravityDelay || 0,
          vanishOnGround: Boolean(cfg.vanishOnGround),
          homing: homing ? { x: homing.x || 0, y: homing.y || 0, frames: homing.frames || 0 } : null,
          knockbackCorner: Boolean(cfg.knockbackCorner),
          launchVy: cfg.launchVy || null,
          slamDown: Boolean(cfg.slamDown),
          groundBurst: cfg.groundBurst ? Object.assign({}, cfg.groundBurst) : null,
          groundBurstDone: false,
          antiair: Boolean(cfg.antiair),
        };

        if (projectile.isIllusion) {
          // Flèche d'illusion (Renard) : traverse tout, ne touche jamais.
          // En éventail, les illusions gardent EXACTEMENT la même taille et la
          // même vitesse que la vraie flèche (aucun indice visuel).
          projectile.hitsRemaining = 999;
          if (!fan) {
            projectile.width = Math.max(24, projectile.width - 4);
            projectile.height = Math.max(6, projectile.height - 2);
          }
        }

        this.projectiles.push(projectile);
        fired++;
      }

      this.events.push({
        type: 'arrow_shot',
        ownerId: f.id,
        kind: cfg.kind,
        yuMask: mask,
        count: fired,
        x: f.x + f.facing * 44,
        y: f.y - 88,
      });
    }

    /** Flèche tirée par un clone / leurre / double de Yu (Renard). */
    _spawnYuCloneShot(owner, from, target, damage = 0) {
      const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
      const maskColors = C.YU_MASK_COLORS || {};
      const dir = target && target.x < from.x ? -1 : 1;
      const move = MOVES['yu_fox_side'] || MOVES['yu_fox_neutral'];
      const projectile = {
        id: `${owner.id}_${this.frame}_clone`,
        ownerId: owner.id,
        kind: 'arrow_mirage',
        x: from.x,
        y: from.y - 92,
        vx: dir * 17,
        vy: 0,
        width: 34,
        height: 8,
        facing: dir,
        move,
        hitsRemaining: 1,
        hitCooldown: 0,
        lifetime: 46,
        isSuper: false,
        unblockable: false,
        yuMask: 'fox',
        color: maskColors.fox || '#f97316',
        accent: '#ffffff',
        phase: 'straight',
        phaseTimer: 0,
        originX: from.x,
        originY: from.y - 92,
        maxDist: 0,
        returnSpeed: 0,
        diveSpeed: 0,
        spinAngle: 0,
        returnedHitDone: false,
        duoBoosted: false,
        isIllusion: false,
        heavy: 1,
        gravity: 0,
        gravityDelay: 0,
        vanishOnGround: true,
        homing: null,
        knockbackCorner: false,
        launchVy: null,
        slamDown: false,
        groundBurst: null,
        groundBurstDone: false,
      };
      this.projectiles.push(projectile);
      this.events.push({
        type: 'arrow_shot',
        ownerId: owner.id,
        kind: 'arrow_mirage',
        yuMask: 'fox',
        count: 1,
        fromClone: true,
        x: from.x,
        y: from.y - 92,
      });
      return projectile;
    }

    /** Salve du double fantomatique (Renard Haut) : partie du point de spawn FIXE. */
    _spawnYuGhostShot(owner, target) {
      const maskColors = C.YU_MASK_COLORS || {};
      // Le double est IMMOBILE : il ne suit plus Yù, la salve part toujours de
      // la position où il a été invoqué (rollback-safe via f.yuGhost).
      const ghost = owner.yuGhost;
      const ghostX = ghost ? ghost.x : owner.x - owner.facing * 54;
      const ghostY = ghost ? ghost.y - 96 : owner.y - 150;
      const dir = target && target.x < ghostX ? -1 : 1;
      // Coup dédié : vrais dégâts (~16) et hitstun normal — le stun de 1,5 s
      // n'est appliqué qu'une fois par invocation via yuGhostStunUsed
      const move = YU_FOX_GHOST_SHOT_MOVE;
      const dx = target ? target.x - ghostX : dir * 200;
      const dy = target ? target.y - 96 - ghostY : 0;
      const len = Math.hypot(dx, dy) || 1;
      const speed = 15;
      this.projectiles.push({
        id: `${owner.id}_${this.frame}_ghost`,
        ownerId: owner.id,
        kind: 'arrow_mirage',
        x: ghostX,
        y: ghostY,
        vx: (dx / len) * speed,
        vy: (dy / len) * speed,
        width: 32,
        height: 8,
        facing: dx >= 0 ? 1 : -1,
        move,
        ghostShot: true,
        hitsRemaining: 1,
        hitCooldown: 0,
        lifetime: 90,
        isSuper: false,
        unblockable: false,
        yuMask: 'fox',
        color: maskColors.fox || '#f97316',
        accent: '#ffffff',
        phase: 'straight',
        phaseTimer: 0,
        originX: ghostX,
        originY: ghostY,
        maxDist: 0,
        returnSpeed: 0,
        diveSpeed: 0,
        spinAngle: 0,
        returnedHitDone: false,
        duoBoosted: false,
        isIllusion: false,
        heavy: 1,
        gravity: 0,
        gravityDelay: 0,
        vanishOnGround: true,
        homing: null,
        knockbackCorner: false,
        launchVy: null,
        slamDown: false,
        groundBurst: null,
        groundBurstDone: false,
      });
      this.events.push({
        type: 'arrow_shot',
        ownerId: owner.id,
        kind: 'arrow_mirage',
        yuMask: 'fox',
        count: 1,
        fromGhost: true,
        x: ghostX,
        y: ghostY,
      });
    }

    /**
     * Riposte du Clone Leurre (Renard Bas) : flèche orange rapide à bout
     * portant, centrée sur le leurre et dirigée vers la cible. Elle inflige
     * les 38 dégâts normaux du move dédié YU_FOX_DECOY_SHOT_MOVE.
     */
    _spawnYuDecoyShot(owner, decoy, target) {
      const maskColors = C.YU_MASK_COLORS || {};
      const dir = target && target.x < decoy.x ? -1 : 1;
      const move = YU_FOX_DECOY_SHOT_MOVE;
      const sx = decoy.x;
      const sy = decoy.y - 92;
      this.projectiles.push({
        id: `${owner.id}_${this.frame}_decoy`,
        ownerId: owner.id,
        kind: 'arrow_mirage',
        x: sx,
        y: sy,
        vx: dir * 20,
        vy: 0,
        width: 48,
        height: 10,
        facing: dir,
        move,
        decoyShot: true,
        hitsRemaining: 1,
        hitCooldown: 0,
        lifetime: 60,
        isSuper: false,
        unblockable: false,
        yuMask: 'fox',
        color: maskColors.fox || '#f97316',
        accent: '#ffffff',
        phase: 'straight',
        phaseTimer: 0,
        originX: sx,
        originY: sy,
        maxDist: 0,
        returnSpeed: 0,
        diveSpeed: 0,
        spinAngle: 0,
        returnedHitDone: false,
        duoBoosted: false,
        isIllusion: false,
        heavy: 1,
        gravity: 0,
        gravityDelay: 0,
        vanishOnGround: true,
        homing: null,
        knockbackCorner: false,
        launchVy: null,
        slamDown: false,
        groundBurst: null,
        groundBurstDone: false,
      });
      this.events.push({
        type: 'arrow_shot',
        ownerId: owner.id,
        kind: 'arrow_mirage',
        yuMask: 'fox',
        count: 1,
        fromDecoy: true,
        x: sx,
        y: sy,
      });
    }

    /**
     * Frappe céleste de l'Œil de l'Aigle : 3 flèches blanches guidées tombent
     * du ciel sur la marque (dégâts et frame data portés par yu_eagle_down).
     */
    _spawnYuEagleMarkStrike(owner, mark) {
      const maskColors = C.YU_MASK_COLORS || {};
      const move = MOVES.yu_eagle_down;
      const shots = Math.max(1, mark.shots || 3);
      for (let s = 0; s < shots; s++) {
        const sx = mark.x + (s - (shots - 1) / 2) * 55; // mark.x - 55 / mark.x / mark.x + 55
        this.projectiles.push({
          id: `${owner.id}_${this.frame}_eaglemark${s}`,
          ownerId: owner.id,
          kind: 'arrow_guided',
          x: sx,
          y: -60,
          vx: 0,
          vy: 11,
          width: 42,
          height: 10,
          facing: 1,
          move,
          eagleMarkShot: true,
          hitsRemaining: 1,
          hitCooldown: 0,
          lifetime: 200,
          isSuper: false,
          unblockable: false,
          yuMask: 'eagle',
          color: maskColors.eagle || '#f8fafc',
          accent: '#ffffff',
          phase: 'straight',
          phaseTimer: 0,
          originX: sx,
          originY: -60,
          maxDist: 0,
          returnSpeed: 0,
          diveSpeed: 0,
          spinAngle: 0,
          returnedHitDone: false,
          duoBoosted: false,
          isIllusion: false,
          heavy: 1,
          gravity: 0,
          gravityDelay: 0,
          vanishOnGround: true,
          homing: { x: 0.22, y: 0.14, frames: 110 },
          knockbackCorner: false,
          launchVy: null,
          slamDown: false,
          groundBurst: null,
          groundBurstDone: false,
          antiair: false,
        });
      }
      this.events.push({
        type: 'arrow_shot',
        ownerId: owner.id,
        kind: 'arrow_guided',
        yuMask: 'eagle',
        count: shots,
        fromEagleMark: true,
        x: mark.x,
        y: -60,
      });
    }

    /**
     * Entités de Yu : clone de la feinte dans le dos (Renard côté),
     * clone leurre réactif (Renard bas), marque de l'Œil de l'Aigle (Aigle bas)
     * et double fantomatique IMMOBILE (Renard haut).
     */
    _updateYuEntities(owner, target) {
      if (!owner || owner.charId !== 'yu') return;

      if (owner.yuClone) {
        const clone = owner.yuClone;
        clone.framesLeft--;
        if (clone.shotIn > 0) {
          clone.shotIn--;
          if (clone.shotIn === 0) this._spawnYuCloneShot(owner, clone, target);
        }
        if (clone.framesLeft <= 0) {
          owner.yuClone = null;
          this.events.push({ type: 'yu_clone_end', ownerId: owner.id, x: clone.x, y: clone.y - 90 });
        }
      }

      if (owner.yuDecoy) {
        const decoy = owner.yuDecoy;
        decoy.framesLeft--;

        const decoyBox = { x: decoy.x - 22, y: decoy.y - 124, width: 44, height: 124 };
        const hitbox = target ? this.getActiveHitbox(target) : null;
        const meleeHit = Boolean(hitbox && rectsOverlap(hitbox, decoyBox));
        let projectileHit = false;
        if (target) {
          for (const proj of this.projectiles) {
            if (proj.ownerId !== target.id || proj.isIllusion) continue;
            const projBox = {
              x: proj.x - proj.width / 2,
              y: proj.y - proj.height / 2,
              width: proj.width,
              height: proj.height,
            };
            if (rectsOverlap(projBox, decoyBox)) {
              projectileHit = true;
              break;
            }
          }
        }
        // La hurtbox de l'adversaire touche/traverse le clone : le piège se déclenche
        const hurtboxTouch = Boolean(
          target && rectsOverlap(this.getHurtbox(target), decoyBox)
        );
        // Expiration : le leurre tire une dernière fois si l'adversaire est à portée
        const expiredInRange =
          decoy.framesLeft <= 0 && Boolean(target && Math.abs(target.x - decoy.x) <= 420);

        if (meleeHit || projectileHit || hurtboxTouch || expiredInRange) {
          this._spawnYuDecoyShot(owner, decoy, target);
          owner.yuDecoy = null;
          this.events.push({
            type: 'yu_decoy_burst',
            ownerId: owner.id,
            x: decoy.x,
            y: decoy.y - 60,
          });
        } else if (decoy.framesLeft <= 0) {
          owner.yuDecoy = null;
          this.events.push({ type: 'yu_decoy_end', ownerId: owner.id, x: decoy.x, y: decoy.y - 60 });
        }
      }

      // Œil de l'Aigle : la marque décompte, puis 3 flèches guidées fondent du ciel
      if (owner.yuEagleMark) {
        const mark = owner.yuEagleMark;
        mark.framesLeft--;
        if (mark.framesLeft <= 0) {
          this.events.push({
            type: 'yu_eagle_mark_strike',
            ownerId: owner.id,
            x: mark.x,
            y: C.GROUND_Y,
            shots: mark.shots,
          });
          this._spawnYuEagleMarkStrike(owner, mark);
          owner.yuEagleMark = null;
        }
      }

      // Double fantomatique IMMOBILE : il vit et tire depuis son point de spawn
      if (owner.yuGhost) {
        const ghost = owner.yuGhost;
        ghost.framesLeft--;
        ghost.shotIn--;
        if (ghost.shotIn <= 0) {
          ghost.shotIn = C.YU_FOX_GHOST_INTERVAL || 20;
          this._spawnYuGhostShot(owner, target);
        }
        if (ghost.framesLeft <= 0) {
          owner.yuGhost = null;
          this.events.push({ type: 'yu_ghost_end', ownerId: owner.id, x: ghost.x, y: ghost.y - 96 });
        }
      }
      // Compatibilité (HUD/3D/rollback) : le timer reste synchronisé sur le double
      owner.yuGhostTimer = owner.yuGhost ? owner.yuGhost.framesLeft : 0;
      owner.yuGhostShot = owner.yuGhost ? owner.yuGhost.shotIn : 0;
    }

    /** Une vague du Super Pluie des 4 Masques (plusieurs flèches par tick). */
    _spawnYuSuperWave(owner, target, wave, tick) {
      const mask = wave.mask;
      const maskColors = C.YU_MASK_COLORS || {};
      const move = MOVES[`yu_super_wave_${mask}`] || MOVES.yu_super_wave_fox;

      const span = C.STAGE_RIGHT - C.STAGE_LEFT - 120;
      const isBear = mask === 'bear';
      const isEagle = mask === 'eagle';
      const isWolf = mask === 'wolf';
      const shots = Math.max(1, wave.shots || 1);
      // Bande de visée déterministe autour de la cible (±180 px, offsets FIXES,
      // jamais Math.random) : une partie des flèches vise la cible, le reste se
      // répartit sur l'arène. Au 1er tick de chaque vague, une flèche tombe
      // pile sur la cible : un adversaire immobile est franchement touché.
      const aimOffsets = [0, -64, 64, -128, 128, -180, 180];
      const aimedCount = Math.max(1, Math.ceil(shots / 2));
      let firstX = null;

      for (let j = 0; j < shots; j++) {
        // Positions déterministes (rollback-safe) : motif basé sur la frame
        const seed = (this.frame * 137 + hashMask(mask) * 97 + j * 271) % 1000;
        let x;
        if (j < aimedCount && target) {
          const off = aimOffsets[(tick * 3 + j) % aimOffsets.length];
          x = clamp(target.x + off, C.STAGE_LEFT + 60, C.STAGE_RIGHT - 60);
        } else {
          x = C.STAGE_LEFT + 60 + (seed / 1000) * span;
        }
        if (firstX === null) firstX = x;

        this.projectiles.push({
          id: `${owner.id}_${this.frame}_wave_${mask}${shots > 1 ? `_${j}` : ''}`,
          ownerId: owner.id,
          kind: 'arrow_super_wave',
          x,
          y: -70,
          vx: 0,
          vy: isBear ? 9.5 : 11.5,
          width: isBear ? 62 : 26,
          height: isBear ? 22 : 8,
          facing: target && target.x < x ? -1 : 1,
          move,
          hitsRemaining: 1,
          hitCooldown: 0,
          lifetime: 200,
          isSuper: true,
          unblockable: isWolf,
          yuMask: mask,
          color: maskColors[mask] || '#ffffff',
          accent: '#ffffff',
          phase: 'straight',
          phaseTimer: 0,
          originX: x,
          originY: -70,
          maxDist: 0,
          returnSpeed: 0,
          diveSpeed: 0,
          spinAngle: 0,
          returnedHitDone: false,
          duoBoosted: false,
          isIllusion: false,
          heavy: isBear ? 1.7 : 1,
          gravity: 0.06,
          gravityDelay: 0,
          vanishOnGround: true,
          homing: isEagle ? { x: 0.18, y: 0.05, frames: 120 } : null,
          knockbackCorner: false,
          launchVy: isBear ? -7 : null,
          slamDown: isBear,
          groundBurst: null,
          groundBurstDone: false,
        });
      }

      if (wave.illusion) {
        const seed = (this.frame * 137 + hashMask(mask) * 97) % 1000;
        this.projectiles.push({
          id: `${owner.id}_${this.frame}_wave_${mask}_ill`,
          ownerId: owner.id,
          kind: 'arrow_super_wave',
          x: C.STAGE_LEFT + 40 + (((seed + 430) % 1000) / 1000) * span,
          y: -70,
          vx: 0,
          vy: 11.5,
          width: 24,
          height: 8,
          facing: 1,
          move,
          hitsRemaining: 999,
          hitCooldown: 0,
          lifetime: 200,
          isSuper: true,
          unblockable: false,
          yuMask: mask,
          color: maskColors[mask] || '#ffffff',
          accent: '#ffffff',
          phase: 'straight',
          phaseTimer: 0,
          originX: C.STAGE_LEFT + 40 + (((seed + 430) % 1000) / 1000) * span,
          originY: -70,
          maxDist: 0,
          returnSpeed: 0,
          diveSpeed: 0,
          spinAngle: 0,
          returnedHitDone: false,
          duoBoosted: false,
          isIllusion: true,
          heavy: 1,
          gravity: 0.06,
          gravityDelay: 0,
          vanishOnGround: true,
          homing: null,
          knockbackCorner: false,
          launchVy: null,
          slamDown: false,
          groundBurst: null,
          groundBurstDone: false,
        });
      }

      this.events.push({
        type: 'yu_super_wave',
        ownerId: owner.id,
        mask,
        x: firstX === null ? owner.x : firstX,
        y: 20,
      });
    }

    /** Pluie des 4 Masques : 4 vagues successives pendant 4,5 s, Yu conserve le contrôle. */
    _updateYuSuper(owner, target) {
      if (!owner || owner.charId !== 'yu' || owner.yuSuperTimer <= 0) return;
      const total = C.YU_SUPER_DURATION_FRAMES || 270;
      const elapsed = total - owner.yuSuperTimer;
      const waves = C.YU_SUPER_WAVES || [];
      for (let i = 0; i < waves.length; i++) {
        const wave = waves[i];
        if (elapsed < wave.start || elapsed >= wave.end) continue;
        const every = wave.every || 8;
        const since = elapsed - wave.start;
        if (since % every !== 0) continue;
        this._spawnYuSuperWave(owner, target, wave, Math.floor(since / every));
      }
      if (elapsed === total - 1) {
        this.events.push({ type: 'yu_super_end', ownerId: owner.id, x: owner.x, y: owner.y - 110 });
      }
    }

    /** Comportement générique des flèches de Yu (chute, guidage, onde de choc, disparition au sol). */
    _updateYuArrow(p) {
      const opp = p.ownerId === 'p1' ? this.p2 : this.p1;

      if (p.gravityDelay > 0) p.gravityDelay--;
      else if (p.gravity) p.vy += p.gravity;

      if (p.homing && p.homing.frames > 0 && opp) {
        p.homing.frames--;
        const tx = opp.x;
        const ty = opp.y - 92;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const speed = Math.max(6, Math.hypot(p.vx, p.vy));
        p.vx += (dx / len) * speed * (p.homing.x || 0);
        p.vy += (dy / len) * speed * (p.homing.y || 0);
        const norm = Math.hypot(p.vx, p.vy) || 1;
        p.vx = (p.vx / norm) * speed;
        p.vy = (p.vy / norm) * speed;
      }

      p.x += p.vx;
      p.y += p.vy;

      if (p.groundBurst && !p.groundBurstDone && p.y >= C.GROUND_Y - 12) {
        p.groundBurstDone = true;
        p.kind = 'arrow_shockwave';
        p.y = C.GROUND_Y - 34;
        p.vx = 0;
        p.vy = 0;
        p.width = p.groundBurst.width || 156;
        p.height = p.groundBurst.height || 74;
        p.lifetime = p.groundBurst.life || 9;
        p.hitsRemaining = Math.max(1, p.hitsRemaining);
        this.hitstopFrames = Math.max(this.hitstopFrames, 4);
        this.events.push({
          type: 'yu_ground_burst',
          ownerId: p.ownerId,
          x: p.x,
          y: C.GROUND_Y,
        });
        return;
      }

      if (p.vanishOnGround && p.y >= C.GROUND_Y - 2) {
        p.dead = true;
        this.events.push({
          type: 'yu_arrow_ground',
          ownerId: p.ownerId,
          x: p.x,
          y: C.GROUND_Y,
        });
      }
    }

    matchMotion(history, sequence) {
      let seqIdx = sequence.length - 1;
      for (let i = history.length - 1; i >= 0 && seqIdx >= 0; i--) {
        if (history[i] === sequence[seqIdx]) {
          seqIdx--;
        }
      }
      return seqIdx < 0;
    }

    step(rawInputP1, rawInputP2) {
      this.events = [];
      this.frame++;

      const in1 = Object.assign(emptyInput(), rawInputP1 || {});
      const in2 = Object.assign(emptyInput(), rawInputP2 || {});

      for (const f of [this.p1, this.p2]) {
        if (f.displayHealth > f.health) {
          f.displayHealth = Math.max(f.health, f.displayHealth - 4.5);
        } else {
          f.displayHealth = f.health;
        }
        if (f.comboTimer > 0) {
          f.comboTimer--;
          if (f.comboTimer === 0) f.comboCount = 0;
        }
      }

      if (this.shakeFrames > 0) {
        this.shakeFrames--;
      }

      if (this.superFlashFrames > 0) {
        this.superFlashFrames--;
        return this.events;
      }

      if (this.hitstopFrames > 0) {
        this.hitstopFrames--;
        return this.events;
      }

      if (this.phase === PHASE.INTRO) {
        this.phaseFrame++;
        if (this.phaseFrame === 1) {
          this.events.push({ type: 'round_intro', round: this.roundNumber });
        }
        if (this.phaseFrame >= C.INTRO_FRAMES) {
          this.phase = PHASE.FIGHT;
          this.phaseFrame = 0;
          this.events.push({ type: 'fight_start' });
        }
        this.p1.prevInput = in1;
        this.p2.prevInput = in2;
        return this.events;
      }

      if (this.phase === PHASE.KO) {
        this.phaseFrame++;
        if (this.phaseFrame % 2 === 0) {
          this._updatePhysics(this.p1);
          this._updatePhysics(this.p2);
        }
        if (this.phaseFrame >= C.KO_FRAMES) {
          this._finishRound();
        }
        return this.events;
      }

      if (this.phase === PHASE.ROUND_END) {
        this.phaseFrame++;
        if (this.phaseFrame >= C.ROUND_END_FRAMES) {
          this.roundNumber++;
          this.resetRound();
        }
        return this.events;
      }

      if (this.phase === PHASE.MATCH_END) {
        this.phaseFrame++;
        return this.events;
      }

      // --- PHASE FIGHT ---
      if (this.roundTimerFrames > 0) {
        this.roundTimerFrames--;
        if (this.roundTimerFrames === 0) {
          this._triggerTimeOver();
          return this.events;
        }
      }

      // Appliquer l'inversion gauche/droite si un combattant est confus (Brume Rose)
      const effIn1 = this._applyConfusion(this.p1, in1);
      const effIn2 = this._applyConfusion(this.p2, in2);

      this._updateFighter(this.p1, this.p2, effIn1);
      this._updateFighter(this.p2, this.p1, effIn2);

      this._resolvePushboxes();
      this._updateDouble(this.p1, this.p2);
      this._updateDouble(this.p2, this.p1);
      // Yu : clone de la feinte, clone leurre, double fantomatique puis vagues du Super
      this._updateYuEntities(this.p1, this.p2);
      this._updateYuEntities(this.p2, this.p1);
      this._updateYuSuper(this.p1, this.p2);
      this._updateYuSuper(this.p2, this.p1);
      this._updateProjectiles();
      this._updatePinkClouds();

      this._checkMeleeHit(this.p1, this.p2, effIn2);
      this._checkMeleeHit(this.p2, this.p1, effIn1);
      this._checkProjectileHits(effIn1, effIn2);

      if (this.p1.health <= 0 || this.p2.health <= 0) {
        this._triggerKO();
      }

      this.p1.prevInput = effIn1;
      this.p2.prevInput = effIn2;

      return this.events;
    }

    _applyConfusion(f, rawInput) {
      if (f.confusedFrames <= 0) return rawInput;
      return Object.assign({}, rawInput, {
        left: rawInput.right,
        right: rawInput.left,
      });
    }

    _updateInputBuffer(f, justPressed, input) {
      const buf = f.inputBuffer || (f.inputBuffer = createEmptyInputBuffer());
      const windowFrames = C.INPUT_BUFFER_FRAMES || 6;
      const keys = ['light', 'heavy', 'special', 'super', 'attackA', 'jump', 'dodge'];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (buf[k] > 0) buf[k]--;
        if (justPressed[k]) {
          buf[k] = windowFrames;
        }
      }
      if (!input.noUpJump && justPressed.up) {
        buf.jump = windowFrames;
      }
      return {
        light: buf.light > 0,
        heavy: buf.heavy > 0,
        special: buf.special > 0,
        super: buf.super > 0,
        attackA: buf.attackA > 0,
        jump: buf.jump > 0,
        dodge: buf.dodge > 0,
      };
    }

    _consumeInputBuffer(f, keys) {
      const buf = f.inputBuffer;
      if (!buf) return;
      for (let i = 0; i < keys.length; i++) {
        buf[keys[i]] = 0;
      }
    }

    _updateFighter(f, opp, input) {
      // Roue des masques de Yu : quelques frames d'entrées avalées après validation,
      // pour ne pas sauter (Haut) ni marcher (côtés) en relâchant la direction choisie.
      if (f.yuWheelLock > 0) {
        // Tant que la direction qui a servi à choisir reste enfoncée, on garde le
        // contrôle avalé : impossible de sauter (Haut) ou d'avancer par accident.
        const heldDir = f.yuWheelRelease;
        if (heldDir && input[heldDir]) f.yuWheelLock = 1;
        else f.yuWheelLock--;
        input = emptyInput();
      }
      const dodgeHeld = Boolean(input.dodge || input.shield);
      const prevDodgeHeld = Boolean(f.prevInput.dodge || f.prevInput.shield);
      const justPressed = {
        light: input.light && !f.prevInput.light,
        heavy: input.heavy && !f.prevInput.heavy,
        special: input.special && !f.prevInput.special,
        super: input.super && !f.prevInput.super,
        up: input.up && !f.prevInput.up,
        jump: input.jump && !f.prevInput.jump,
        dodge: dodgeHeld && !prevDodgeHeld,
        attackA: input.attackA && !f.prevInput.attackA,
      };
      const buffered = this._updateInputBuffer(f, justPressed, input);
      const wantJump = input.jump || (!input.noUpJump && input.up) || buffered.jump;

      const dir = getNumpadDir(input, f.facing);
      f.dirHistory.push(dir);
      if (f.dirHistory.length > 18) f.dirHistory.shift();

      if (f.invulnFrames > 0) f.invulnFrames--;
      if (f.bewitchedFrames > 0) f.bewitchedFrames--;
      if (f.confusedFrames > 0) f.confusedFrames--;
      if (f.wrappedFrames > 0) f.wrappedFrames--;
      if (f.slowFrames > 0) f.slowFrames--;
      if (f.aarenShieldFrames > 0) {
        f.aarenShieldFrames--;
        if (f.aarenShieldFrames === 0) {
          f.aarenShieldHp = 0;
        }
      }
      if (f.aarenKoglogExitVuln > 0) {
        f.aarenKoglogExitVuln--;
      }
      if (f.aarenKoglogTimer > 0) {
        f.aarenKoglogTimer--;
        if (f.aarenKoglogTimer === 0) {
          f.aarenKoglogExitVuln = C.AAREN_KOGLOG_EXIT_VULN_FRAMES || 12;
          if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.koglogMove) {
            f.state = STATE.IDLE;
            f.stateFrame = 0;
            f.currentMove = null;
            f.gatlingChain = 0;
          }
          this.events.push({
            type: 'aaren_koglog_end',
            ownerId: f.id,
            x: f.x,
            y: f.y - 90,
          });
        }
      }
      if (f.doubleTimer > 0) {
        f.doubleTimer--;
        if (f.doubleTimer === 0) {
          this._returnControlToCharlotte(f, false);
        }
      }
      // Yu : recharge de la flèche lourde, durée de vie du masque, super, double fantomatique
      if (f.yuHeavyCharge < C.YU_HEAVY_ARROW_RECHARGE_FRAMES) f.yuHeavyCharge++;
      if (f.yuMask >= 0) {
        f.yuMaskTimer--;
        if (f.yuMaskTimer <= 0) this._breakYuMask(f);
      }
      if (f.yuSuperTimer > 0) f.yuSuperTimer--;
      // yuGhostTimer n'est plus décrémenté ici : il est synchronisé sur
      // f.yuGhost.framesLeft par _updateYuEntities (le double est IMMOBILE).
      if (f.yuPassThrough > 0) f.yuPassThrough--;
      if (f.spotlightAnchor) {
        f.spotlightAnchor.life--;
        if (f.spotlightAnchor.life <= 0) f.spotlightAnchor = null;
      }

      const canTurn =
        f.grounded &&
        (f.state === STATE.IDLE ||
          f.state === STATE.WALK_FWD ||
          f.state === STATE.WALK_BACK ||
          f.state === STATE.CROUCH);
      if (canTurn && !this.isFighterInPinkCloud(opp)) {
        // Si l'adversaire est en mode Invocation Charles et que Charlotte en retrait est plus proche, se tourner vers elle !
        let targetFaceX = opp.x;
        if (
          opp.charId === 'charlotte' &&
          (opp.doubleTimer || 0) > 0 &&
          typeof opp.doubleX === 'number' &&
          Math.abs(opp.doubleX - f.x) < Math.abs(opp.x - f.x) &&
          Math.abs(opp.doubleX - f.x) <= 220
        ) {
          targetFaceX = opp.doubleX;
        }
        if (targetFaceX !== f.x) {
          f.facing = targetFaceX > f.x ? 1 : -1;
        }
      }

      f.stateFrame++;

      // --- CIBLE AVALEE PAR BIMI (STATE.SWALLOWED -> CRACHAT KNOCKDOWN) ---
      if (f.state === STATE.SWALLOWED) {
        const owner =
          f.swallowOwnerId === 'p1' ? this.p1 : f.swallowOwnerId === 'p2' ? this.p2 : opp;
        f.invulnFrames = Math.max(f.invulnFrames, 2);
        if (owner) {
          f.x = clamp(owner.x + owner.facing * 42, C.STAGE_LEFT, C.STAGE_RIGHT);
          f.y = owner.y;
        }
        f.vx = 0;
        f.vy = 0;
        f.swallowFrames = Math.max(0, (f.swallowFrames || 0) - 1);
        if (f.swallowFrames <= 0) {
          const spitDir = owner ? owner.facing : -f.facing;
          f.state = STATE.KNOCKDOWN;
          f.stateFrame = 0;
          f.grounded = false;
          f.vx = spitDir * 14.5;
          f.vy = -9.5;
          f.invulnFrames = 0;
          f.swallowOwnerId = null;
          this.events.push({
            type: 'aaren_spit',
            ownerId: owner ? owner.id : null,
            defenderId: f.id,
            x: f.x,
            y: f.y - 76,
          });
          this._updatePhysics(f);
        }
        return;
      }

      // --- VULNERABILITE DE SORTIE KOGLOG INSTALL (12f) ---
      if (f.aarenKoglogExitVuln > 0) {
        f.vx *= 0.72;
        if (
          f.state !== STATE.HITSTUN &&
          f.state !== STATE.KNOCKDOWN &&
          f.state !== STATE.KO &&
          f.state !== STATE.SWALLOWED
        ) {
          f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
          f.currentMove = null;
          f.gatlingChain = 0;
        }
        this._updatePhysics(f);
        return;
      }

      // --- ROULADE AU SOL (ROLL) ---
      if (f.state === STATE.ROLL) {
        if (f.stateFrame <= C.ROLL_INVULN_FRAMES) {
          f.vx = f.rollDir * C.ROLL_SPEED;
        } else {
          f.vx *= 0.72;
        }
        if (f.stateFrame >= C.ROLL_FRAMES) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      // --- ESQUIVE AERIENNE (AIR DODGE) ---
      if (f.state === STATE.AIR_DODGE) {
        f.vx *= 0.92;
        f.vy *= 0.9;
        if (f.grounded || f.stateFrame >= C.AIR_DODGE_FRAMES) {
          f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      // --- ROUE CRANTÉE DES MASQUES (Normal Bas de Yu) ---
      // La roue reste ouverte ~2,5 s : Haut = Ours, Droite = Loup, Bas = Aigle, Gauche = Renard.
      // On peut changer de masque même lorsqu'on en porte déjà un (il est simplement remplacé).
      if (f.state === STATE.MASK_WHEEL) {
        const slots = C.YU_MASK_WHEEL_SLOTS || { up: 0, right: 1, down: 2, left: 3 };
        const holdFrame = C.YU_MASK_WHEEL_HOLD_FRAME || 12;
        const heldFrames = f.yuWheelHoldFrames || 0;

        // Le masque survolé suit ce que le joueur pointe (même sans valider)
        if (input.up) f.yuWheelHover = slots.up;
        else if (input.left) f.yuWheelHover = slots.left;
        else if (input.right) f.yuWheelHover = slots.right;
        else if (input.down) f.yuWheelHover = slots.down;

        // Validation : appui net (edge) OU maintien 0,2 s de la direction.
        // Le Bas servait à ouvrir la roue : il est donc validé par maintien.
        const edgeUp = input.up && !f.prevInput.up;
        const edgeLeft = input.left && !f.prevInput.left;
        const edgeRight = input.right && !f.prevInput.right;
        const edgeDown = input.down && !f.prevInput.down;
        const holdValid = heldFrames >= holdFrame;

        let picked = -1;
        if (edgeUp) picked = slots.up;
        else if (edgeRight) picked = slots.right;
        else if (edgeLeft) picked = slots.left;
        else if (edgeDown) picked = slots.down;
        else if (holdValid) {
          if (input.up) picked = slots.up;
          else if (input.right) picked = slots.right;
          else if (input.left) picked = slots.left;
          else if (input.down) picked = slots.down;
        }

        // Une direction pointée depuis au moins 0,2 s arme le suivant des frames
        const dirKey = input.up ? 'up' : input.right ? 'right' : input.left ? 'left' : input.down ? 'down' : '';
        if (dirKey === f.yuWheelDirKey) f.yuWheelHoldFrames = heldFrames + 1;
        else {
          f.yuWheelDirKey = dirKey;
          f.yuWheelHoldFrames = 0;
        }

        if (picked >= 0) {
          f.yuWheelHover = picked;
          const equipped = this._equipYuMask(f, picked);
          if (equipped) {
            // On avale les entrées quelques frames : pas de saut/marche involontaire
            f.yuWheelLock = C.YU_MASK_WHEEL_LOCK_FRAMES || 8;
            f.yuWheelRelease = dirKey || '';
            // La direction utilisée pour viser a pu être mise en buffer (saut, attaque) :
            // on vide le buffer pour qu'elle ne se déclenche pas après la validation.
            this._consumeInputBuffer(f, ['light', 'heavy', 'special', 'super', 'jump', 'dodge', 'attackA']);
            f.state = STATE.IDLE;
            f.stateFrame = 0;
            f.currentMove = null;
            f.yuWheelHover = -1;
            f.yuWheelHoldFrames = 0;
            f.yuWheelDirKey = '';
            this._updatePhysics(f);
            return;
          }
        }

        // Annulation : esquive/roulade referme la roue sans rien changer
        if (input.dodge || input.shield) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
          f.currentMove = null;
          f.yuWheelHover = -1;
          f.yuWheelHoldFrames = 0;
          f.yuWheelDirKey = '';
          this._updatePhysics(f);
          return;
        }

        if (f.stateFrame >= (C.YU_MASK_WHEEL_FRAMES || 150)) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
          f.currentMove = null;
          f.yuWheelHover = -1;
          f.yuWheelHoldFrames = 0;
          f.yuWheelDirKey = '';
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.HITSTUN || f.state === STATE.BLOCKSTUN) {
        f.stunFrames--;
        // Whip Trip (Normal Bas 1/2) : fait tomber l'ennemi au sol si pas d'enchainement
        if (f.state === STATE.HITSTUN && f.tripKnockdownTimer > 0) {
          f.tripKnockdownTimer--;
          if (f.tripKnockdownTimer === 0) {
            f.state = STATE.KNOCKDOWN;
            f.stateFrame = 0;
            f.vy = -5.4;
            f.grounded = false;
            f.charmStunActive = false;
            f.charmComboBonus = false;
            this._updatePhysics(f);
            return;
          }
        }
        if (f.stunFrames <= 0) {
          f.state = f.grounded ? (input.down ? STATE.CROUCH : STATE.IDLE) : STATE.JUMP;
          f.stateFrame = 0;
          f.charmStunActive = false;
          f.charmComboBonus = false;
          f.tripKnockdownTimer = 0;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.KNOCKDOWN) {
        if (f.grounded && f.stateFrame >= C.KNOCKDOWN_FRAMES) {
          f.state = STATE.WAKEUP;
          f.stateFrame = 0;
          f.invulnFrames = C.WAKEUP_INVULN_FRAMES;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.WAKEUP) {
        if (f.stateFrame >= 10) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.ATTACK) {
        const m = f.currentMove;

        // 1. Cancel 2-in-1 vers Special / Super sur hit (avec Input Buffer 6f)
        if (m.cancelable && f.moveConnected && f.grounded) {
          const canceled = this._trySpecialOrSuper(f, input, buffered);
          if (canceled) {
            this._updatePhysics(f);
            return;
          }
        }

        // 2. Chaine Gatling libre (3 coups max par serie de Normaux) pour Sonya (avec Input Buffer 6f)
        if (
          m.category === 'normal' &&
          f.grounded &&
          f.moveMap &&
          f.moveMap.normal_neutral &&
          f.gatlingChain > 0 &&
          f.gatlingChain < C.GATLING_MAX_CHAIN &&
          (f.moveConnected || f.stateFrame >= m.startup + m.active)
        ) {
          let nextDir = null;
          if (buffered.attackA) {
            nextDir = this._resolveNormalDir(input);
          } else if (buffered.light) {
            nextDir = input.up ? 'up' : input.down ? 'down' : 'neutral';
          } else if (buffered.heavy) {
            nextDir = input.up ? 'up' : input.down ? 'down' : 'side';
          }
          if (nextDir) {
            const nextMove = this._getGatlingMove(f, nextDir, f.gatlingChain + 1);
            if (nextMove) {
              this._startMove(f, nextMove, f.gatlingChain + 1);
              this._updatePhysics(f);
              return;
            }
          }
        }

        // 3. Spotlight Grapple (Special Haut) : projecteur au-dessus + fuite au fouet !
        if (m.spotlightGrapple && m.takeoffFrame && f.stateFrame === m.takeoffFrame) {
          const sg = m.spotlightGrapple;
          const escDir = f.spotlightDir || -f.facing;
          f.vx = escDir * sg.launchSpeedX;
          f.vy = sg.launchSpeedY;
          f.grounded = false;
          const anchorX = clamp(f.x + escDir * 112, C.STAGE_LEFT + 40, C.STAGE_RIGHT - 40);
          const anchorY = Math.max(46, f.y + sg.anchorOffsetY);
          f.spotlightAnchor = { x: anchorX, y: anchorY, life: 26, maxLife: 26 };
          this.events.push({
            type: 'spotlight_grapple',
            ownerId: f.id,
            x: anchorX,
            y: anchorY,
          });
        } else if (m.takeoffFrame && f.stateFrame === m.takeoffFrame) {
          // Bond directionnel (Bond du Loup) : si le joueur maintient la
          // direction arrière, le bond part en arrière ; la flèche est quand
          // même tirée vers l'adversaire (spawn sur f.facing, inchangé).
          const backHeld = f.facing === 1 ? input.left : input.right;
          const takeoffDir = m.backTakeoff && backHeld ? -1 : 1;
          f.vx = f.facing * takeoffDir * m.selfVelX;
          f.vy = m.selfVelY;
          f.grounded = false;
        }

        // Cross-up du Renard : ruée au sol qui traverse l'adversaire
        if (m.groundDash && f.stateFrame <= m.startup + m.active) {
          f.vx = f.facing * (m.selfVelX || 17);
        }

        if (m.moveVelX && f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active) {
          f.vx = f.facing * m.moveVelX;
        }

        // 3b. Mecaniques speciales Aaren & Bimi (Bouclier Mobile, Trampoline, Koglog Install)
        if (m.aarenShield) {
          if (f.stateFrame === m.startup) {
            f.aarenShieldFrames = m.aarenShield.duration || C.AAREN_SHIELD_DURATION_FRAMES || 40;
            f.aarenShieldHp = m.aarenShield.hp || C.AAREN_SHIELD_MAX_HP || 2;
            this.events.push({
              type: 'aaren_shield_start',
              ownerId: f.id,
              x: f.x + f.facing * 24,
              y: f.y - 84,
            });
          }
          if (f.aarenShieldFrames > 0) {
            f.vx = f.facing * (m.aarenShield.advanceSpeed || C.AAREN_SHIELD_ADVANCE_SPEED || 2.0);
          } else if (f.stateFrame > m.startup && f.stateFrame < m.startup + m.active) {
            // Bouclier casse avant la fin -> termine le coup proprement
            f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
            f.stateFrame = 0;
            f.currentMove = null;
            f.gatlingChain = 0;
            this._updatePhysics(f);
            return;
          }
        }
        if (m.aarenTrampoline && f.stateFrame === m.startup) {
          f.vy = m.aarenTrampoline.vy || C.AAREN_TRAMPOLINE_VY || -22;
          const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          if (moveDir !== 0) f.vx = moveDir * f.jumpForwardSpeed;
          f.grounded = false;
          f.state = STATE.JUMP;
          f.stateFrame = 0;
          f.currentMove = null;
          f.gatlingChain = 0;
          this.events.push({
            type: 'aaren_trampoline',
            ownerId: f.id,
            x: f.x,
            y: C.GROUND_Y,
          });
          this._updatePhysics(f);
          return;
        }
        if (m.aarenKoglogInstall && f.stateFrame === m.startup) {
          f.aarenKoglogTimer = m.aarenKoglogInstall.duration || C.AAREN_KOGLOG_DURATION_FRAMES || 270;
          this.events.push({
            type: 'aaren_koglog_start',
            ownerId: f.id,
            duration: f.aarenKoglogTimer,
            x: f.x,
            y: f.y - 90,
          });
        }

        // 4. Nuage Rose d'invisibilite (Special Bas : 0.2s incantation -> 5s nuage)
        if (m.spawnsPinkCloud && !f.pinkCloudSpawned && f.stateFrame === m.startup) {
          f.pinkCloudSpawned = true;
          const pc = m.spawnsPinkCloud;
          // 1 seul nuage actif par Sonya (remplace l'ancien)
          this.pinkClouds = this.pinkClouds.filter((c) => c.ownerId !== f.id);
          this.pinkClouds.push({
            ownerId: f.id,
            x: f.x,
            y: C.GROUND_Y,
            radiusX: pc.radiusX,
            height: pc.height,
            framesLeft: pc.duration,
            maxFrames: pc.duration,
            ripples: [],
          });
          this.events.push({
            type: 'pink_cloud_spawn',
            ownerId: f.id,
            x: f.x,
            y: C.GROUND_Y - 70,
          });
        }

        // 4b. Super Art Invocation Charles (10s : Charlotte recule pour buffer, le joueur controle Charles !)
        if (m.spawnsDouble && f.stateFrame === m.startup) {
          const dur = m.spawnsDouble.duration || C.CHARLOTTE_DOUBLE_DURATION;
          if (f.doubleTimer <= 0) {
            const backOffset = C.CHARLOTTE_BACKLINE_OFFSET || 150;
            const anchorX = clamp(
              f.x - f.facing * backOffset,
              C.STAGE_LEFT + 36,
              C.STAGE_RIGHT - 36
            );
            // Garantir un ecart net d'au moins 135px entre Charlotte (en retrait) et Charles (au front)
            let charlesX = f.x;
            if (Math.abs(charlesX - anchorX) < 135) {
              charlesX = clamp(anchorX + f.facing * 140, C.STAGE_LEFT + 36, C.STAGE_RIGHT - 36);
            }
            f.doubleX = anchorX;
            f.doubleY = C.GROUND_Y;
            f.doubleFacing = f.facing;
            f.x = charlesX;
          }
          f.doubleTimer = dur;
          f.doubleMaxTimer = dur;
          f.doubleAttacking = false;
          this.events.push({
            type: 'duo_spawn',
            ownerId: f.id,
            x: f.x,
            y: f.y - 80,
            charlotteX: f.doubleX,
          });
        }

        if (m.spawnsProjectile && !f.projectileSpawned && f.stateFrame === m.startup) {
          f.projectileSpawned = true;
          const pDef = m.spawnsProjectile;
          if (pDef.yu) {
            // Yu : chemin dédié (volées multiples, masques, guidage, chute, ondes de choc)
            this._spawnYuShots(f, m);
          } else {
          let kind = pDef.kind || 'fireball';
          const isBlade = kind === 'blade_boomerang' || kind === 'blade_homing';
          const duoBoosted = isBlade && f.doubleTimer > 0;
          const speedMult = duoBoosted ? 1.18 : 1.0;
          const spawnX = f.x + f.facing * pDef.offsetX;
          const spawnY = f.y + pDef.offsetY;

          let vx = f.facing * (pDef.speed || 0) * speedMult;
          let vy = pDef.vy || 0;
          let phase = 'straight';
          let phaseTimer = 0;
          let lifetime = pDef.lifetime || null;
          let hitsRemaining = pDef.hits;
          let projWidth = pDef.width;
          let projHeight = pDef.height;
          let projUnblockable = Boolean(pDef.unblockable);
          let projColor = f.color;
          let projAccent = f.accent;
          let projMask = null;

          if (kind === 'blade_boomerang') {
            phase = 'out';
            lifetime = 150;
          } else if (kind === 'blade_homing') {
            phase = 'rise';
            phaseTimer = pDef.riseFrames || 14;
            vx = f.facing * 1.2 * speedMult;
            vy = (pDef.riseSpeedY || -13.5) * speedMult;
            lifetime = 120;
          } else if (kind === 'arrow_masked' && f.charId === 'yu') {
            // Flèche masquée de Yu : le type dépend du masque actuel (ou super = tous)
            const maskIdx = (f.yuSuperMaskTimer > 0) ? ((this.frame / 30 | 0) % 4) : (f.yuMask || 0);
            const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
            const mask = masks[maskIdx] || 'bear';
            projMask = mask;
            const maskColors = C.YU_MASK_COLORS || { bear: '#d4a24e', wolf: '#94a3b8', eagle: '#fbbf24', fox: '#f472b6' };
            projColor = maskColors[mask] || f.color;
            projAccent = '#ffffff';

            if (mask === 'bear') {
              // Ours : flèche rapide, dégâts élevés
              kind = 'arrow_bear';
              vx = f.facing * 16.5;
              projWidth = 46; projHeight = 12;
              hitsRemaining = 1;
              lifetime = 200;
            } else if (mask === 'wolf') {
              // Loup : perforant (unblockable), ralentit
              kind = 'arrow_wolf';
              vx = f.facing * 14.0;
              projWidth = 48; projHeight = 12;
              hitsRemaining = 2;
              projUnblockable = true;
              lifetime = 220;
            } else if (mask === 'eagle') {
              // Aigle : 3 flèches en éventail (spawn géré séparément ci-dessous)
              kind = 'arrow_eagle';
              vx = f.facing * 15.0;
              vy = -2.5;
              projWidth = 38; projHeight = 9;
              hitsRemaining = 1;
              lifetime = 180;
            } else {
              // Renard : illusion (1 hit réel, les autres sont visuels)
              kind = 'arrow_fox';
              vx = f.facing * 13.0;
              projWidth = 42; projHeight = 10;
              hitsRemaining = 1;
              lifetime = 190;
            }
          } else if (kind === 'arrow_rain') {
            vy = pDef.vy || -8.0;
            lifetime = 120;
          } else if (kind === 'arrow_sky') {
            vy = pDef.vy || -14.0;
            lifetime = 100;
          } else if (kind === 'aaren_spit') {
            projColor = '#2a144a';
            projAccent = '#a855f7';
            lifetime = pDef.lifetime || 110;
          }

          this.projectiles.push({
            id: `${f.id}_${this.frame}`,
            ownerId: f.id,
            kind,
            x: spawnX,
            y: spawnY,
            vx,
            vy,
            width: projWidth,
            height: projHeight,
            facing: f.facing,
            move: m,
            hitsRemaining,
            hitCooldown: 0,
            lifetime,
            isSuper: Boolean(pDef.isSuper),
            unblockable: projUnblockable,
            yuMask: projMask,
            color: projColor,
            accent: projAccent,
            phase,
            phaseTimer,
            originX: spawnX,
            originY: spawnY,
            maxDist: pDef.maxDist || 0,
            returnSpeed: (pDef.returnSpeed || 13.5) * speedMult,
            diveSpeed: (pDef.diveSpeed || 15.5) * speedMult,
            spinAngle: 0,
            returnedHitDone: false,
            duoBoosted,
            gravity: pDef.gravity || 0,
            gravityDelay: pDef.gravityDelay || 0,
            vanishOnGround: Boolean(pDef.vanishOnGround),
            appliesSlow: pDef.appliesSlow || 0,
          });

          if (isBlade) {
            this.events.push({
              type: 'blade_throw',
              kind,
              ownerId: f.id,
              x: spawnX,
              y: spawnY,
            });
          } else if (kind.startsWith('arrow')) {
            this.events.push({
              type: 'arrow_shot',
              kind,
              yuMask: projMask,
              ownerId: f.id,
              x: spawnX,
              y: spawnY,
            });
            // Masque Aigle : spawn 2 flèches supplémentaires en éventail
            if (kind === 'arrow_eagle') {
              for (const spread of [-0.18, 0.18]) {
                this.projectiles.push({
                  id: `${f.id}_${this.frame}_e${spread}`,
                  ownerId: f.id,
                  kind: 'arrow_eagle_spread',
                  x: spawnX,
                  y: spawnY,
                  vx: f.facing * 15.0 * Math.cos(spread) + f.facing * 15.0 * Math.sin(spread) * 0.3,
                  vy: -2.5 + Math.sin(spread) * 3.5,
                  width: 38,
                  height: 9,
                  facing: f.facing,
                  move: m,
                  hitsRemaining: 1,
                  hitCooldown: 0,
                  lifetime: 180,
                  isSuper: false,
                  yuMask: 'eagle',
                  color: projColor,
                  accent: projAccent,
                  phase: 'straight',
                  phaseTimer: 0,
                  originX: spawnX,
                  originY: spawnY,
                  maxDist: 0,
                  returnSpeed: 0,
                  diveSpeed: 0,
                  spinAngle: 0,
                  returnedHitDone: false,
                  duoBoosted: false,
                });
              }
            }
            // Masque Renard : spawn 2 flèches d'illusion visuelles (pas de hitbox réelle)
            if (kind === 'arrow_fox') {
              for (const spread of [-0.12, 0.12]) {
                this.projectiles.push({
                  id: `${f.id}_${this.frame}_f${spread}`,
                  ownerId: f.id,
                  kind: 'arrow_fox_illusion',
                  x: spawnX,
                  y: spawnY,
                  vx: f.facing * 13.0 * Math.cos(spread),
                  vy: Math.sin(spread) * 4.0,
                  width: 42,
                  height: 10,
                  facing: f.facing,
                  move: m,
                  hitsRemaining: 999, // Illusion : ne touche pas (skip dans _checkProjectileHits)
                  hitCooldown: 0,
                  lifetime: 190,
                  isSuper: false,
                  isIllusion: true,
                  yuMask: 'fox',
                  color: projColor,
                  accent: projAccent,
                  phase: 'straight',
                  phaseTimer: 0,
                  originX: spawnX,
                  originY: spawnY,
                  maxDist: 0,
                  returnSpeed: 0,
                  diveSpeed: 0,
                  spinAngle: 0,
                  returnedHitDone: false,
                  duoBoosted: false,
                });
              }
            }
          } else {
            this.events.push({
              type:
                kind === 'aaren_spit'
                  ? 'aaren_spit_shot'
                  : kind === 'pink_mist'
                    ? 'pink_mist'
                    : pDef.isSuper
                      ? 'super_fireball'
                      : 'fireball',
              ownerId: f.id,
              x: spawnX,
              y: spawnY,
            });
          }
          } // fin du chemin legacy : les flèches de Yu passent par _spawnYuShots()
        }

        // --- Mécaniques spéciales Yu : entités (clone / leurre / double) & super ---
        if (f.charId === 'yu' && f.stateFrame === m.startup) {
          // Feinte dans le dos : clone laissé sur place qui tire après quelques frames
          if (m.spawnsClone) {
            f.yuClone = {
              x: f.x,
              y: f.y,
              framesLeft: m.spawnsClone.frames || C.YU_FOX_CLONE_FRAMES || 42,
              shotIn: m.spawnsClone.shotAt || 12,
            };
            this.events.push({
              type: 'yu_clone_spawn',
              ownerId: f.id,
              x: f.x,
              y: f.y - 90,
              facing: f.facing,
            });
          }
          // Clone leurre immobile (~3 s) qui riposte s'il est frappé, traversé
          // ou à l'expiration (moteur) : il mémorise son orientation pour la 3D
          if (m.placesDecoy) {
            f.yuDecoy = {
              x: clamp(f.x + f.facing * (m.placesDecoy.offsetX || 74), C.STAGE_LEFT, C.STAGE_RIGHT),
              y: C.GROUND_Y,
              framesLeft: m.placesDecoy.frames || C.YU_FOX_DECOY_FRAMES || 180,
              facing: f.facing,
            };
            this.events.push({
              type: 'yu_decoy_spawn',
              ownerId: f.id,
              x: f.yuDecoy.x,
              y: f.yuDecoy.y - 90,
              facing: f.facing,
            });
          }
          // Œil de l'Aigle : marque piégée sous l'adversaire (clampée dans la
          // bande 100..420 px devant Yù, puis dans les bornes de l'arène) ;
          // 48 frames plus tard, 3 flèches blanches guidées fondent du ciel.
          if (m.placesEagleMark) {
            const delay = m.placesEagleMark.delay || C.YU_EAGLE_MARK_DELAY_FRAMES || 48;
            const markShots = m.placesEagleMark.shots || 3;
            const dir = f.facing;
            const near = f.x + dir * 100;
            const far = f.x + dir * 420;
            let markX =
              opp && typeof opp.x === 'number' ? opp.x : (Math.min(near, far) + Math.max(near, far)) / 2;
            markX = clamp(markX, Math.min(near, far), Math.max(near, far));
            markX = clamp(markX, C.STAGE_LEFT, C.STAGE_RIGHT);
            f.yuEagleMark = { x: markX, y: C.GROUND_Y, framesLeft: delay, shots: markShots };
            this.events.push({
              type: 'yu_eagle_mark_spawn',
              ownerId: f.id,
              x: markX,
              y: C.GROUND_Y,
              delay,
              shots: markShots,
            });
          }
          // Double fantomatique IMMOBILE : rafales pendant 5 s depuis son point
          // de spawn FIXE + stun de 1,5 s (une seule fois par invocation)
          if (m.spawnsGhost) {
            const ghostFrames = m.spawnsGhost.frames || C.YU_FOX_GHOST_FRAMES || 300;
            const ghostInterval = m.spawnsGhost.interval || C.YU_FOX_GHOST_INTERVAL || 20;
            f.yuGhost = {
              x: clamp(f.x - f.facing * 54, C.STAGE_LEFT + 40, C.STAGE_RIGHT - 40),
              y: f.y,
              facing: f.facing,
              framesLeft: ghostFrames,
              shotIn: ghostInterval,
            };
            f.yuGhostTimer = ghostFrames; // compatibilité : synchronisé chaque frame
            f.yuGhostShot = ghostInterval;
            f.yuGhostStunUsed = false; // le stun ne s'appliquera qu'à la 1re flèche qui touche
            this.events.push({
              type: 'yu_ghost_spawn',
              ownerId: f.id,
              x: f.yuGhost.x,
              y: f.yuGhost.y - 96,
              duration: ghostFrames,
            });
          }
          // Super : Pluie des 4 Masques (Yu garde le contrôle pendant 4,5 s)
          if (m.yuSuper) {
            f.yuSuperTimer = m.yuSuper.duration || C.YU_SUPER_DURATION_FRAMES || 270;
            f.invulnFrames = Math.max(f.invulnFrames, C.YU_SUPER_INVULN_FRAMES || 34);
            this.events.push({
              type: 'yu_super_masks',
              ownerId: f.id,
              duration: f.yuSuperTimer,
              x: f.x,
              y: f.y - 120,
            });
          }
        }

        const totalFrames = m.startup + m.active + m.recovery;
        if (m.category === 'air' && f.grounded) {
          f.state = STATE.IDLE;
          f.currentMove = null;
          f.gatlingChain = 0;
          f.stateFrame = 0;
        } else if ((m.spotlightGrapple || m.usableInAir) && f.stateFrame >= totalFrames) {
          f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
          f.currentMove = null;
          f.gatlingChain = 0;
          f.stateFrame = 0;
        } else if (f.stateFrame >= totalFrames && f.grounded) {
          f.state = input.down ? STATE.CROUCH : STATE.IDLE;
          f.currentMove = null;
          f.gatlingChain = 0;
          f.stateFrame = 0;
        }

        this._updatePhysics(f);
        return;
      }

      // --- ETATS LIBRES ---
      if (f.grounded) {
        // 0. Roulade au sol (Shift / Dodge + Gauche ou Droite — pas de bouclier immobile)
        if (dodgeHeld || buffered.dodge) {
          if (input.left && !input.right) {
            this._startRoll(f, -1);
            this._updatePhysics(f);
            return;
          }
          if (input.right && !input.left) {
            this._startRoll(f, 1);
            this._updatePhysics(f);
            return;
          }
        }

        if (this._trySpecialOrSuper(f, input, buffered)) {
          this._updatePhysics(f);
          return;
        }

        // Attaque normale directionnelle facon Smash (Bouton A / Clic Gauche)
        if (buffered.attackA) {
          if (f.moveMap && f.moveMap.normal_neutral) {
            const nDir = this._resolveNormalDir(input);
            this._startMove(f, this._getGatlingMove(f, nDir, 1), 1);
          } else {
            const holdingForward = f.facing === 1 ? input.right : input.left;
            const holdingBack = f.facing === 1 ? input.left : input.right;
            if (input.down) {
              this._startMove(f, this._getMove(f, 'crouch_heavy'));
            } else if (holdingForward || holdingBack) {
              this._startMove(f, this._getMove(f, 'stand_heavy'));
            } else {
              this._startMove(f, this._getMove(f, 'stand_light'));
            }
          }
          this._updatePhysics(f);
          return;
        }

        if (buffered.heavy) {
          if (f.moveMap && f.moveMap.normal_neutral) {
            const nDir = input.up ? 'up' : input.down ? 'down' : 'side';
            this._startMove(f, this._getGatlingMove(f, nDir, 1), 1);
          } else {
            this._startMove(f, this._getMove(f, input.down ? 'crouch_heavy' : 'stand_heavy'));
          }
          this._updatePhysics(f);
          return;
        }
        if (buffered.light) {
          if (f.moveMap && f.moveMap.normal_neutral) {
            const nDir = input.up ? 'up' : input.down ? 'down' : 'neutral';
            this._startMove(f, this._getGatlingMove(f, nDir, 1), 1);
          } else {
            this._startMove(f, this._getMove(f, input.down ? 'crouch_light' : 'stand_light'));
          }
          this._updatePhysics(f);
          return;
        }

        if (wantJump) {
          this._consumeInputBuffer(f, ['jump']);
          f.grounded = false;
          f.vy = f.jumpVelocity;
          let spdMult = 1.0;
          if (f.charId === 'charlotte' && f.doubleTimer > 0) spdMult *= C.CHARLOTTE_BUFF_SPEED_MULT || 1.2;
          if (f.charId === 'aaren' && (f.aarenKoglogTimer || 0) > 0) spdMult *= C.AAREN_KOGLOG_SPEED_MULT || 1.25;
          if ((f.slowFrames || 0) > 0) spdMult *= C.AAREN_SLOW_FACTOR || 0.65;
          const forward = f.facing === 1 ? input.right : input.left;
          const back = f.facing === 1 ? input.left : input.right;
          if (forward) f.vx = f.facing * f.jumpForwardSpeed * spdMult;
          else if (back) f.vx = -f.facing * f.jumpBackwardSpeed * spdMult;
          else f.vx *= 0.85;
          f.state = STATE.JUMP;
          f.stateFrame = 0;
          this.events.push({ type: 'jump', ownerId: f.id, x: f.x, y: f.y });
          this._updatePhysics(f);
          return;
        }

        if (input.down) {
          f.state = STATE.CROUCH;
          f.vx *= 0.72;
          this._updatePhysics(f);
          return;
        }

        // Course fluide avec acceleration, inertie et derapage (skid) + buffs vitesse (Charles / Koglog / Slow)
        let speedMult = 1.0;
        if (f.charId === 'charlotte' && f.doubleTimer > 0) speedMult *= C.CHARLOTTE_BUFF_SPEED_MULT || 1.2;
        if (f.charId === 'aaren' && (f.aarenKoglogTimer || 0) > 0) speedMult *= C.AAREN_KOGLOG_SPEED_MULT || 1.25;
        if ((f.slowFrames || 0) > 0) speedMult *= C.AAREN_SLOW_FACTOR || 0.65;
        const forward = f.facing === 1 ? input.right : input.left;
        const back = f.facing === 1 ? input.left : input.right;
        if (forward && !back) {
          const targetVx = f.facing * f.walkForwardSpeed * speedMult;
          if (f.vx * f.facing < -C.SKID_THRESHOLD) {
            this.events.push({ type: 'skid', ownerId: f.id, x: f.x, y: f.y });
          }
          f.vx += clamp(targetVx - f.vx, -C.GROUND_ACCEL * speedMult, C.GROUND_ACCEL * speedMult);
          f.state = STATE.WALK_FWD;
        } else if (back && !forward) {
          const targetVx = -f.facing * f.walkBackwardSpeed * speedMult;
          if (f.vx * f.facing > C.SKID_THRESHOLD) {
            this.events.push({ type: 'skid', ownerId: f.id, x: f.x, y: f.y });
          }
          f.vx += clamp(targetVx - f.vx, -C.GROUND_ACCEL * speedMult, C.GROUND_ACCEL * speedMult);
          f.state = STATE.WALK_BACK;
        } else {
          // Deceleration douce (inertie)
          if (Math.abs(f.vx) <= C.GROUND_DECEL) f.vx = 0;
          else f.vx -= Math.sign(f.vx) * C.GROUND_DECEL;
          f.state = STATE.IDLE;
        }
      } else {
        // En l'air : Special Haut aerien (Spotlight Grapple / Lame Celeste — 1 fois par saut !)
        if (buffered.special && input.up && !f.airSpecialUpUsed) {
          const spUp = this._getMove(f, 'special_up');
          if (spUp && spUp.usableInAir && this._canUseMove(f, spUp)) {
            f.airSpecialUpUsed = true;
            if (spUp.spotlightGrapple) {
              f.spotlightDir = input.left && !input.right ? -1 : input.right && !input.left ? 1 : -f.facing;
            }
            this._startMove(f, spUp);
            this._updatePhysics(f);
            return;
          }
        }

        // En l'air : Esquive aerienne (Air Dodge avec Shift / Dodge)
        if (buffered.dodge && !f.airDodgeUsed) {
          this._consumeInputBuffer(f, ['dodge']);
          f.airDodgeUsed = true;
          f.state = STATE.AIR_DODGE;
          f.stateFrame = 0;
          f.invulnFrames = C.AIR_DODGE_INVULN_FRAMES;
          const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
          if (dx !== 0 || dy !== 0) {
            const len = Math.hypot(dx, dy);
            f.vx = (dx / len) * C.AIR_DODGE_SPEED;
            f.vy = (dy / len) * C.AIR_DODGE_SPEED * 0.7;
          } else {
            f.vx *= 0.4;
            f.vy = -2.5;
          }
          this.events.push({ type: 'dodge', ownerId: f.id, x: f.x, y: f.y - 60 });
          this._updatePhysics(f);
          return;
        }

        if (buffered.attackA) {
          const hasDir = input.left || input.right || input.down || input.up;
          this._startMove(f, this._getMove(f, hasDir ? 'jump_heavy' : 'jump_light'));
        } else if (buffered.heavy) {
          this._startMove(f, this._getMove(f, 'jump_heavy'));
        } else if (buffered.light) {
          this._startMove(f, this._getMove(f, 'jump_light'));
        }
      }

      this._updatePhysics(f);
    }

    _trySpecialOrSuper(f, input, justPressed) {
      const superMove = this._getMove(f, 'super');
      const spNeutral = this._getMove(f, 'special_neutral');
      const spSide = this._getMove(f, 'special_side');
      const spUp = this._getMove(f, 'special_up');
      const spDown = this._getMove(f, 'special_down');

      if (justPressed.super && superMove && f.meter >= (superMove.meterCost || 100)) {
        f.meter -= superMove.meterCost || 100;
        this._startMove(f, superMove);
        this.superFlashFrames = superMove.superFlashFrames || 22;
        this.superFlashOwner = f.id;
        this.events.push({ type: 'super_flash', ownerId: f.id, charId: f.charId, x: f.x, y: f.y - 80 });
        return true;
      }

      if (justPressed.special) {
        // Yu : un Spécial tenté sans masque porté échoue avec un feedback
        // explicite (yu_mask_needed) au lieu d'un échec silencieux
        if (
          f.charId === 'yu' &&
          !(f.yuMask >= 0) &&
          !spUp &&
          !spDown &&
          !spSide &&
          !spNeutral
        ) {
          this.events.push({ type: 'yu_mask_needed', ownerId: f.id, x: f.x, y: f.y - 112 });
        }
        const back = f.facing === 1 ? input.left : input.right;
        const holdingSide = input.left || input.right;
        if (input.up && spUp) {
          if (!this._canUseMove(f, spUp)) return false;
          if (spUp.spotlightGrapple) {
            f.spotlightDir = input.left && !input.right ? -1 : input.right && !input.left ? 1 : -f.facing;
          }
          this._startMove(f, spUp);
          return true;
        }
        if (input.down && spDown) {
          if (!this._canUseMove(f, spDown)) return false;
          this._startMove(f, spDown);
          return true;
        }
        if (holdingSide && spSide) {
          if (!this._canUseMove(f, spSide)) return false;
          this._startMove(f, spSide);
          return true;
        }
        if (back && spDown && !spSide) {
          if (!this._canUseMove(f, spDown)) return false;
          this._startMove(f, spDown);
          return true;
        }
        if (spNeutral && this._canUseMove(f, spNeutral)) {
          this._startMove(f, spNeutral);
          return true;
        }
      }

      if (justPressed.light || justPressed.heavy) {
        if (
          spUp &&
          !spUp.spotlightGrapple &&
          !spUp.usableInAir &&
          this.matchMotion(f.dirHistory, [6, 2, 3]) &&
          this._canUseMove(f, spUp)
        ) {
          this._startMove(f, spUp);
          return true;
        }
        if (
          spNeutral &&
          spNeutral.spawnsProjectile &&
          this.matchMotion(f.dirHistory, [2, 3, 6]) &&
          this._canUseMove(f, spNeutral)
        ) {
          this._startMove(f, spNeutral);
          return true;
        }
        if (
          spDown &&
          !spDown.spawnsPinkCloud &&
          !spDown.counterWindow &&
          this.matchMotion(f.dirHistory, [2, 1, 4]) &&
          this._canUseMove(f, spDown)
        ) {
          this._startMove(f, spDown);
          return true;
        }
      }

      return false;
    }

    _startRoll(f, dir) {
      this._consumeInputBuffer(f, ['dodge']);
      f.state = STATE.ROLL;
      f.stateFrame = 0;
      f.rollDir = dir;
      f.invulnFrames = C.ROLL_INVULN_FRAMES;
      f.vx = dir * C.ROLL_SPEED;
      this.events.push({ type: 'dodge', ownerId: f.id, x: f.x, y: f.y - 40 });
    }

    _startMove(f, move, gatlingStep = 0) {
      if (!move) return;

      // Roue crantée des masques (Normal Bas de Yu) : état dédié, aucune frame active
      if (move.maskWheel) {
        this._consumeInputBuffer(f, ['light', 'heavy', 'special', 'super', 'attackA']);
        f.state = STATE.MASK_WHEEL;
        f.currentMove = move;
        f.gatlingChain = 0;
        f.stateFrame = 0;
        f.yuWheelHover = -1;
        f.lastMoveName = move.name;
        if (f.grounded) f.vx *= 0.2;
        this.events.push({
          type: 'yu_wheel_open',
          ownerId: f.id,
          x: f.x,
          y: f.y - 112,
          masks: (C.YU_MASKS || []).slice(),
          broken: (f.yuMaskBroken || []).slice(),
        });
        return;
      }

      this._consumeInputBuffer(f, ['light', 'heavy', 'special', 'super', 'attackA']);
      f.state = STATE.ATTACK;
      f.currentMove = move;
      f.gatlingChain = gatlingStep;
      f.stateFrame = 0;
      f.moveHasHit = false;
      f.moveConnected = false;
      f.moveHitsDone = 0;
      f.nextHitFrame = move.startup;
      f.projectileSpawned = false;
      f.pinkCloudSpawned = false;
      f.duoSyncHitDone = false;
      f.nextDuoHitFrame = 0;
      f.counterParriedThisMove = false;
      f.lastMoveName = move.name;
      if (f.grounded) f.vx *= 0.25;
      if (move.invulnFrames) {
        f.invulnFrames = Math.max(f.invulnFrames, move.invulnFrames);
      }
      f.meter = clamp(f.meter + (move.meterGainWhiff || 0), 0, C.MAX_METER);

      // Flèche lourde de l'Ours : consommée au tir, puis rechargée avec le temps
      if (move.requiresHeavyArrow) {
        f.yuHeavyCharge = 0;
        this.events.push({ type: 'yu_heavy_fired', ownerId: f.id, x: f.x, y: f.y - 100 });
      }
      // Cross-up du Renard : traverse l'adversaire pendant quelques frames
      if (move.passThroughFrames) f.yuPassThrough = move.passThroughFrames;

      this.events.push({ type: 'whiff', ownerId: f.id, moveId: move.id });
    }

    _updatePhysics(f) {
      f.x += f.vx;
      f.y += f.vy;

      if (!f.grounded) {
        f.vy += C.GRAVITY;
        f.vx *= C.AIR_FRICTION;
        if (f.y >= C.GROUND_Y) {
          f.y = C.GROUND_Y;
          f.vy = 0;
          f.grounded = true;
          f.airDodgeUsed = false;
          f.airSpecialUpUsed = false;
          if (f.state === STATE.JUMP || f.state === STATE.AIR_DODGE) {
            f.state = STATE.IDLE;
            f.stateFrame = 0;
            f.vx *= 0.55;
          } else if (f.state === STATE.HITSTUN) {
            f.vx *= 0.5;
          } else if (f.state === STATE.KNOCKDOWN) {
            f.vx *= 0.4;
            this.events.push({ type: 'land_heavy', ownerId: f.id, x: f.x, y: f.y });
          }
        }
      } else {
        if (
          f.state !== STATE.WALK_FWD &&
          f.state !== STATE.WALK_BACK &&
          f.state !== STATE.IDLE &&
          f.state !== STATE.ROLL &&
          !(f.state === STATE.ATTACK && f.currentMove && f.currentMove.moveVelX)
        ) {
          f.vx *= C.GROUND_FRICTION;
          if (Math.abs(f.vx) < 0.15) f.vx = 0;
        }
      }

      f.x = clamp(f.x, C.STAGE_LEFT, C.STAGE_RIGHT);
    }

    _resolvePushboxes() {
      // Ne pas bloquer pendant une roulade / esquive aerienne / cross-up / engloutissement
      if (
        this.p1.state === STATE.ROLL ||
        this.p2.state === STATE.ROLL ||
        this.p1.state === STATE.AIR_DODGE ||
        this.p2.state === STATE.AIR_DODGE ||
        this.p1.state === STATE.SWALLOWED ||
        this.p2.state === STATE.SWALLOWED ||
        this.p1.yuPassThrough > 0 ||
        this.p2.yuPassThrough > 0
      ) {
        return;
      }
      if (Math.abs(this.p1.y - this.p2.y) > 95) return;

      const b1 = this.getPushbox(this.p1);
      const b2 = this.getPushbox(this.p2);
      if (!rectsOverlap(b1, b2)) return;

      const overlapX =
        Math.min(b1.x + b1.width, b2.x + b2.width) - Math.max(b1.x, b2.x);
      if (overlapX <= 0) return;

      const dir = this.p1.x <= this.p2.x ? -1 : 1;
      const half = overlapX / 2 + 0.5;
      this.p1.x = clamp(this.p1.x + dir * half, C.STAGE_LEFT, C.STAGE_RIGHT);
      this.p2.x = clamp(this.p2.x - dir * half, C.STAGE_LEFT, C.STAGE_RIGHT);
    }

    _updateProjectiles() {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (p.hitCooldown > 0) p.hitCooldown--;

        if (p.kind === 'blade_boomerang') {
          p.spinAngle = (p.spinAngle || 0) + 0.45 * p.facing;
          if (p.phase === 'out') {
            p.x += p.vx;
            p.y += p.vy || 0;
            const distTraveled = Math.abs(p.x - p.originX);
            if (
              distTraveled >= (p.maxDist || 340) ||
              p.x <= C.STAGE_LEFT + 16 ||
              p.x >= C.STAGE_RIGHT - 16
            ) {
              p.phase = 'return';
              p.hitCooldown = 0;
              p.x = clamp(p.x, C.STAGE_LEFT + 16, C.STAGE_RIGHT - 16);
            }
          } else {
            const owner = p.ownerId === 'p1' ? this.p1 : this.p2;
            const tx = owner.x;
            const ty = owner.y - 84;
            const dx = tx - p.x;
            const dy = ty - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 26) {
              this.projectiles.splice(i, 1);
              continue;
            }
            const spd = p.returnSpeed || 13.5;
            p.vx = (dx / dist) * spd;
            p.vy = (dy / dist) * spd;
            p.x += p.vx;
            p.y += p.vy;
          }
        } else if (p.kind === 'blade_homing') {
          p.spinAngle = (p.spinAngle || 0) + 0.55 * p.facing;
          if (p.phase === 'rise') {
            p.x += p.vx;
            p.y += p.vy || 0;
            p.phaseTimer--;
            if (p.phaseTimer <= 0) {
              p.phase = 'lock';
              p.phaseTimer =
                (p.move && p.move.spawnsProjectile && p.move.spawnsProjectile.pauseFrames) || 5;
              p.vx = 0;
              p.vy = 0;
            }
          } else if (p.phase === 'lock') {
            p.phaseTimer--;
            if (p.phaseTimer <= 0) {
              const opp = p.ownerId === 'p1' ? this.p2 : this.p1;
              const tx = opp.x;
              const ty = opp.y - 74;
              const dx = tx - p.x;
              const dy = ty - p.y;
              const dist = Math.hypot(dx, dy) || 1;
              const spd = p.diveSpeed || 15.5;
              p.vx = (dx / dist) * spd;
              p.vy = (dy / dist) * spd;
              p.phase = 'dive';
            }
          } else {
            p.x += p.vx;
            p.y += p.vy || 0;
            if (p.y >= C.GROUND_Y) {
              this.projectiles.splice(i, 1);
              continue;
            }
          }
        } else if (typeof p.kind === 'string' && p.kind.indexOf('arrow') === 0) {
          // Flèches de Yu : chute, guidage, onde de choc au sol et disparition au contact
          this._updateYuArrow(p);
          if (p.dead) {
            this.projectiles.splice(i, 1);
            continue;
          }
        } else {
          if (p.gravityDelay > 0) p.gravityDelay--;
          else if (p.gravity) p.vy = (p.vy || 0) + p.gravity;
          p.x += p.vx;
          p.y += p.vy || 0;
          if (p.vanishOnGround && p.y >= C.GROUND_Y - 2) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }

        if (p.lifetime !== null) {
          p.lifetime--;
          if (p.lifetime <= 0) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
        if (
          p.x < C.STAGE_LEFT - 140 ||
          p.x > C.STAGE_RIGHT + 140 ||
          p.y < -320 ||
          p.y > C.GROUND_Y + 80
        ) {
          this.projectiles.splice(i, 1);
        }
      }

      for (let i = 0; i < this.projectiles.length; i++) {
        for (let j = i + 1; j < this.projectiles.length; j++) {
          const a = this.projectiles[i];
          const b = this.projectiles[j];
          if (a.ownerId === b.ownerId) continue;
          const ra = { x: a.x - a.width / 2, y: a.y - a.height / 2, width: a.width, height: a.height };
          const rb = { x: b.x - b.width / 2, y: b.y - b.height / 2, width: b.width, height: b.height };
          if (rectsOverlap(ra, rb)) {
            a.hitsRemaining--;
            b.hitsRemaining--;
            this.events.push({
              type: 'clash',
              x: (a.x + b.x) / 2,
              y: (a.y + b.y) / 2,
            });
          }
        }
      }
      this.projectiles = this.projectiles.filter((p) => p.hitsRemaining > 0);
    }

    _updatePinkClouds() {
      for (let i = this.pinkClouds.length - 1; i >= 0; i--) {
        const cloud = this.pinkClouds[i];
        cloud.framesLeft--;
        if (cloud.framesLeft <= 0) {
          this.pinkClouds.splice(i, 1);
          continue;
        }
        for (let r = cloud.ripples.length - 1; r >= 0; r--) {
          cloud.ripples[r].life--;
          if (cloud.ripples[r].life <= 0) cloud.ripples.splice(r, 1);
        }
        // Ondulations subtiles du nuage quand un combattant bouge ou attaque dedans
        for (const f of [this.p1, this.p2]) {
          if (
            Math.abs(f.x - cloud.x) <= cloud.radiusX &&
            f.y >= C.GROUND_Y - cloud.height
          ) {
            const moving = Math.abs(f.vx) > 0.45 || Math.abs(f.vy) > 0.45;
            const attacking = f.state === STATE.ATTACK && f.stateFrame % 5 === 0;
            if ((moving && this.frame % 6 === 0) || attacking) {
              cloud.ripples.push({
                x: f.x,
                y: f.y - 62,
                radius: attacking ? 26 : 18,
                life: 16,
                maxLife: 16,
              });
              if (cloud.ripples.length > 8) cloud.ripples.shift();
            }
          }
        }
      }
    }

    _checkMeleeHit(attacker, defender, defenderInput) {
      const m = attacker.currentMove;
      if (!m) return;

      const maxHits = m.multiHit || 1;
      if (maxHits > 1) {
        if (attacker.moveHitsDone >= maxHits || attacker.stateFrame < attacker.nextHitFrame) {
          return;
        }
      } else if (attacker.moveHasHit) {
        return;
      }

      const hitbox = this.getActiveHitbox(attacker);
      if (!hitbox) return;

      // 1. Verifier d'abord Charles / le combattant actif en premiere ligne
      const canHitActive =
        defender.invulnFrames <= 0 &&
        defender.state !== STATE.KNOCKDOWN &&
        defender.state !== STATE.SWALLOWED &&
        defender.state !== STATE.KO;
      const hurtbox = canHitActive ? this.getHurtbox(defender) : null;
      const hitsActive = Boolean(hurtbox && rectsOverlap(hitbox, hurtbox));

      // 2. Si le combattant actif n'est pas touche, verifier Charlotte vulnerable en retrait (pendant les 10s de Charles)
      const anchorBox = !hitsActive ? this.getCharlotteAnchorHurtbox(defender) : null;
      const hitsCharlotteAnchor = Boolean(anchorBox && rectsOverlap(hitbox, anchorBox));

      if (!hitsActive && !hitsCharlotteAnchor) return;

      const targetBox = hitsActive ? hurtbox : anchorBox;
      const impactX = (Math.max(hitbox.x, targetBox.x) + Math.min(hitbox.x + hitbox.width, targetBox.x + targetBox.width)) / 2;
      const impactY = (Math.max(hitbox.y, targetBox.y) + Math.min(hitbox.y + hitbox.height, targetBox.y + targetBox.height)) / 2;

      // Posture de Contre (Charlotte / Charles Special Bas) : pare melee (hors Super) -> Riposte immediate !
      if (hitsActive && this._isInCounterWindow(defender) && m.category !== 'super') {
        const cw = defender.currentMove.counterWindow;
        attacker.moveHasHit = true;
        attacker.moveHitsDone = maxHits;
        if (attacker.x !== defender.x) {
          defender.facing = attacker.x > defender.x ? 1 : -1;
        }
        this.hitstopFrames = Math.max(this.hitstopFrames, 9);
        this.events.push({
          type: 'counter_parry',
          x: impactX,
          y: impactY,
          attackerId: attacker.id,
          defenderId: defender.id,
        });
        const riposteMove = MOVES[cw.riposteMoveId];
        if (riposteMove) {
          this._startMove(defender, riposteMove);
        }
        defender.counterParriedThisMove = true;
        return;
      }

      attacker.moveHitsDone++;
      if (maxHits > 1) {
        attacker.nextHitFrame = attacker.stateFrame + (m.multiHitInterval || 4);
        if (attacker.moveHitsDone >= maxHits) attacker.moveHasHit = true;
      } else {
        attacker.moveHasHit = true;
      }
      attacker.moveConnected = true;

      if (hitsCharlotteAnchor) {
        // Charlotte touchee en retrait pendant sa danse -> coupe immediatement le buff et Charles disparait !
        this._returnControlToCharlotte(defender, true);
        this.events.push({
          type: 'charlotte_buff_broken',
          ownerId: defender.id,
          attackerId: attacker.id,
          x: impactX,
          y: impactY,
        });
        // Charlotte en train de danser ne peut pas bloquer ce coup direct
        this._applyHit(attacker, defender, m, emptyInput(), impactX, impactY, false);
        return;
      }

      this._applyHit(attacker, defender, m, defenderInput, impactX, impactY, false);
    }

    _checkProjectileHits(in1, in2) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (p.hitCooldown > 0) continue;
        if (p.isIllusion) continue; // Flèches d'illusion (Renard) ne touchent pas
        if (p.kind === 'blade_boomerang' && p.phase === 'return' && p.returnedHitDone) continue;

        const attacker = p.ownerId === 'p1' ? this.p1 : this.p2;
        const defender = p.ownerId === 'p1' ? this.p2 : this.p1;
        const defInput = p.ownerId === 'p1' ? in2 : in1;

        const pRect = {
          x: p.x - p.width / 2,
          y: p.y - p.height / 2,
          width: p.width,
          height: p.height,
        };

        const canHitActive =
          defender.invulnFrames <= 0 &&
          defender.state !== STATE.KNOCKDOWN &&
          defender.state !== STATE.SWALLOWED &&
          defender.state !== STATE.KO;
        const hurtbox = canHitActive ? this.getHurtbox(defender) : null;
        const hitsActive = Boolean(hurtbox && rectsOverlap(pRect, hurtbox));

        const anchorBox = !hitsActive ? this.getCharlotteAnchorHurtbox(defender) : null;
        const hitsCharlotteAnchor = Boolean(anchorBox && rectsOverlap(pRect, anchorBox));

        if (hitsActive || hitsCharlotteAnchor) {
          // Posture de Contre face a un projectile (hors Super) : destruction + gain de jauge
          if (hitsActive && this._isInCounterWindow(defender) && !p.isSuper) {
            defender.meter = clamp(defender.meter + 12, 0, C.MAX_METER);
            defender.counterParriedThisMove = true;
            defender.state = STATE.IDLE;
            defender.stateFrame = 0;
            defender.currentMove = null;
            defender.gatlingChain = 0;
            this.hitstopFrames = Math.max(this.hitstopFrames, 6);
            this.events.push({
              type: 'projectile_parry',
              x: p.x,
              y: p.y,
              defenderId: defender.id,
            });
            this.projectiles.splice(i, 1);
            continue;
          }

          let hitMove = p.duoBoosted
            ? Object.assign({}, p.move, {
                damage: Math.round(p.move.damage * (C.CHARLOTTE_BUFF_DAMAGE_MULT || 1.25)),
                chipDamage: Math.round((p.move.chipDamage || 0) * (C.CHARLOTTE_BUFF_DAMAGE_MULT || 1.25)),
              })
            : p.move;
          // Flèche Loup de Yu : unblockable (perfore la garde)
          if (p.unblockable) {
            hitMove = Object.assign({}, hitMove, { unblockable: true });
          }
          // Crachat visqueux d'Aaren : applique slowFrames a l'impact
          if (p.appliesSlow) {
            hitMove = Object.assign({}, hitMove, {
              slowFrames: Math.max(hitMove.slowFrames || 0, p.appliesSlow),
            });
          }
          // Modificateurs portés par la flèche elle-même (lancer, plaquage, brise-élan, anti-air)
          if (p.launchVy) hitMove = Object.assign({}, hitMove, { launchVy: p.launchVy });
          if (p.slamDown) {
            hitMove = Object.assign({}, hitMove, { slamDown: true, knockdown: true, launchVy: -4.5 });
          }
          if (p.knockbackCorner) {
            hitMove = Object.assign({}, hitMove, {
              knockbackCorner: true,
              pushbackHit: Math.max(hitMove.pushbackHit || 0, 30),
            });
          }
          if (p.antiair && !defender.grounded) {
            hitMove = Object.assign({}, hitMove, { knockdown: true, slamDown: true, launchVy: -5 });
          }
          // Double Fantomatique (Renard) : le stun de 1,5 s ne s'applique qu'à
          // la PREMIÈRE flèche fantôme qui touche, jamais en boucle infinie
          if (
            p.ghostShot &&
            !attacker.yuGhostStunUsed &&
            !this._canBlock(defender, defInput, hitMove.hitLevel || 'mid')
          ) {
            hitMove = Object.assign({}, hitMove, { hitstun: C.YU_FOX_STUN_FRAMES || 90 });
            attacker.yuGhostStunUsed = true;
            this.events.push({
              type: 'yu_ghost_stun',
              ownerId: attacker.id,
              defenderId: defender.id,
              x: p.x,
              y: p.y,
            });
          }

          if (hitsCharlotteAnchor) {
            this._returnControlToCharlotte(defender, true);
            this.events.push({
              type: 'charlotte_buff_broken',
              ownerId: defender.id,
              attackerId: attacker.id,
              x: p.x,
              y: p.y,
            });
            this._applyHit(attacker, defender, hitMove, emptyInput(), p.x, p.y, true);
          } else {
            this._applyHit(attacker, defender, hitMove, defInput, p.x, p.y, true);
          }

          p.hitsRemaining--;
          if (p.kind === 'blade_boomerang') {
            p.hitCooldown = 28;
            if (p.phase === 'return') p.returnedHitDone = true;
          } else {
            p.hitCooldown = 6;
          }
          if (p.hitsRemaining <= 0) {
            this.projectiles.splice(i, 1);
          }
        }
      }
    }

    _canBlock(defender, defenderInput, hitLevel) {
      if (!defender.grounded) return false;
      if ((defender.aarenKoglogExitVuln || 0) > 0) return false;
      const blockableState =
        defender.state === STATE.IDLE ||
        defender.state === STATE.WALK_BACK ||
        defender.state === STATE.CROUCH ||
        defender.state === STATE.BLOCKSTUN;
      if (!blockableState) return false;

      const holdingBack =
        defender.facing === 1 ? defenderInput.left : defenderInput.right;
      if (!holdingBack) return false;

      const crouching = defenderInput.down;
      if (hitLevel === 'low' && !crouching) return false;
      if (hitLevel === 'high' && crouching) return false;
      return true;
    }

    _applyHit(attacker, defender, move, defenderInput, impactX, impactY, isProjectile) {
      // Bouclier mobile d'Aaren & Bimi (40f, 2 PV, brise immediatement par unblockable)
      if ((defender.aarenShieldFrames || 0) > 0 && (defender.aarenShieldHp || 0) > 0) {
        if (move.unblockable) {
          defender.aarenShieldHp = 0;
          defender.aarenShieldFrames = 0;
          defender.currentMove = null;
          this.events.push({
            type: 'aaren_shield_shatter',
            ownerId: defender.id,
            attackerId: attacker.id,
            x: impactX,
            y: impactY,
            moveId: move.id,
          });
        } else {
          defender.aarenShieldHp--;
          defender.meter = clamp(defender.meter + 5, 0, C.MAX_METER);
          this.hitstopFrames = Math.max(this.hitstopFrames, Math.min(6, move.hitstop || 5));
          this.events.push({
            type: 'aaren_shield_block',
            ownerId: defender.id,
            attackerId: attacker.id,
            hpLeft: defender.aarenShieldHp,
            x: impactX,
            y: impactY,
            moveId: move.id,
          });
          if (defender.aarenShieldHp <= 0) {
            defender.aarenShieldFrames = 0;
            defender.currentMove = null;
            defender.state = STATE.IDLE;
            defender.stateFrame = 0;
            this.events.push({
              type: 'aaren_shield_break',
              ownerId: defender.id,
              x: impactX,
              y: impactY,
            });
          }
          return;
        }
      }

      const wouldBlock = this._canBlock(defender, defenderInput, move.hitLevel);
      let blocked = wouldBlock;
      if (move.unblockable && wouldBlock) {
        blocked = false;
        this.events.push({
          type: 'guard_break',
          x: impactX,
          y: impactY,
          attackerId: attacker.id,
          defenderId: defender.id,
          moveId: move.id,
        });
      }
      const pushDir = attacker.x <= defender.x ? 1 : -1;

      this.hitstopFrames = Math.max(this.hitstopFrames, move.hitstop);

      const defenderIsCharles = defender.charId === 'charlotte' && defender.doubleTimer > 0;
      const attackerIsCharles = attacker.charId === 'charlotte' && attacker.doubleTimer > 0;
      const isCharlesShockwave = Boolean(
        !isProjectile && attackerIsCharles && move.gatlingStep === 3
      );

      if (blocked) {
        const chip = defenderIsCharles ? 0 : (move.chipDamage || 0);
        if (chip > 0) {
          const minHp = move.category === 'super' ? 0 : 1;
          defender.health = Math.max(minHp, defender.health - chip);
        }
        defender.state = STATE.BLOCKSTUN;
        defender.stateFrame = 0;
        defender.stunFrames = move.blockstun;
        defender.vx = pushDir * (isCharlesShockwave ? Math.max(move.pushbackBlock, 12.5) : move.pushbackBlock);

        const nearCorner =
          (pushDir === 1 && defender.x >= C.STAGE_RIGHT - 16) ||
          (pushDir === -1 && defender.x <= C.STAGE_LEFT + 16);
        if (nearCorner && !isProjectile) {
          attacker.vx = -pushDir * move.pushbackBlock * 0.85;
        }

        attacker.meter = clamp(attacker.meter + (move.meterGainBlock || 0), 0, C.MAX_METER);
        defender.meter = clamp(defender.meter + 3, 0, C.MAX_METER);

        if (isCharlesShockwave) {
          this.events.push({
            type: 'charles_shockwave',
            ownerId: attacker.id,
            defenderId: defender.id,
            x: impactX,
            y: impactY,
            facing: attacker.facing,
          });
        }

        this.events.push({
          type: 'block',
          x: impactX,
          y: impactY,
          defenderId: defender.id,
          moveId: move.id,
        });
      } else {
        const wasInHitstun = defender.state === STATE.HITSTUN;
        attacker.comboCount = wasInHitstun ? attacker.comboCount + 1 : 1;
        attacker.comboTimer = 55;

        // Bonus +25% degats sur le 1er combo apres Love Song Finale (stun 5s) !
        const brokeCharmStun = Boolean(defender.charmStunActive && !move.charmStunFrames);
        if (brokeCharmStun) {
          defender.charmStunActive = false;
          defender.charmComboBonus = true;
          attacker.comboCount = 1; // Demarre un nouveau combo booste plein pot (+25%) !
        }
        const charmMult = defender.charmComboBonus && !move.charmStunFrames ? 1.25 : 1.0;

        // Buff de Charles (+25% degats melee, projectiles deja boostes, +15% sur onde de choc 3e Gatling)
        const charlesBuffMult =
          !isProjectile && attackerIsCharles && move.id !== 'charlotte_super_duo'
            ? (C.CHARLOTTE_BUFF_DAMAGE_MULT || 1.25) * (isCharlesShockwave ? 1.15 : 1.0)
            : 1.0;

        const scale = Math.max(0.65, 1 - (attacker.comboCount - 1) * 0.1);
        const rawDmg = Math.round(move.damage * scale * charmMult * charlesBuffMult);
        // Charles absorbe les degats PV (0 degat PV sur Charles, uniquement hitstun/recul !)
        const dmg = defenderIsCharles ? 0 : rawDmg;
        if (dmg > 0) {
          defender.health = Math.max(0, defender.health - dmg);
        }

        attacker.meter = clamp(attacker.meter + (move.meterGainHit || 0), 0, C.MAX_METER);
        defender.meter = clamp(defender.meter + Math.round(rawDmg * 0.08), 0, C.MAX_METER);

        defender.currentMove = null;
        defender.gatlingChain = 0;

        const isMultiHitIntermediate =
          !isProjectile &&
          !move.isDuoSyncHit &&
          move.multiHit &&
          attacker.moveHitsDone < move.multiHit;

        // Effet Wrap & Pull (Heart Lasso)
        if (move.pullTarget) {
          const targetX = clamp(
            attacker.x + attacker.facing * (move.pullDistance || 82),
            C.STAGE_LEFT,
            C.STAGE_RIGHT
          );
          defender.x = targetX;
          defender.vx = 0;
          defender.wrappedFrames = 24;
          this.events.push({
            type: 'lasso_pull',
            x: defender.x,
            y: defender.y - 68,
            attackerId: attacker.id,
            defenderId: defender.id,
          });
        } else {
          let pb = move.pushbackHit;
          if (isCharlesShockwave) {
            pb = Math.max(pb, C.CHARLOTTE_SHOCKWAVE_PUSHBACK || 16.5);
          } else if (isMultiHitIntermediate) {
            pb *= 0.25;
          }
          defender.vx = pushDir * pb;
        }

        if (isCharlesShockwave) {
          this.events.push({
            type: 'charles_shockwave',
            ownerId: attacker.id,
            defenderId: defender.id,
            x: impactX,
            y: impactY,
            facing: attacker.facing,
          });
        }

        // Effet Whip Trip / Slide Sweep (Normal Bas) : fait tomber au sol si pas d'enchainement
        if (move.wrapTrip) {
          defender.wrappedFrames = Math.max(defender.wrappedFrames, 18);
        }
        if (move.tripKnockdownDelay) {
          defender.tripKnockdownTimer = move.tripKnockdownDelay;
        } else {
          defender.tripKnockdownTimer = 0;
        }

        // Effet Super Art Love Song Finale : Stun charme 5 secondes (300 frames) !
        if (move.charmStunFrames) {
          defender.charmStunActive = true;
          defender.charmComboBonus = false;
          defender.bewitchedFrames = Math.max(defender.bewitchedFrames, move.charmStunFrames);
          this.events.push({
            type: 'love_song_stun',
            x: defender.x,
            y: defender.y - 118,
            attackerId: attacker.id,
            defenderId: defender.id,
            duration: move.charmStunFrames,
          });
        }

        // Effet Brume Rose (Stun leger puis Confusion, respecte hasNose)
        if (move.bewitchFrames || move.confuseFrames) {
          if (!move.requiresNose || defender.hasNose) {
            defender.bewitchedFrames = Math.max(defender.bewitchedFrames, move.bewitchFrames || 0);
            defender.confusedFrames = Math.max(defender.confusedFrames, move.confuseFrames || 0);
            this.events.push({
              type: 'bewitch',
              x: defender.x,
              y: defender.y - 115,
              defenderId: defender.id,
            });
          } else {
            this.events.push({
              type: 'immune',
              x: defender.x,
              y: defender.y - 115,
              defenderId: defender.id,
            });
          }
        }

        if (move.blackMistExplosion) {
          this.events.push({
            type: 'black_mist',
            x: defender.x,
            y: defender.y - 68,
            attackerId: attacker.id,
          });
        }

        // Effet Masque Loup de Yu : ralentissement 1.5s (90 frames)
        if (isProjectile && move.id === 'yu_special_arrow') {
          // Le masque est déterminé par le projectile, pas le move
        }

        // Ralentissement (Etreinte d'ombre d'Aaren / slowFrames)
        if (move.slowFrames) {
          defender.slowFrames = Math.max(defender.slowFrames || 0, move.slowFrames);
          this.events.push({
            type: 'aaren_slow',
            ownerId: attacker.id,
            defenderId: defender.id,
            x: defender.x,
            y: defender.y - 90,
            duration: move.slowFrames,
          });
        }

        defender.aarenKoglogExitVuln = 0;

        // Engloutissement par Bimi (aaren_counter_bite : SWALLOWED 20f -> crachat knockdown)
        if (move.swallowFrames) {
          defender.state = STATE.SWALLOWED;
          defender.stateFrame = 0;
          defender.swallowFrames = move.swallowFrames;
          defender.swallowOwnerId = attacker.id;
          defender.x = clamp(attacker.x + attacker.facing * 42, C.STAGE_LEFT, C.STAGE_RIGHT);
          defender.y = attacker.y;
          defender.vx = 0;
          defender.vy = 0;
          defender.grounded = true;
          defender.invulnFrames = Math.max(defender.invulnFrames, 2);
          defender.charmStunActive = false;
          defender.charmComboBonus = false;
          defender.tripKnockdownTimer = 0;
          this.events.push({
            type: 'aaren_swallow',
            ownerId: attacker.id,
            defenderId: defender.id,
            x: defender.x,
            y: defender.y - 80,
            duration: move.swallowFrames,
          });
        } else {
        const triggerKnockdown =
          !isMultiHitIntermediate &&
          (move.knockdown || isCharlesShockwave || (!defender.grounded && !move.charmStunFrames));
        if (triggerKnockdown) {
          defender.state = STATE.KNOCKDOWN;
          defender.stateFrame = 0;
          defender.vy = move.launchVy || (isCharlesShockwave ? -9.4 : -8.2);
          defender.grounded = false;
          defender.charmStunActive = false;
          defender.charmComboBonus = false;
          defender.tripKnockdownTimer = 0;
        } else {
          defender.state = STATE.HITSTUN;
          defender.stateFrame = 0;
          if (move.charmStunFrames) {
            defender.stunFrames = move.charmStunFrames;
          } else if (brokeCharmStun) {
            // 1er coup sur la cible charmee : transition fluide vers hitstun de combo booste !
            defender.stunFrames = move.hitstun + 4;
          } else {
            // Si Brume Rose touche un adversaire sans nez, stun reduit normal
            defender.stunFrames =
              move.requiresNose && !defender.hasNose ? 14 : move.hitstun;
          }
        }

        // Modificateurs Yu : projection jusqu'au coin, lancement en l'air (launcher), plaquage au sol
        if (move.knockbackCorner) {
          defender.vx = pushDir * Math.max(24, move.pushbackHit || 0);
        }
        if (move.launchVy && !triggerKnockdown) {
          defender.vy = move.launchVy;
          defender.grounded = false;
          defender.state = STATE.HITSTUN;
          defender.stateFrame = 0;
          defender.stunFrames = Math.max(defender.stunFrames || 0, move.hitstun || 16);
        }
        if (move.slamDown) {
          defender.state = STATE.KNOCKDOWN;
          defender.stateFrame = 0;
          defender.vy = -4.5;
          defender.grounded = false;
          defender.tripKnockdownTimer = 0;
        }
        }

        if (move.damage >= 80 || isCharlesShockwave) {
          this.shakeFrames = move.category === 'super' ? 14 : 9;
          this.shakeIntensity = move.category === 'super' ? 10 : 6;
        }

        this.events.push({
          type: 'hit',
          x: impactX,
          y: impactY,
          damage: dmg,
          charlesAbsorbed: defenderIsCharles,
          combo: attacker.comboCount,
          heavy: move.damage >= 80 || isCharlesShockwave,
          attackerId: attacker.id,
          defenderId: defender.id,
          moveId: move.id,
        });
      }

      if (!isProjectile && attacker.currentMove) {
        const remainingRecovery =
          attacker.currentMove.startup +
          attacker.currentMove.active +
          attacker.currentMove.recovery -
          attacker.stateFrame;
        const stun = blocked ? move.blockstun : move.hitstun;
        attacker.frameAdvantage = stun - remainingRecovery;
      }
    }

    _releaseSwallowedFighters() {
      for (const f of [this.p1, this.p2]) {
        if (f.state === STATE.SWALLOWED || (f.swallowFrames || 0) > 0 || f.swallowOwnerId) {
          f.swallowFrames = 0;
          f.swallowOwnerId = null;
          if (f.state === STATE.SWALLOWED) {
            f.invulnFrames = 0;
            f.state = f.health <= 0 ? STATE.KO : f.grounded ? STATE.IDLE : STATE.JUMP;
            f.stateFrame = 0;
          }
        }
      }
    }

    _triggerKO() {
      this._releaseSwallowedFighters();
      this.phase = PHASE.KO;
      this.phaseFrame = 0;
      this.shakeFrames = 14;
      this.shakeIntensity = 9;
      this.endReason = 'K.O.';

      if (this.p1.health <= 0 && this.p2.health <= 0) {
        this.roundWinnerId = 'draw';
        this.p1.state = STATE.KO;
        this.p2.state = STATE.KO;
      } else if (this.p1.health <= 0) {
        this.roundWinnerId = 'p2';
        this.p1.state = STATE.KO;
        this.p1.vy = -8;
        this.p1.grounded = false;
        this.p2.state = STATE.VICTORY;
      } else {
        this.roundWinnerId = 'p1';
        this.p2.state = STATE.KO;
        this.p2.vy = -8;
        this.p2.grounded = false;
        this.p1.state = STATE.VICTORY;
      }

      this.events.push({ type: 'ko', winnerId: this.roundWinnerId });
    }

    _triggerTimeOver() {
      this._releaseSwallowedFighters();
      this.phase = PHASE.KO;
      this.phaseFrame = 0;
      this.endReason = 'TIME OVER';

      const p1Pct = this.p1.health / this.p1.maxHealth;
      const p2Pct = this.p2.health / this.p2.maxHealth;

      if (p1Pct === p2Pct) {
        this.roundWinnerId = 'draw';
      } else if (p1Pct > p2Pct) {
        this.roundWinnerId = 'p1';
        this.p1.state = STATE.VICTORY;
      } else {
        this.roundWinnerId = 'p2';
        this.p2.state = STATE.VICTORY;
      }

      this.events.push({ type: 'time_over', winnerId: this.roundWinnerId });
    }

    _finishRound() {
      if (this.roundWinnerId === 'p1') this.p1.roundsWon++;
      else if (this.roundWinnerId === 'p2') this.p2.roundsWon++;

      if (this.p1.roundsWon >= C.ROUNDS_TO_WIN) {
        this.winnerId = 'p1';
        this.phase = PHASE.MATCH_END;
        this.phaseFrame = 0;
      } else if (this.p2.roundsWon >= C.ROUNDS_TO_WIN) {
        this.winnerId = 'p2';
        this.phase = PHASE.MATCH_END;
        this.phaseFrame = 0;
      } else {
        this.phase = PHASE.ROUND_END;
        this.phaseFrame = 0;
      }
    }
  }

  const exported = { FightEngine, emptyInput };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.SF = root.SF || {};
    root.SF.Engine = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
