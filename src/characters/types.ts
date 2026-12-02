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
  recipe: string;
  params: Record<string, number | boolean | string>;
  impactStart: number;
  impactEnd: number;
  crouchDrop: number;
  hideHandMicOnActive?: boolean;
  pitchUp?: number;
  pitchForward?: number;
  singing?: boolean;
  counterPose?: boolean;
  duoPose?: boolean;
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
  damageMultiplier: number;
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
  onStepFighter?(
    fighter: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    input: InputState,
    ctx: { frame: number; emit: (evt: Omit<EngineEvent, 'frame'>) => void }
  ): void;
  onSelectMove?(
    fighter: FighterRuntimeState<TExtraState>,
    slot: string,
    dir: NormalDir
  ): string | null;
  onApplyHit?(
    attacker: FighterRuntimeState<TExtraState>,
    defender: FighterRuntimeState,
    move: MoveDef,
    wasBlocked: boolean,
    ctx: { frame: number; emit: (evt: Omit<EngineEvent, 'frame'>) => void }
  ): void;
  onCounterTriggered?(
    defender: FighterRuntimeState<TExtraState>,
    attacker: FighterRuntimeState,
    move: MoveDef,
    ctx: { frame: number; emit: (evt: Omit<EngineEvent, 'frame'>) => void }
  ): boolean;
  onSuperActivated?(
    fighter: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    move: MoveDef,
    ctx: { frame: number; emit: (evt: Omit<EngineEvent, 'frame'>) => void }
  ): void;
  onProjectileTick?(
    proj: ProjectileState,
    owner: FighterRuntimeState<TExtraState>,
    opponent: FighterRuntimeState,
    ctx: { frame: number; emit: (evt: Omit<EngineEvent, 'frame'>) => void }
  ): void;
  getEffectiveStats?(fighter: FighterRuntimeState<TExtraState>): CharacterEffectiveStats;
  getExtraHurtboxes?(fighter: FighterRuntimeState<TExtraState>): HitboxRect[];

  createClips(vrm: unknown): Record<string, THREE.AnimationClip>;
  createFXManager(scene: THREE.Scene, assets?: Record<string, unknown>): CharacterFXManager;
}
