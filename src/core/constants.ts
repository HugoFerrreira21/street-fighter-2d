export const PIXELS_PER_METER = 114 as const;

export const DEMO_CONFIG = {
  onlineEnabled: false,
  roster: ['sonya', 'charlotte', 'yu', 'aaren'] as const,
  stages: ['love_song_arena', 'artemis_glade', 'apollo_studio'] as const,
} as const;

// Resolution logique (16:9) & Arene elargie facon Smash Bros
export const STAGE_WIDTH = 960;
export const STAGE_HEIGHT = 540;
export const GROUND_Y = 460;
export const STAGE_LEFT = -300;
export const STAGE_RIGHT = 1260;
export const WORLD_LEFT = -420;
export const WORLD_RIGHT = 1380;

// Boucle de simulation fixe (deterministe, prete pour le reseau)
export const FPS = 60;
export const FIXED_DT = 1 / 60;

// Physique des combattants (fluide facon Smash Bros)
export const GRAVITY = 0.92;
export const WALK_FORWARD_SPEED = 6.4;
export const WALK_BACKWARD_SPEED = 5.2;
export const GROUND_ACCEL = 0.85;
export const GROUND_DECEL = 0.78;
export const SKID_THRESHOLD = 3.6;
export const JUMP_VELOCITY = -18.2;
export const JUMP_FORWARD_SPEED = 5.6;
export const JUMP_BACKWARD_SPEED = 4.6;
export const GROUND_FRICTION = 0.84;
export const AIR_FRICTION = 0.985;

// Esquives (Roulade & Air Dodge)
export const ROLL_FRAMES = 20;
export const ROLL_INVULN_FRAMES = 13;
export const ROLL_SPEED = 10.5;
export const AIR_DODGE_FRAMES = 18;
export const AIR_DODGE_INVULN_FRAMES = 12;
export const AIR_DODGE_SPEED = 8.5;

// Dimensions par defaut
export const PUSHBOX_WIDTH = 54;
export const STAND_HEIGHT = 132;
export const CROUCH_HEIGHT = 86;
export const HURTBOX_WIDTH = 62;

// Regles de match
export const MAX_HEALTH = 1000;
export const MAX_METER = 100;
export const ROUND_TIME_SECONDS = 99;
export const ROUNDS_TO_WIN = 2;
export const INTRO_FRAMES = 90;
export const KO_FRAMES = 110;
export const ROUND_END_FRAMES = 75;

// Wakeup / Knockdown & Sonya Mechanics
export const KNOCKDOWN_FRAMES = 38;
export const WAKEUP_INVULN_FRAMES = 10;
export const INPUT_BUFFER_FRAMES = 6;
export const GATLING_MAX_CHAIN = 3;
export const PINK_CLOUD_DURATION = 300;
export const PINK_CLOUD_RADIUS_X = 118;
export const PINK_CLOUD_HEIGHT = 154;
export const LOVE_SONG_STUN_FRAMES = 300;

// Charlotte Mechanics (Apollon · Twin-Blade Dancer)
export const CHARLOTTE_DOUBLE_DURATION = 600;
export const CHARLOTTE_BUFF_DAMAGE_MULT = 1.25;
export const CHARLOTTE_BUFF_SPEED_MULT = 1.2;
export const CHARLOTTE_BACKLINE_OFFSET = 150;
export const CHARLOTTE_SHOCKWAVE_PUSHBACK = 16.5;
export const CHARLOTTE_DUO_DAMAGE_MULT = 0.45;
export const CHARLOTTE_DUO_RANGE_BONUS = 30;

// Yu Mechanics (Artémis · The Hunter — Masques animaux temporaires)
export const YU_MASKS = ['bear', 'wolf', 'eagle', 'fox'] as const;
export const YU_MASK_NAMES = {
  bear: 'Ours',
  wolf: 'Loup',
  eagle: 'Aigle',
  fox: 'Renard',
} as const;
export const YU_MASK_COLORS = {
  normal: '#e2e8f0',
  bear: '#b45309',
  wolf: '#4b5563',
  eagle: '#f8fafc',
  fox: '#f97316',
} as const;
export const YU_MASK_DURATION_FRAMES = 300;
export const YU_MASK_WHEEL_FRAMES = 150;
export const YU_MASK_WHEEL_HOLD_FRAME = 12;
export const YU_MASK_WHEEL_LOCK_FRAMES = 8;
export const YU_MASK_WHEEL_SLOTS = { up: 0, right: 1, down: 2, left: 3 } as const;
export const YU_HEAVY_ARROW_RECHARGE_FRAMES = 540;
export const YU_FOX_DECOY_FRAMES = 180;
export const YU_FOX_CLONE_FRAMES = 42;
export const YU_FOX_GHOST_FRAMES = 300;
export const YU_FOX_GHOST_INTERVAL = 20;
export const YU_FOX_STUN_FRAMES = 90;
export const YU_EAGLE_MARK_DELAY_FRAMES = 48;
export const YU_SUPER_DURATION_FRAMES = 270;
export const YU_SUPER_INVULN_FRAMES = 34;

export interface YuSuperWaveDef {
  readonly mask: 'fox' | 'wolf' | 'eagle' | 'bear';
  readonly start: number;
  readonly end: number;
  readonly every: number;
  readonly shots: number;
  readonly illusion?: boolean;
}

