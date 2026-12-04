import type { StageId } from '../core/types';

export interface StageLighting3D {
  keyColor: number;
  keyIntensity: number;
  ambientColor: number;
  ambientIntensity: number;
  rimColor: number;
  rimIntensity: number;
}

export interface StageFog {
  color: string;
  density: number;
}

export interface StageMetadata {
  id: StageId;
  name: string;
  character: string;
  subtitle: string;
  modelUrl: string;
  thumbnailUrl: string;
  accent: string;
  previewColors: [string, string, string];
  lighting3d: StageLighting3D;
  floorExtColor: string;
  fog3d: StageFog;
}

export const STAGES: readonly StageMetadata[] = [
  {
    id: 'love_song_arena',
    name: 'Love Song Arena',
    character: 'Sonya · Aphrodite',
    subtitle: 'Scène Pop-Rock Y2K · Concert Nocturne',
    modelUrl: './assets/stages/love_song_arena.glb',
    thumbnailUrl: './assets/stages/love_song_arena.webp',
    accent: '#f472b6',
    previewColors: ['#251344', '#f472b6', '#38bdf8'],
    lighting3d: {
      keyColor: 0xfffaf5,
      keyIntensity: 0.92,
      ambientColor: 0xe8e0ff,
      ambientIntensity: 0.16,
      rimColor: 0xf472b6,
      rimIntensity: 0.22,
    },
    floorExtColor: '#090616',
    fog3d: { color: '#2a1845', density: 0.022 },
  },
  {
    id: 'artemis_glade',
    name: "Clairière d'Artémis",
    character: 'Yù · Artémis',
    subtitle: 'Forêt Sacrée & Rivière des Quatre Masques',
    modelUrl: './assets/stages/artemis_glade.glb',
    thumbnailUrl: './assets/stages/artemis_glade.webp',
    accent: '#34d399',
    previewColors: ['#071e26', '#10b981', '#fb923c'],
    lighting3d: {
      keyColor: 0xdcfce7,
      keyIntensity: 0.88,
      ambientColor: 0x164e63,
      ambientIntensity: 0.20,
      rimColor: 0x34d399,
      rimIntensity: 0.28,
    },
    floorExtColor: '#041216',
    fog3d: { color: '#0a3d2e', density: 0.028 },
  },
  {
    id: 'apollo_studio',
    name: "Studio Solaire d'Apollon",
    character: 'Charlotte · Apollon',
    subtitle: 'Terrasse K-Pop Dorée & Miroirs Synchronisés',
    modelUrl: './assets/stages/apollo_studio.glb',
    thumbnailUrl: './assets/stages/apollo_studio.webp',
    accent: '#f59e0b',
    previewColors: ['#7c2d12', '#f59e0b', '#fef08a'],
    lighting3d: {
      keyColor: 0xfff3d6,
      keyIntensity: 1.02,
      ambientColor: 0xfde68a,
      ambientIntensity: 0.22,
      rimColor: 0xfb923c,
      rimIntensity: 0.26,
    },
    floorExtColor: '#160d0a',
    fog3d: { color: '#7c2d12', density: 0.025 },
  },
] as const;

export const STAGE_MAP: Record<StageId, StageMetadata> = {
  love_song_arena: STAGES[0],
  artemis_glade: STAGES[1],
  apollo_studio: STAGES[2],
};

export const STAGE_ID_LEGACY_ALIAS: Record<string, StageId> = {
  sonya_concert: 'love_song_arena',
  yu_forest: 'artemis_glade',
  charlotte_studio: 'apollo_studio',
  alivia_sanctuary: 'love_song_arena',
  damasus_underworld: 'love_song_arena',
};

export const LEGACY_STAGE_ALIAS = STAGE_ID_LEGACY_ALIAS;

export function resolveStageId(rawId?: string | null): StageId {
  if (!rawId) return 'love_song_arena';
  if (rawId in STAGE_MAP) return rawId as StageId;
  if (rawId in STAGE_ID_LEGACY_ALIAS) return STAGE_ID_LEGACY_ALIAS[rawId];
  return 'love_song_arena';
}
