import type * as THREE from 'three';
import type {
  EngineEvent,
  FighterId,
  FighterRuntimeState,
  HitboxRect,
  InputState,
  MoveDef,
  NormalDir,
  PlayerSlot,
  ProjectileState,
} from '../core/types';

export interface CharacterMoveMap {
  normal_neutral?: readonly string[];
  normal_side?: readonly string[];
  normal_up?: readonly string[];
  normal_down?: readonly string[];
  stand_light: string;
  stand_heavy: string;
  crouch_light: string;
  crouch_heavy: string;
  jump_light: string;
  jump_heavy: string;
  special_neutral: string | { readonly byMask: readonly string[] };
  special_side?: string | { readonly byMask: readonly string[] };
  special_down: string | { readonly byMask: readonly string[] };
  special_up: string | { readonly byMask: readonly string[] };
  super: string;
  koglog_neutral?: string;
  koglog_side?: string;
  koglog_up?: string;
  koglog_down?: string;
  [slot: string]: string | readonly string[] | { readonly byMask: readonly string[] } | undefined;
}

export interface CharacterMeta {
  id: FighterId;
  name: string;
  title: string;
  subtitle: string;
  archetype: string;
  maxHp: number;
  walkSpeed: number;
  backWalkSpeed: number;
  jumpVel: number;
  jumpForwardSpeed: number;
  jumpBackwardSpeed: number;
  gravity: number;
  hasNose: boolean;
  color: string;
  accent: string;
  secondary: string;
  hairColor: string;
  skinColor: string;
  modelUrl: string;
  fallbackModelUrl?: string;
  companionModelUrl?: string;
  portraitUrl: string;
  fxUrls?: readonly string[];
  moveMap: CharacterMoveMap;
  movesetSummary: readonly string[];
}

export interface MoveClipSpec {
  clip: string;
  recipe?: string | null;
  params?: Record<string, number | boolean | string>;
  impactStart: number;
  impactEnd: number;
  crouchDrop?: number;
  hideHandMicOnActive?: boolean;
  pitchUp?: number;
  pitchForward?: number;
  singing?: boolean;
  counterPose?: boolean;
  duoPose?: boolean;
  trapSet?: boolean;
  yawSpin?: number;
  yawTwist?: number;
  bowDraw?: boolean;
  heavyShot?: boolean;
  maskPose?: boolean;
  maskSwap?: boolean;
  meleeBow?: boolean;
  pointBlank?: boolean;
}

export interface ProceduralClipDef {
  name: string;
  clip: THREE.AnimationClip;
}

export interface CharacterFXUpdateContext {
  engine: unknown;
  actors: Record<PlayerSlot, unknown>;
  doubleActors?: Record<PlayerSlot, unknown>;
}

export interface CharacterFXManager {
  update(dt: number, state: CharacterFXUpdateContext): void;
  onEngineEvent?(evt: EngineEvent, matchChars?: Record<PlayerSlot, FighterId>): void;
  reset?(): void;
  dispose(): void;
}

export interface CharacterEffectiveStats {
  walkForwardSpeed: number;
  walkBackwardSpeed: number;
  jumpForwardSpeed?: number;
  jumpBackwardSpeed?: number;
  damageMultiplier: number;
}

export interface EngineHookContext {
  frame: number;
  emit: (evt: Omit<EngineEvent, 'frame'>) => void;
  projectiles: ProjectileState[];
  spawnProjectile: (proj: ProjectileState) => void;
  spawnPinkCloud: (zone: {
    ownerId: PlayerSlot;
    x: number;
    y: number;
    radiusX: number;
    height: number;
    duration: number;
  }) => void;
  addHitstop: (frames: number) => void;
  consumeInputBuffer: <T = unknown>(
    f: FighterRuntimeState<T>,
    keys: readonly ('light' | 'heavy' | 'special' | 'super' | 'attackA' | 'jump' | 'dodge')[]
  ) => void;
  startMove: <T = unknown>(f: FighterRuntimeState<T>, move: MoveDef, gatlingStep?: number) => void;
  applyHit: <T1 = unknown, T2 = unknown>(
    attacker: FighterRuntimeState<T1>,
    defender: FighterRuntimeState<T2>,
    move: MoveDef,
    defenderInput: InputState,
    impactX: number,
    impactY: number,
    isProjectile: boolean
  ) => void;
  canBlock: <T = unknown>(
    defender: FighterRuntimeState<T>,
    defenderInput: InputState,
    hitLevel: MoveDef['hitLevel']
  ) => boolean;
  getHurtbox: <T = unknown>(f: FighterRuntimeState<T>) => HitboxRect;
  getActiveHitbox: <T = unknown>(f: FighterRuntimeState<T>) => HitboxRect | null;
  hasActiveProjectile: (ownerId: PlayerSlot) => boolean;
  hasActiveProjectileKind: (ownerId: PlayerSlot, kind: string) => boolean;
  getMoveById: (id: string) => MoveDef | null;
}

