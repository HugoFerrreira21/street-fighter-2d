import type { STATE, PHASE } from './constants';

// ─── IDs & Enums ───────────────────────────────────────────────────────────────

export type FighterId = 'sonya' | 'charlotte' | 'yu' | 'aaren';
export type PlayerSlot = 'p1' | 'p2';
export type StageId = 'love_song_arena' | 'artemis_glade' | 'apollo_studio';
export type GameMode = 'pve' | 'local2p' | 'training' | 'online';
export type AIDifficulty = 'easy' | 'normal' | 'hard';
export type QualityPresetId = 'bas' | 'moyen' | 'haut';
export type FighterStateName = keyof typeof STATE;
export type MatchPhase = keyof typeof PHASE;
export type NormalDir = 'neutral' | 'side' | 'up' | 'down';
export type MoveCategory = 'normal' | 'air' | 'special' | 'super';
export type HitLevel = 'high' | 'mid' | 'low';

// ─── Input & Buffer ────────────────────────────────────────────────────────────

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  jump: boolean;
  noUpJump: boolean;
  down: boolean;
  light: boolean;
  heavy: boolean;
  special: boolean;
  super: boolean;
  dodge: boolean;
  shield: boolean;
  attackA: boolean;
}

export interface InputBuffer {
  light: number;
  heavy: number;
  special: number;
  super: number;
  attackA: number;
  jump: number;
  dodge: number;
}

export interface DirHistoryEntry {
  dir: NormalDir;
  frame: number;
}

// ─── Hitbox & Projectile Spawn ─────────────────────────────────────────────────

export interface HitboxRect {
  x: number;
  y: number;
  width: number;
  height: number;
  tag?: string;
}

export interface MoveHitboxDef {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface ProjectileShotSpec {
  kind?: string;
  offsetX?: number;
  offsetY?: number;
  speed?: number;
  vy?: number;
  width?: number;
  height?: number;
  hits?: number;
  lifetime?: number;
  heavy?: number;
  gravity?: number;
  unblockable?: boolean;
  illusion?: boolean;
  homing?: { x?: number; y?: number; frames?: number };
  fanVx?: number;
  fanVy?: number;
}

export interface ProjectileSpawnDef {
  kind: string;
  offsetX?: number;
  offsetY?: number;
  x?: number;
  y?: number;
  speed?: number;
  vx?: number;
  vy?: number;
  width?: number;
  height?: number;
  hits?: number;
  hitsRemaining?: number;
  lifetime?: number;
  color?: string;
  accent?: string;
  isSuper?: boolean;
  unblockable?: boolean;
  isIllusion?: boolean;
  heavy?: number;
  gravity?: number;
  gravityDelay?: number;
  vanishOnGround?: boolean;
  homing?: { x?: number; y?: number; frames?: number } | boolean;
  knockbackCorner?: boolean;
  launchVy?: number;
  slamDown?: boolean;
  groundBurst?: { width: number; height: number; life: number };
  antiair?: boolean;
  ghostShot?: boolean;
  decoyShot?: boolean;
  eagleMarkShot?: boolean;
  appliesSlow?: number;
  yu?: boolean;
  yuMask?: string | null;
  maxDist?: number;
  returnSpeed?: number;
  diveSpeed?: number;
  riseSpeedY?: number;
  riseFrames?: number;
  pauseFrames?: number;
  miragePick?: number;
  mirageFan?: { count: number; fromDeg: number; toDeg: number };
  mirageRealRange?: readonly [number, number];
  shots?: readonly ProjectileShotSpec[];
}

// ─── Move Definition ───────────────────────────────────────────────────────────

export interface MoveDef {
  id: string;
  name: string;
  category: MoveCategory;
  hitLevel: HitLevel;
  startup?: number;
  active?: number;
  recovery?: number;
  totalFrames?: number;
  damage: number;
  chipDamage: number;
  hitstun: number;
  blockstun: number;
  hitstop: number;
  pushbackHit: number;
  pushbackBlock: number;
  knockdown: boolean;
  meterGainHit: number;
  meterGainBlock: number;
  meterGainWhiff: number;
  cancelable: boolean;
  hitbox?: MoveHitboxDef | null;

  // Gatling & motion
  normalDir?: NormalDir;
  gatlingStep?: number;
  moveVelX?: number;
  selfVelX?: number;
  selfVelY?: number;
  takeoffFrame?: number;
  backTakeoff?: boolean;
  groundDash?: boolean;
  groundedOnly?: boolean;
  usableInAir?: boolean;
  launchVy?: number;
  invulnFrames?: number;
  superFlashFrames?: number;
  meterCost?: number;
  multiHit?: number;
  multiHitInterval?: number;
  unblockable?: boolean;
  knockback?: number;
  knockbackCorner?: boolean;
  slamDown?: boolean;
  antiair?: boolean;