export const YU_SUPER_WAVES: readonly YuSuperWaveDef[] = [
  { mask: 'fox', start: 14, end: 64, every: 4, shots: 2, illusion: true },
  { mask: 'wolf', start: 84, end: 130, every: 3, shots: 2 },
  { mask: 'eagle', start: 150, end: 194, every: 8, shots: 1 },
  { mask: 'bear', start: 214, end: 250, every: 5, shots: 2 },
] as const;

// Aaren & Bimi Mechanics (Koglog · Shadow Symbiote)
export const AAREN_SHIELD_DURATION_FRAMES = 40;
export const AAREN_SHIELD_MAX_HP = 2;
export const AAREN_SHIELD_ADVANCE_SPEED = 2.0;
export const AAREN_COUNTER_SWALLOW_FRAMES = 20;
export const AAREN_TRAMPOLINE_VY = -22;
export const AAREN_TRAMPOLINE_INVULN_FRAMES = 4;
export const AAREN_KOGLOG_DURATION_FRAMES = 270;
export const AAREN_KOGLOG_SPEED_MULT = 1.25;
export const AAREN_KOGLOG_EXIT_VULN_FRAMES = 12;
export const AAREN_BIMI_EXTEND_HURTBOX_BONUS = 26;
export const AAREN_SLOW_FACTOR = 0.65;
export const AAREN_SLOW_DURATION_FRAMES = 90;

export const STATE = {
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
} as const;

export const PHASE = {
  INTRO: 'INTRO',
  FIGHT: 'FIGHT',
  KO: 'KO',
  ROUND_END: 'ROUND_END',
  MATCH_END: 'MATCH_END',
} as const;

export const CONSTANTS = {
  PIXELS_PER_METER,
  DEMO_CONFIG,
  STAGE_WIDTH,
  STAGE_HEIGHT,
  GROUND_Y,
  STAGE_LEFT,
  STAGE_RIGHT,
  WORLD_LEFT,
  WORLD_RIGHT,
  FPS,
  FIXED_DT,
  GRAVITY,
  WALK_FORWARD_SPEED,
  WALK_BACKWARD_SPEED,
  GROUND_ACCEL,
  GROUND_DECEL,
  SKID_THRESHOLD,
  JUMP_VELOCITY,
  JUMP_FORWARD_SPEED,
  JUMP_BACKWARD_SPEED,
  GROUND_FRICTION,
  AIR_FRICTION,
  ROLL_FRAMES,
  ROLL_INVULN_FRAMES,
  ROLL_SPEED,
  AIR_DODGE_FRAMES,
  AIR_DODGE_INVULN_FRAMES,
  AIR_DODGE_SPEED,
  PUSHBOX_WIDTH,
  STAND_HEIGHT,
  CROUCH_HEIGHT,
  HURTBOX_WIDTH,
  MAX_HEALTH,
  MAX_METER,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  INTRO_FRAMES,
  KO_FRAMES,
  ROUND_END_FRAMES,
  KNOCKDOWN_FRAMES,
  WAKEUP_INVULN_FRAMES,
  INPUT_BUFFER_FRAMES,
  GATLING_MAX_CHAIN,
  PINK_CLOUD_DURATION,
  PINK_CLOUD_RADIUS_X,
  PINK_CLOUD_HEIGHT,
  LOVE_SONG_STUN_FRAMES,
  CHARLOTTE_DOUBLE_DURATION,
  CHARLOTTE_BUFF_DAMAGE_MULT,
  CHARLOTTE_BUFF_SPEED_MULT,
  CHARLOTTE_BACKLINE_OFFSET,
  CHARLOTTE_SHOCKWAVE_PUSHBACK,
  CHARLOTTE_DUO_DAMAGE_MULT,
  CHARLOTTE_DUO_RANGE_BONUS,
  YU_MASKS,
  YU_MASK_NAMES,
  YU_MASK_COLORS,
  YU_MASK_DURATION_FRAMES,
  YU_MASK_WHEEL_FRAMES,
  YU_MASK_WHEEL_HOLD_FRAME,
  YU_MASK_WHEEL_LOCK_FRAMES,
  YU_MASK_WHEEL_SLOTS,
  YU_HEAVY_ARROW_RECHARGE_FRAMES,
  YU_FOX_DECOY_FRAMES,
  YU_FOX_CLONE_FRAMES,
  YU_FOX_GHOST_FRAMES,
  YU_FOX_GHOST_INTERVAL,
  YU_FOX_STUN_FRAMES,
  YU_EAGLE_MARK_DELAY_FRAMES,
  YU_SUPER_DURATION_FRAMES,
  YU_SUPER_INVULN_FRAMES,
  YU_SUPER_WAVES,
  AAREN_SHIELD_DURATION_FRAMES,
  AAREN_SHIELD_MAX_HP,
  AAREN_SHIELD_ADVANCE_SPEED,
  AAREN_COUNTER_SWALLOW_FRAMES,
  AAREN_TRAMPOLINE_VY,
  AAREN_TRAMPOLINE_INVULN_FRAMES,
  AAREN_KOGLOG_DURATION_FRAMES,
  AAREN_KOGLOG_SPEED_MULT,
  AAREN_KOGLOG_EXIT_VULN_FRAMES,
  AAREN_BIMI_EXTEND_HURTBOX_BONUS,
  AAREN_SLOW_FACTOR,
  AAREN_SLOW_DURATION_FRAMES,
  STATE,
  PHASE,
} as const;
