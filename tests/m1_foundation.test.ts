import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CONSTANTS,
  DEMO_CONFIG,
  PHASE,
  PIXELS_PER_METER,
  STATE,
} from '../src/core/constants';
import type { FighterId, StageId } from '../src/core/types';
import type { CharacterPlugin } from '../src/characters/types';
import {
  LEGACY_STAGE_ALIAS,
  STAGE_ID_LEGACY_ALIAS,
  STAGE_MAP,
  STAGES,
  resolveStageId,
} from '../src/stages/stages.data';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('M1 Foundation Contracts & Layout', () => {
  it('exposes calibrated DEMO_CONFIG and PIXELS_PER_METER constants', () => {
    expect(PIXELS_PER_METER).toBe(114);
    expect(DEMO_CONFIG.onlineEnabled).toBe(false);
    expect(DEMO_CONFIG.roster).toEqual(['sonya', 'charlotte', 'yu', 'aaren']);
    expect((DEMO_CONFIG.roster as readonly string[]).includes('ryu')).toBe(false);
    expect(DEMO_CONFIG.stages).toEqual(['love_song_arena', 'artemis_glade', 'apollo_studio']);
    expect(CONSTANTS.STAGE_WIDTH).toBe(960);
    expect(CONSTANTS.STAGE_HEIGHT).toBe(540);
    expect(CONSTANTS.GROUND_Y).toBe(460);
    expect(STATE.MASK_WHEEL).toBe('MASK_WHEEL');
    expect(STATE.SWALLOWED).toBe('SWALLOWED');
    expect(PHASE.FIGHT).toBe('FIGHT');
  });

  it('defines 3 valid stages and maps legacy stage IDs cleanly', () => {
    expect(STAGES).toHaveLength(3);
    for (const stage of STAGES) {
      expect(stage.modelUrl.startsWith('./assets/stages/')).toBe(true);
      expect(stage.thumbnailUrl.startsWith('./assets/stages/')).toBe(true);
      expect(STAGE_MAP[stage.id]).toBe(stage);
    }
    expect(STAGE_ID_LEGACY_ALIAS).toBe(LEGACY_STAGE_ALIAS);
    expect(resolveStageId('sonya_concert')).toBe('love_song_arena');
    expect(resolveStageId('yu_forest')).toBe('artemis_glade');
    expect(resolveStageId('charlotte_studio')).toBe('apollo_studio');
    expect(resolveStageId('alivia_sanctuary')).toBe('love_song_arena');
    expect(resolveStageId('damasus_underworld')).toBe('love_song_arena');
    expect(resolveStageId('unknown_stage')).toBe('love_song_arena');
    expect(resolveStageId(null)).toBe('love_song_arena');
  });

  it('type-checks CharacterPlugin contract compatibility', () => {
    const sampleId: FighterId = 'sonya';
    const sampleStage: StageId = 'love_song_arena';
    const checkPluginType = (plugin: CharacterPlugin<{ charge: number }>): FighterId => plugin.id;
    expect(sampleId).toBe('sonya');
    expect(sampleStage).toBe('love_song_arena');
    expect(typeof checkPluginType).toBe('function');
  });

  it('keeps index.html, style.css, and asset layout compliant for static Vite build', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

    expect(html).toContain('class="stage-frame"');
    expect(html).toContain('id="webgl-canvas"');
    expect(html).toContain('id="hud-canvas"');
    expect(html).toContain('id="webgl-error-overlay"');
    expect(html).toContain('id="setting-quality"');
    expect(html).toContain('id="home-online-btn"');
    expect(html).toContain('id="hud-online-btn"');
    expect(html).toContain('3 Arènes 3D');
    expect(html).toContain('SONYA vs CHARLOTTE');
    expect(html).toContain('<script type="module" src="/src/main.ts"></script>');

    expect(html.toLowerCase()).not.toContain('ryu');
    expect(html).not.toContain('fighters2d');
    expect(html).not.toContain('importmap');
    expect(html).not.toContain('sonya_sheet');
    expect(html).not.toContain('yu_sheet');

    expect(css).toContain('--stage-bg-url: none;');
    expect(css).not.toContain("url('assets/");
    expect(css).toContain('.stage-frame');
    expect(css).toContain('#webgl-canvas');
    expect(css).toContain('#hud-canvas');
    expect(css).toContain('.webgl-error-overlay');

    expect(fs.existsSync(path.join(ROOT, 'src/fighters2d.js'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'debug.html'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'assets'))).toBe(false);

    for (const id of DEMO_CONFIG.roster) {
      expect(fs.existsSync(path.join(ROOT, `public/assets/sprites/${id}_idle.webp`))).toBe(true);
    }
    for (const stage of STAGES) {
      expect(fs.existsSync(path.join(ROOT, 'public', stage.thumbnailUrl.replace(/^\.\//, '')))).toBe(true);
    }
  });

  it('resolves --stage-bg-url against document.baseURI and releases WebGL2 probe context in src/main.ts', () => {
    const mainTs = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');

    expect(mainTs).toContain('new URL(stage.thumbnailUrl, document.baseURI)');
    expect(mainTs).toContain("'--stage-bg-url'");
    expect(mainTs).not.toContain('`url(\'${stage.thumbnailUrl}\')`');
    expect(mainTs).toContain("getExtension('WEBGL_lose_context')?.loseContext()");

    for (const stage of STAGES) {
      const rootUrl = new URL(stage.thumbnailUrl, 'http://127.0.0.1:4173/').href;
      const subpathUrl = new URL(stage.thumbnailUrl, 'https://example.com/my-demo/').href;
      expect(rootUrl).toBe(`http://127.0.0.1:4173/assets/stages/${stage.id}.webp`);
      expect(subpathUrl).toBe(`https://example.com/my-demo/assets/stages/${stage.id}.webp`);
      expect(rootUrl).not.toContain('/assets/assets/');
      expect(subpathUrl).not.toContain('/assets/assets/');
    }
  });
});
