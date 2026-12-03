import type { FighterId, MoveDef } from '../core/types';
import type { CharacterMeta, CharacterPlugin, MoveClipSpec } from './types';
import { sonyaPlugin, SONYA_MOVES } from './sonya';
import { charlottePlugin, CHARLOTTE_MOVES } from './charlotte';
import { yuPlugin, YU_MOVES, YU_FOX_GHOST_SHOT_MOVE, YU_FOX_DECOY_SHOT_MOVE } from './yu';
import { aarenPlugin, AAREN_MOVES } from './aaren';

export const CHARACTER_IDS: readonly FighterId[] = ['sonya', 'charlotte', 'yu', 'aaren'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CHARACTER_PLUGINS: Record<FighterId, CharacterPlugin<any>> = {
  sonya: sonyaPlugin,
  charlotte: charlottePlugin,
  yu: yuPlugin,
  aaren: aarenPlugin,
};

export const CHARACTER_REGISTRY = CHARACTER_PLUGINS;

export const CHARACTER_LIST: readonly CharacterMeta[] = CHARACTER_IDS.map(
  (id) => CHARACTER_PLUGINS[id].meta
);

export const ALL_MOVES: Record<string, MoveDef> = {
  ...SONYA_MOVES,
  ...CHARLOTTE_MOVES,
  ...YU_MOVES,
  ...AAREN_MOVES,
};

export const INTERNAL_SPECIAL_MOVES: Record<string, MoveDef> = {
  [YU_FOX_GHOST_SHOT_MOVE.id]: YU_FOX_GHOST_SHOT_MOVE,
  [YU_FOX_DECOY_SHOT_MOVE.id]: YU_FOX_DECOY_SHOT_MOVE,
};

export const ALL_MOVE_CLIP_MAP: Record<string, MoveClipSpec> = {
  ...sonyaPlugin.moveClipMap,
  ...charlottePlugin.moveClipMap,
  ...yuPlugin.moveClipMap,
  ...aarenPlugin.moveClipMap,
};

export function isValidFighterId(id: string): id is FighterId {
  return id === 'sonya' || id === 'charlotte' || id === 'yu' || id === 'aaren';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getCharacterPlugin(id: string): CharacterPlugin<any> {
  if (isValidFighterId(id)) {
    return CHARACTER_PLUGINS[id];
  }
  return CHARACTER_PLUGINS.sonya;
}

export function getCharacterMeta(id: string): CharacterMeta {
  return getCharacterPlugin(id).meta;
}

export function getMoveById(id: string | null | undefined): MoveDef | null {
  if (!id) return null;
  return ALL_MOVES[id] || INTERNAL_SPECIAL_MOVES[id] || null;
}

export function getCharacterMoves(id: string): Record<string, MoveDef> {
  return getCharacterPlugin(id).moves;
}
