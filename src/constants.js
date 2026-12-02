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

    // Yu Mechanics (Artémis · The Hunter — Masques animaux temporaires)
    YU_MASKS: ['bear', 'wolf', 'eagle', 'fox'],
    YU_MASK_NAMES: { bear: 'Ours', wolf: 'Loup', eagle: 'Aigle', fox: 'Renard' },
    // Couleurs officielles du set : Ours marron, Loup noir/gris, Aigle blanc, Renard orange
    // normal = flèches tirées sans masque porté (bois neutre)
    YU_MASK_COLORS: { normal: '#e2e8f0', bear: '#b45309', wolf: '#4b5563', eagle: '#f8fafc', fox: '#f97316' },
    YU_MASK_DURATION_FRAMES: 300, // 5 s portés avant que le masque ne se brise
    YU_MASK_WHEEL_FRAMES: 150, // Durée d'ouverture de la roue crantée (Normal Bas) : 2,5 s pour viser
    YU_MASK_WHEEL_HOLD_FRAME: 12, // Une direction MAINTENUE 0,2 s valide le masque (le Bas sert à ouvrir)
    YU_MASK_WHEEL_LOCK_FRAMES: 8, // Après validation, on avale les entrées pour ne pas sauter/marcher
    YU_MASK_WHEEL_SLOTS: { up: 0, right: 1, down: 2, left: 3 }, // direction -> index de masque
    YU_HEAVY_ARROW_RECHARGE_FRAMES: 540, // 9 s (flèche lourde de l'Ours, visible dans le dos)
    YU_FOX_DECOY_FRAMES: 180, // 3 s : clone leurre immobile
    YU_FOX_CLONE_FRAMES: 42, // Durée du clone laissé par la feinte dans le dos
    YU_FOX_GHOST_FRAMES: 300, // 5 s : double fantomatique qui tire en rafale
    YU_FOX_GHOST_INTERVAL: 20, // Une salve toutes les 20 frames
    YU_FOX_STUN_FRAMES: 90, // 1.5 s de stun à l'apparition du double
    YU_EAGLE_MARK_DELAY_FRAMES: 48, // Œil de l'Aigle : délai avant la frappe céleste sur la marque
    YU_SUPER_DURATION_FRAMES: 270, // 4.5 s de Pluie des 4 Masques
    YU_SUPER_INVULN_FRAMES: 34, // Invincibilité de démarrage pendant la flèche vers le ciel
    // Vagues densifiées : plusieurs flèches réelles par tick (l'Aigle reste
    // raisonnable : ses flèches guidées suivent déjà la cible).
    YU_SUPER_WAVES: [
      { mask: 'fox', start: 14, end: 64, every: 4, shots: 2, illusion: true },
      { mask: 'wolf', start: 84, end: 130, every: 3, shots: 2 },
      { mask: 'eagle', start: 150, end: 194, every: 8, shots: 1 },
      { mask: 'bear', start: 214, end: 250, every: 5, shots: 2 },
    ],

    // Aaren & Bimi Mechanics (Koglog · Shadow Symbiote)
    AAREN_SHIELD_DURATION_FRAMES: 40,
    AAREN_SHIELD_MAX_HP: 2,
    AAREN_SHIELD_ADVANCE_SPEED: 2.0,
    AAREN_COUNTER_SWALLOW_FRAMES: 20,
    AAREN_TRAMPOLINE_VY: -22,
    AAREN_TRAMPOLINE_INVULN_FRAMES: 4,
    AAREN_KOGLOG_DURATION_FRAMES: 270, // 4,5 secondes @ 60 FPS
    AAREN_KOGLOG_SPEED_MULT: 1.25, // +25% vitesse de deplacement
    AAREN_KOGLOG_EXIT_VULN_FRAMES: 12,
    AAREN_BIMI_EXTEND_HURTBOX_BONUS: 26,
    AAREN_SLOW_FACTOR: 0.65,
    AAREN_SLOW_DURATION_FRAMES: 90,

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
      MASK_WHEEL: 'MASK_WHEEL',
      SWALLOWED: 'SWALLOWED',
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
