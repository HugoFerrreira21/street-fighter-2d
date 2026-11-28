(function (root) {
  'use strict';

  const CONSTANTS = {
    // Resolution logique (16:9) & Arene elargie facon Smash Bros
    STAGE_WIDTH: 960,
    STAGE_HEIGHT: 540,
    GROUND_Y: 460,
    STAGE_LEFT: -300,
    STAGE_RIGHT: 1260,
    WORLD_LEFT: -420,
    WORLD_RIGHT: 1380,

    // Boucle de simulation fixe (deterministe, prete pour le reseau)
    FPS: 60,
    FIXED_DT: 1 / 60,

    // Physique des combattants (fluide facon Smash Bros)
    GRAVITY: 0.92,
    WALK_FORWARD_SPEED: 6.4,
    WALK_BACKWARD_SPEED: 5.2,
    GROUND_ACCEL: 0.85,
    GROUND_DECEL: 0.78,
    SKID_THRESHOLD: 3.6,
    JUMP_VELOCITY: -18.2,
    JUMP_FORWARD_SPEED: 5.6,
    JUMP_BACKWARD_SPEED: 4.6,
    GROUND_FRICTION: 0.84,
    AIR_FRICTION: 0.985,

    // Esquives (Roulade & Air Dodge)
    ROLL_FRAMES: 20,
    ROLL_INVULN_FRAMES: 13,
    ROLL_SPEED: 10.5,
    AIR_DODGE_FRAMES: 18,
    AIR_DODGE_INVULN_FRAMES: 12,
    AIR_DODGE_SPEED: 8.5,

    // Dimensions par defaut
    PUSHBOX_WIDTH: 54,
    STAND_HEIGHT: 132,
    CROUCH_HEIGHT: 86,
    HURTBOX_WIDTH: 62,

    // Regles de match
    MAX_HEALTH: 1000,
    MAX_METER: 100,
    ROUND_TIME_SECONDS: 99,
    ROUNDS_TO_WIN: 2,
    INTRO_FRAMES: 90,
    KO_FRAMES: 110,
    ROUND_END_FRAMES: 75,

    // Wakeup / Knockdown & Sonya Mechanics
    KNOCKDOWN_FRAMES: 38,
    WAKEUP_INVULN_FRAMES: 10,
    INPUT_BUFFER_FRAMES: 6,
    GATLING_MAX_CHAIN: 3,
    PINK_CLOUD_DURATION: 300, // 5 secondes @ 60 FPS
    PINK_CLOUD_RADIUS_X: 118,
    PINK_CLOUD_HEIGHT: 154,
    LOVE_SONG_STUN_FRAMES: 300, // 5 secondes @ 60 FPS

    // Charlotte Mechanics (Apollon · Twin-Blade Dancer)
    CHARLOTTE_DOUBLE_DURATION: 600, // 10 secondes @ 60 FPS
    CHARLOTTE_BUFF_DAMAGE_MULT: 1.25, // +25% degats pour Charles
    CHARLOTTE_BUFF_SPEED_MULT: 1.2, // +20% vitesse pour Charles
    CHARLOTTE_BACKLINE_OFFSET: 150, // Ecart initial de Charlotte en retrait pendant le buff
    CHARLOTTE_SHOCKWAVE_PUSHBACK: 16.5, // Onde de choc 3e coup Gatling de Charles
    CHARLOTTE_DUO_DAMAGE_MULT: 0.45,
    CHARLOTTE_DUO_RANGE_BONUS: 30,

    // Etats des combattants
    STATE: {
      IDLE: 'IDLE',
      WALK_FWD: 'WALK_FWD',
      WALK_BACK: 'WALK_BACK',
      CROUCH: 'CROUCH',
      JUMP: 'JUMP',
      ROLL: 'ROLL',
      AIR_DODGE: 'AIR_DODGE',
      ATTACK: 'ATTACK',
      HITSTUN: 'HITSTUN',
      BLOCKSTUN: 'BLOCKSTUN',
      KNOCKDOWN: 'KNOCKDOWN',
      WAKEUP: 'WAKEUP',
      KO: 'KO',
      VICTORY: 'VICTORY',
    },

    // Phases de match
    PHASE: {
      INTRO: 'INTRO',
      FIGHT: 'FIGHT',
      KO: 'KO',
      ROUND_END: 'ROUND_END',
      MATCH_END: 'MATCH_END',
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONSTANTS;
  } else {
    root.SF = root.SF || {};
    root.SF.CONSTANTS = CONSTANTS;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