  // Visual metadata
  spriteAnim?: string;
  spriteTimeline?: ReadonlyArray<{ fromFrame: number; spriteIndex: number }>;
  whipVisual?: Record<string, unknown>;
  vocalWaveVisual?: { range: number; height: number };
  bladeVisual?: Record<string, unknown>;
  bowVisual?: Record<string, unknown>;
  bimiVisual?: Record<string, unknown>;

  // Special mechanics
  pullTarget?: boolean;
  pullDistance?: number;
  tripKnockdownDelay?: number;
  wrapTrip?: boolean;
  charmStunFrames?: number;
  bewitchFrames?: number;
  confuseFrames?: number;
  requiresNose?: boolean;
  blackMistExplosion?: boolean;
  isDuoSyncHit?: boolean;
  loveSongSuperWave?: boolean;
  spawnsPinkCloud?: { duration: number; radiusX: number; height: number };
  spotlightGrapple?: { anchorOffsetY: number; launchSpeedX: number; launchSpeedY: number };
  requiresBothBlades?: boolean;
  counterWindow?: { start: number; end: number; riposteMoveId: string };
  spawnsDouble?: { duration: number };
  maskIndex?: number;
  maskWheel?: boolean;
  requiresHeavyArrow?: boolean;
  placesEagleMark?: { delay: number; shots: number };
  passThroughFrames?: number;
  spawnsClone?: { frames: number; shotAt: number };
  placesDecoy?: { frames: number; offsetX: number };
  spawnsGhost?: { frames: number; interval: number };
  yuSuper?: { duration: number };
  slowFrames?: number;
  bimiExtendHurtbox?: boolean;
  aarenShield?: { duration: number; hp: number; advanceSpeed: number };
  swallowFrames?: number;
  aarenTrampoline?: { vy: number };
  aarenKoglogInstall?: { duration: number };
  koglogMove?: boolean;
  spawnsProjectile?: ProjectileSpawnDef;
}

// ─── Fighter Runtime & Snapshot ────────────────────────────────────────────────

export type MoveMapEntry = string | readonly string[] | { readonly byMask: readonly string[] } | undefined;

export interface FighterRuntimeState<TExtraState = Record<string, unknown>> {
  id: PlayerSlot;
  charId: FighterId;
  name: string;
  color: string;
  accent: string;
  secondary: string;
  hairColor: string;
  skinColor: string;
  hasNose: boolean;
  walkForwardSpeed: number;
  walkBackwardSpeed: number;
  jumpVelocity: number;
  jumpForwardSpeed: number;
  jumpBackwardSpeed: number;
  moveMap: Record<string, MoveMapEntry>;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  maxHealth: number;
  health: number;
  displayHealth: number;
  meter: number;
  roundsWon: number;
  state: FighterStateName;
  stateFrame: number;
  stunFrames: number;
  invulnFrames: number;
  airDodgeUsed: boolean;
  airSpecialUpUsed: boolean;
  rollDir: 1 | -1 | 0;
  currentMove: MoveDef | null;
  gatlingChain: number;
  moveHasHit: boolean;
  moveConnected: boolean;
  moveHitsDone: number;
  nextHitFrame: number;
  projectileSpawned: boolean;
  pinkCloudSpawned: boolean;
  comboCount: number;
  comboTimer: number;
  lastMoveName: string;
  frameAdvantage: number;
  prevInput: InputState;
  dirHistory: DirHistoryEntry[];
  inputBuffer: InputBuffer;
  counterParriedThisMove: boolean;
  // Generic cross-fighter status effects (rollback-safe on any victim)
  bewitchedFrames: number;
  confusedFrames: number;
  wrappedFrames: number;
  charmStunActive: boolean;
  charmComboBonus: boolean;
  tripKnockdownTimer: number;
  slowFrames: number;
  swallowFrames: number;
  swallowOwnerId: PlayerSlot | null;
  extra: TExtraState;
}

export interface FighterSnapshot<TExtraState = Record<string, unknown>>
  extends Omit<FighterRuntimeState<TExtraState>, 'currentMove' | 'moveMap'> {
  currentMoveId: string | null;
}

// ─── Projectile ────────────────────────────────────────────────────────────────

export interface ProjectileState {
  id: string;
  ownerId: PlayerSlot;
  kind: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  move: MoveDef | null;
  hitsRemaining: number;
  hitCooldown: number;
  lifetime: number;
  isSuper: boolean;
  color: string;
  accent: string;
  phase: string;
  phaseTimer: number;
  originX: number;
  originY: number;
  maxDist: number;
  returnSpeed: number;
  diveSpeed: number;
  spinAngle: number;
  returnedHitDone: boolean;
  duoBoosted: boolean;
  yuMask: string | null;
  unblockable: boolean;
  isIllusion: boolean;
  heavy: number;
  gravity: number;
  gravityDelay: number;
  vanishOnGround: boolean;
  homing: { x: number; y: number; frames: number } | null;
  knockbackCorner: boolean;
  launchVy: number | null;
  slamDown: boolean;
  groundBurst: { width: number; height: number; life: number } | null;
  groundBurstDone: boolean;
  antiair: boolean;
  ghostShot?: boolean;
  decoyShot?: boolean;
  eagleMarkShot?: boolean;
  appliesSlow: number;
  dead?: boolean;
}

export interface ProjectileSnapshot extends Omit<ProjectileState, 'move'> {
  moveId: string | null;
}

// ─── Pink Cloud ────────────────────────────────────────────────────────────────

export interface PinkCloudRipple {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface PinkCloudZone {
  ownerId: PlayerSlot;
  x: number;
  y: number;
  radiusX: number;
  height: number;
  framesLeft: number;
  maxFrames: number;
  ripples: PinkCloudRipple[];
}

// ─── Engine Snapshot ───────────────────────────────────────────────────────────

export interface EngineSnapshot {
  p1CharId: FighterId;
  p2CharId: FighterId;
  frame: number;
  roundNumber: number;
  phase: MatchPhase;
  phaseFrame: number;
  roundTimerFrames: number;
  hitstopFrames: number;
  superFlashFrames: number;
  superFlashOwner: PlayerSlot | null;
  shakeFrames: number;
  shakeIntensity: number;
  winnerId: PlayerSlot | 'draw' | null;
  roundWinnerId: PlayerSlot | 'draw' | null;
  endReason: string;
  p1: FighterSnapshot;
  p2: FighterSnapshot;
  projectiles: ProjectileSnapshot[];
  pinkClouds: PinkCloudZone[];
}

// ─── Engine Events ─────────────────────────────────────────────────────────────

export type EngineEventType =
  | 'round_intro'
  | 'fight_start'
  | 'ko'
  | 'time_over'
  | 'hit'
  | 'block'
  | 'guard_break'
  | 'clash'
  | 'whiff'
  | 'jump'
  | 'skid'
  | 'dodge'
  | 'land_heavy'
  | 'fireball'
  | 'super_fireball'
  | 'super_flash'
  | 'counter_parry'
  | 'projectile_parry'
  | 'lasso_pull'
  | 'love_song_stun'
  | 'bewitch'
  | 'immune'
  | 'black_mist'
  | 'spotlight_grapple'
  | 'pink_cloud_spawn'
  | 'pink_mist'
  | 'blade_throw'
  | 'duo_spawn'
  | 'duo_sync_hit'
  | 'charles_shockwave'
  | 'charlotte_buff_broken'
  | 'duo_end'
  | 'arrow_shot'
  | 'yu_wheel_open'
  | 'yu_mask_change'
  | 'yu_mask_denied'
  | 'yu_mask_break'
  | 'yu_mask_needed'
  | 'yu_heavy_fired'
  | 'yu_clone_spawn'
  | 'yu_clone_end'
  | 'yu_decoy_spawn'
  | 'yu_decoy_burst'
  | 'yu_decoy_end'
  | 'yu_eagle_mark_spawn'
  | 'yu_eagle_mark_strike'
  | 'yu_ghost_spawn'
  | 'yu_ghost_stun'
  | 'yu_ghost_end'
  | 'yu_super_masks'
  | 'yu_super_wave'
  | 'yu_super_end'
  | 'yu_ground_burst'
  | 'yu_arrow_ground'
  | 'aaren_shield_start'
  | 'aaren_shield_block'
  | 'aaren_shield_break'
  | 'aaren_shield_shatter'
  | 'aaren_spit'
  | 'aaren_spit_shot'
  | 'aaren_slow'
  | 'aaren_swallow'
  | 'aaren_trampoline'
  | 'aaren_koglog_start'
  | 'aaren_koglog_end';

export interface EngineEvent {
  type: EngineEventType;
  frame: number;
  slot?: PlayerSlot;
  [key: string]: unknown;
}

// ─── Camera ────────────────────────────────────────────────────────────────────

export interface CameraState {
  camX: number;
  camY: number;
  camZoom: number;
  shakeX: number;
  shakeY: number;
}

export interface SuperCameraContext {
  active: boolean;
  frames: number;
  attackerX: number;
  attackerY: number;
  facing: 1 | -1;
}