export interface IncomingHitResult {
  intercepted?: boolean;
  zeroDamage?: boolean;
  chipZero?: boolean;
}

export interface OutgoingHitModifier {
  damageMultiplier?: number;
  pushbackHit?: number;
  pushbackBlock?: number;
  forceKnockdown?: boolean;
  launchVy?: number;
  isCharlesShockwave?: boolean;
}

export interface CharacterPlugin<TExtraState = Record<string, unknown>> {
  readonly id: FighterId;
  readonly meta: CharacterMeta;
  readonly moves: Record<string, MoveDef>;
  readonly moveClipMap: Record<string, MoveClipSpec>;

  createExtraState(): TExtraState;
  snapshotExtraState(state: TExtraState): TExtraState;
  restoreExtraState(target: TExtraState, snap: TExtraState): void;

  onRoundReset?(fighter: FighterRuntimeState<TExtraState>): void;
  filterInput?(fighter: FighterRuntimeState<TExtraState>, input: InputState): InputState;
  onStepFighter?(
    fighter: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    input: InputState,
    ctx: EngineHookContext
  ): void;
  onStepState?(
    fighter: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    input: InputState,
    ctx: EngineHookContext
  ): boolean;
  onCanBlock?(defender: FighterRuntimeState<TExtraState>): boolean;
  onSpecialMissingMove?(
    fighter: FighterRuntimeState<TExtraState>,
    ctx: EngineHookContext
  ): void;
  onSelectMove?(
    fighter: FighterRuntimeState<TExtraState>,
    slot: string,
    dir: NormalDir
  ): string | null;
  onCanUseMove?(
    fighter: FighterRuntimeState<TExtraState>,
    move: MoveDef,
    ctx: EngineHookContext
  ): boolean;
  onMoveStart?(
    fighter: FighterRuntimeState<TExtraState>,
    move: MoveDef,
    input: InputState,
    ctx: EngineHookContext
  ): boolean | void;
  onMoveFrame?(
    fighter: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    move: MoveDef,
    input: InputState,
    ctx: EngineHookContext
  ): boolean | void;
  onIncomingHit?(
    defender: FighterRuntimeState<TExtraState>,
    attacker: FighterRuntimeState,
    move: MoveDef,
    impactX: number,
    impactY: number,
    ctx: EngineHookContext
  ): IncomingHitResult | void;
  getOutgoingHitModifier?(
    attacker: FighterRuntimeState<TExtraState>,
    defender: FighterRuntimeState,
    move: MoveDef,
    isProjectile: boolean
  ): OutgoingHitModifier | void;
  onApplyHit?(
    attacker: FighterRuntimeState<TExtraState>,
    defender: FighterRuntimeState,
    move: MoveDef,
    wasBlocked: boolean,
    impactX: number,
    impactY: number,
    isProjectile: boolean,
    ctx: EngineHookContext
  ): void;
  onDamaged?(
    defender: FighterRuntimeState<TExtraState>,
    attacker: FighterRuntimeState,
    move: MoveDef,
    wasBlocked: boolean
  ): void;
  onCounterTriggered?(
    defender: FighterRuntimeState<TExtraState>,
    attacker: FighterRuntimeState,
    move: MoveDef,
    ctx: EngineHookContext
  ): boolean;
  onSuperActivated?(
    fighter: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    move: MoveDef,
    ctx: EngineHookContext
  ): void;
  onSpawnProjectile?(
    fighter: FighterRuntimeState<TExtraState>,
    move: MoveDef,
    ctx: EngineHookContext
  ): boolean | void;
  onModifySpawnedProjectile?(
    proj: ProjectileState,
    fighter: FighterRuntimeState<TExtraState>,
    move: MoveDef
  ): void;
  onProjectileTick?(
    proj: ProjectileState,
    owner: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    ctx: EngineHookContext
  ): void;
  getEffectiveStats?(fighter: FighterRuntimeState<TExtraState>): CharacterEffectiveStats;
  getHurtboxExtension?(fighter: FighterRuntimeState<TExtraState>): number;
  getExtraHurtboxes?(fighter: FighterRuntimeState<TExtraState>): HitboxRect[];
  onExtraHurtboxHit?(
    defender: FighterRuntimeState<TExtraState>,
    attacker: FighterRuntimeState,
    move: MoveDef,
    impactX: number,
    impactY: number,
    box: HitboxRect,
    ctx: EngineHookContext
  ): boolean;
  shouldIgnorePushbox?(fighter: FighterRuntimeState<TExtraState>): boolean;
  getTargetFaceX?(fighter: FighterRuntimeState<TExtraState>, selfX: number): number | null;
  getHitboxWidthBonus?(fighter: FighterRuntimeState<TExtraState>, move: MoveDef): number;

  createClips(vrm: unknown): Record<string, THREE.AnimationClip>;
  createFXManager(scene: THREE.Scene, assets?: Record<string, unknown>): CharacterFXManager;
}
