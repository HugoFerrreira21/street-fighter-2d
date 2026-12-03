import type { QualityPresetId } from '../core/types';

export interface QualityPreset {
  id: QualityPresetId;
  label: string;
  dprCap: number;
  shadowMapSize: number;
  shadowMapType: 'off' | 'basic' | 'pcf' | 'pcfsoft';
  bloomEnabled: boolean;
  bloomHalfRes: boolean;
  particleRatio: number;
  dynamicLights: number;
  antialias: boolean;
}

export const QUALITY_PRESETS: Record<QualityPresetId, QualityPreset> = {
  bas: {
    id: 'bas',
    label: 'Bas',
    dprCap: 1.0,
    shadowMapSize: 512,
    shadowMapType: 'basic',
    bloomEnabled: false,
    bloomHalfRes: true,
    particleRatio: 0.4,
    dynamicLights: 0,
    antialias: false,
  },
  moyen: {
    id: 'moyen',
    label: 'Moyen',
    dprCap: 1.5,
    shadowMapSize: 1024,
    shadowMapType: 'pcfsoft',
    bloomEnabled: true,
    bloomHalfRes: true,
    particleRatio: 0.75,
    dynamicLights: 2,
    antialias: true,
  },
  haut: {
    id: 'haut',
    label: 'Haut',
    dprCap: 2.0,
    shadowMapSize: 2048,
    shadowMapType: 'pcfsoft',
    bloomEnabled: true,
    bloomHalfRes: false,
    particleRatio: 1.0,
    dynamicLights: 4,
    antialias: true,
  },
};

const STORAGE_KEY = 'sf_proto_2d_quality_v1';

export function loadQualityPreset(): QualityPreset {
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (raw === 'bas' || raw === 'moyen' || raw === 'haut') {
      return QUALITY_PRESETS[raw];
    }
  } catch {
    // ignore
  }
  return QUALITY_PRESETS.moyen;
}

export function saveQualityPreset(preset: QualityPresetId): void {
  try {
    window.localStorage?.setItem(STORAGE_KEY, preset);
  } catch {
    // ignore
  }
}

export function resolveQualityPreset(value: unknown): QualityPreset {
  if (value === 'bas' || value === 'moyen' || value === 'haut') {
    return QUALITY_PRESETS[value];
  }
  return QUALITY_PRESETS.moyen;
}
