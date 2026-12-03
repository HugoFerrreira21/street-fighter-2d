import { DEMO_CONFIG } from './core/constants';
import type { AIDifficulty, FighterId, GameMode, PlayerSlot, QualityPresetId, StageId } from './core/types';
import { STAGES, STAGE_MAP, resolveStageId } from './stages/stages.data';
import { GameOrchestrator } from './game';

const SETTINGS_STORAGE_KEY = 'sf_proto_2d_settings_v1';

interface FighterCardInfo {
  id: FighterId;
  name: string;
  archetype: string;
  maxHealth: number;
  color: string;
  summary: readonly string[];
}

const ROSTER_INFO: Record<FighterId, FighterCardInfo> = {
  sonya: {
    id: 'sonya',
    name: 'SONYA',
    archetype: 'Whip Zoner',
    maxHealth: 900,
    color: '#f472b6',
    summary: [
      '900 PV · Rapide · Chaîne Gatling 3 coups sur 4 Normaux',
      'Spéciaux : Heart Lasso · Vocal Wave · Nuage Rose · Spotlight Grapple',
      'Super : Love Song Finale (Stun 5s + 1er combo +25%)',
    ],
  },
  charlotte: {
    id: 'charlotte',
    name: 'CHARLOTTE',
    archetype: 'Twin-Blade Dancer',
    maxHealth: 940,
    color: '#60a5fa',
    summary: [
      '940 PV · Agile · Chaîne Gatling 3 coups sur 4 Normaux',
      'Spéciaux : Double Estoc Brise-Garde · Boomerang · Contre · Lame Céleste',
      'Super : Invocation Charles (10s duo synchronisé)',
    ],
  },
  yu: {
    id: 'yu',
    name: 'YÙ',
    archetype: 'Archer Zoner',
    maxHealth: 880,
    color: '#34d399',
    summary: [
      '880 PV · Archère · 4 Masques (Ours, Loup, Aigle, Renard)',
      'Normal Bas : Roue crantée des 4 Masques (5s)',
      'Super : Pluie des 4 Masques (4 vagues)',
    ],
  },
  aaren: {
    id: 'aaren',
    name: 'AAREN',
    archetype: 'Symbiote Rushdown',
    maxHealth: 880,
    color: '#a855f7',
    summary: [
      '880 PV · Symbiote · Allonge Bimi (hurtbox liée)',
      'Spéciaux : Crachat visqueux · Bouclier 2 PV · Gueule gloutonne · Trampoline',
      'Super : Fusion de Koglog (4,5s)',
    ],
  },
};

interface StoredSettings {
  muted?: boolean;
  musicMuted?: boolean;
  sfxVolume?: number;
  musicLevel?: number;
  difficulty?: AIDifficulty;
  showDebug?: boolean;
  selectedStageId?: string;
  selectedP1?: string;
  selectedP2?: string;
  quality?: QualityPresetId;
  keybinds?: Record<string, unknown>;
  [key: string]: unknown;
}

function isValidFighterId(id: unknown): id is FighterId {
  return typeof id === 'string' && (DEMO_CONFIG.roster as readonly string[]).includes(id);
}

function isValidQualityPreset(val: unknown): val is QualityPresetId {
  return val === 'bas' || val === 'moyen' || val === 'haut';
}

function loadStoredSettings(): StoredSettings {
  try {
    const raw = window.localStorage?.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredSettings) : {};
  } catch {
    return {};
  }
}

function saveStoredSettings(data: StoredSettings): void {
  try {
    window.localStorage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function isWebGL2Available(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function installDialogLightDismissFallback(): void {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
    return;
  }
  const outside = (e: PointerEvent, dialog: HTMLDialogElement): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) {
        dialog.close();
      }
    });
  }
}

function bootstrap(): void {
  const webglErrorOverlay = document.getElementById('webgl-error-overlay');
  const webglCanvas = document.getElementById('webgl-canvas') as HTMLCanvasElement | null;
  const hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement | null;

  if (!isWebGL2Available() || !webglCanvas || !hudCanvas) {
    if (webglErrorOverlay) {
      webglErrorOverlay.hidden = false;
      webglErrorOverlay.classList.add('visible');
    }
    return;
  }

  // Online UI gating
  const homeOnlineBtn = document.getElementById('home-online-btn');
  const hudOnlineBtn = document.getElementById('hud-online-btn');
  if (homeOnlineBtn) homeOnlineBtn.hidden = !DEMO_CONFIG.onlineEnabled;
  if (hudOnlineBtn) hudOnlineBtn.hidden = !DEMO_CONFIG.onlineEnabled;

  // Settings & persisted state
  const stored = loadStoredSettings();
  let selectedP1: FighterId = isValidFighterId(stored.selectedP1) ? stored.selectedP1 : 'sonya';
  let selectedP2: FighterId = isValidFighterId(stored.selectedP2) ? stored.selectedP2 : 'charlotte';
  let selectedStageId: StageId = resolveStageId(stored.selectedStageId);
  let difficulty: AIDifficulty =
    stored.difficulty === 'easy' || stored.difficulty === 'normal' || stored.difficulty === 'hard'
      ? stored.difficulty
      : 'normal';
  let quality: QualityPresetId = isValidQualityPreset(stored.quality) ? stored.quality : 'moyen';
  let mode: GameMode = 'pve';

  function persistSettings(): void {
    const latest = loadStoredSettings();
    saveStoredSettings({
      ...latest,
      difficulty,
      quality,
      selectedP1,
      selectedP2,
      selectedStageId,
    });
  }

  // Persist migrated defaults if legacy values ('ryu', old stage IDs) were present
  persistSettings();

  // DOM references
  const screenHome = document.getElementById('screen-home');
  const screenChar = document.getElementById('screen-char-select');
  const screenStage = document.getElementById('screen-stage-select');
  const fightHudBar = document.getElementById('fight-hud-bar');
  const trainingToolbar = document.getElementById('training-toolbar');

  const settingsModal = document.getElementById('settings-modal') as HTMLDialogElement | null;
  const pauseModal = document.getElementById('pause-modal') as HTMLDialogElement | null;
  const qualitySelect = document.getElementById('setting-quality') as HTMLSelectElement | null;
  const diffSelect = document.getElementById('difficulty-select') as HTMLSelectElement | null;
  const charDiffSelect = document.getElementById('char-difficulty-select') as HTMLSelectElement | null;

  const p1RosterEl = document.getElementById('p1-roster');
  const p2RosterEl = document.getElementById('p2-roster');
  const p1SummaryEl = document.getElementById('p1-summary');
  const p2SummaryEl = document.getElementById('p2-summary');
  const charModeBadge = document.getElementById('char-mode-badge');
  const p2ColTitle = document.getElementById('p2-col-title');

  const stageGridEl = document.getElementById('stage-grid');
  const stageMatchupPill = document.getElementById('stage-matchup-pill');
  const stageHeroImg = document.getElementById('stage-hero-img') as HTMLImageElement | null;
  const stageHeroChar = document.getElementById('stage-hero-char');
  const stageHeroName = document.getElementById('stage-hero-name');
  const stageHeroSub = document.getElementById('stage-hero-sub');

  if (qualitySelect) {
    qualitySelect.value = quality;
    qualitySelect.addEventListener('change', () => {
      if (isValidQualityPreset(qualitySelect.value)) {
        quality = qualitySelect.value;
        persistSettings();
      }
    });
  }

  function syncDifficulty(val: AIDifficulty): void {
    difficulty = val;
    if (diffSelect) diffSelect.value = val;
    if (charDiffSelect) charDiffSelect.value = val;
    persistSettings();
  }

  diffSelect?.addEventListener('change', () => {
    const v = diffSelect.value;
    if (v === 'easy' || v === 'normal' || v === 'hard') syncDifficulty(v);
  });
  charDiffSelect?.addEventListener('change', () => {
    const v = charDiffSelect.value;
    if (v === 'easy' || v === 'normal' || v === 'hard') syncDifficulty(v);
  });
  syncDifficulty(difficulty);

  function applyStageVisuals(stageId: StageId): void {
    selectedStageId = stageId;
    const stage = STAGE_MAP[stageId] ?? STAGES[0];
    const resolvedBgUrl = new URL(stage.thumbnailUrl, document.baseURI).href;
    document.documentElement.style.setProperty('--stage-bg-url', `url("${resolvedBgUrl}")`);
  }
  applyStageVisuals(selectedStageId);

  function showScreen(target: 'home' | 'char' | 'stage' | 'fight'): void {
    if (screenHome) screenHome.hidden = target !== 'home';
    if (screenChar) screenChar.hidden = target !== 'char';
    if (screenStage) screenStage.hidden = target !== 'stage';
    if (fightHudBar) fightHudBar.hidden = target !== 'fight';
    if (trainingToolbar) trainingToolbar.hidden = !(target === 'fight' && mode === 'training');
  }

  // Roster DOM
  const charButtons: Record<'p1' | 'p2', Map<FighterId, HTMLButtonElement>> = {
    p1: new Map(),
    p2: new Map(),
  };

  function buildRoster(container: HTMLElement | null, map: Map<FighterId, HTMLButtonElement>, isP2: boolean): void {
    if (!container) return;
    container.innerHTML = '';
    for (const id of DEMO_CONFIG.roster) {
      const ch = ROSTER_INFO[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-btn';
      btn.dataset.charId = ch.id;
      btn.innerHTML = `
        <div class="char-btn-row">
          <img class="char-thumb" src="./assets/sprites/${ch.id}_idle.webp" alt="${ch.name}" width="56" height="56" loading="lazy" decoding="async" />
          <div class="char-btn-meta">
            <span class="char-btn-name">
              <span class="char-dot" style="background:${ch.color}"></span>
              ${ch.name}
            </span>
            <span class="char-btn-sub">${ch.archetype} · ${ch.maxHealth} PV</span>
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (isP2) selectedP2 = ch.id;
        else selectedP1 = ch.id;
        persistSettings();
        renderCharSelect();
      });
      container.appendChild(btn);
      map.set(ch.id, btn);
    }
  }

  function renderSummary(ul: HTMLElement | null, id: FighterId): void {
    if (!ul || ul.dataset.charId === id) return;
    ul.dataset.charId = id;
    ul.innerHTML = '';
    for (const line of ROSTER_INFO[id].summary) {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    }
  }

  function renderCharSelect(): void {
    const modeNames: Record<GameMode, string> = {
      pve: '1P vs IA',
      local2p: '2P Local',
      training: 'Mode Entraînement',
      online: 'PvP En Ligne',
    };
    if (charModeBadge) charModeBadge.textContent = modeNames[mode];
    if (charDiffSelect) charDiffSelect.hidden = mode !== 'pve';
    if (p2ColTitle) {
      p2ColTitle.textContent =
        mode === 'pve'
          ? 'JOUEUR 2 (IA)'
          : mode === 'training'
            ? 'MANNEQUIN (TRAINING)'
            : 'JOUEUR 2 (LOCAL)';
    }
    for (const [id, btn] of charButtons.p1.entries()) {
      const active = id === selectedP1;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [id, btn] of charButtons.p2.entries()) {
      const active = id === selectedP2;
      btn.classList.toggle('selected-p2', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    renderSummary(p1SummaryEl, selectedP1);
    renderSummary(p2SummaryEl, selectedP2);
  }

  buildRoster(p1RosterEl, charButtons.p1, false);
  buildRoster(p2RosterEl, charButtons.p2, true);
  renderCharSelect();

  // Stage DOM
  const stageCards = new Map<StageId, HTMLButtonElement>();
  if (stageGridEl) {
    stageGridEl.innerHTML = '';
    for (const stage of STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      btn.style.setProperty('--stage-accent', stage.accent);
      btn.innerHTML = `
        <img class="stage-card-thumb" src="${stage.thumbnailUrl}" alt="${stage.name}" width="240" height="135" loading="lazy" decoding="async" />
        <div class="stage-card-meta">
          <span class="stage-card-name">${stage.name}</span>
          <span class="stage-card-char">${stage.character}</span>
        </div>
      `;
      btn.addEventListener('click', () => {
        applyStageVisuals(stage.id);
        persistSettings();
        renderStageSelect();
      });
      stageGridEl.appendChild(btn);
      stageCards.set(stage.id, btn);
    }
  }

  function renderStageSelect(): void {
    const p1 = ROSTER_INFO[selectedP1];
    const p2 = ROSTER_INFO[selectedP2];
    if (stageMatchupPill) stageMatchupPill.textContent = `${p1.name} vs ${p2.name}`;

    const activeStage = STAGE_MAP[selectedStageId] ?? STAGES[0];
    if (stageHeroImg) stageHeroImg.src = activeStage.thumbnailUrl;
    if (stageHeroChar) stageHeroChar.textContent = activeStage.character;
    if (stageHeroName) stageHeroName.textContent = activeStage.name;
    if (stageHeroSub) stageHeroSub.textContent = activeStage.subtitle;

    for (const [id, card] of stageCards.entries()) {
      const active = id === activeStage.id;
      card.classList.toggle('selected', active);
      card.setAttribute('aria-checked', String(active));
    }
  }
  renderStageSelect();

  // Orchestrateur de combat (branche moteur core + rendu 3D + boucle RAF)
  let game: GameOrchestrator | null = null;

  function showMatchEnd(winner: PlayerSlot | null, score: { p1: number; p2: number }): void {
    const overlay = document.getElementById('match-end-overlay');
    const badge = document.getElementById('end-mode-badge');
    const title = document.getElementById('end-winner-title');
    const scoreLine = document.getElementById('end-score-line');
    if (badge) badge.textContent = mode === 'training' ? 'ENTRAÎNEMENT TERMINÉ' : 'FIN DE MATCH';
    if (title) {
      title.textContent =
        winner === null
          ? 'ÉGALITÉ !'
          : `${ROSTER_INFO[winner === 'p1' ? selectedP1 : selectedP2].name} GAGNE !`;
    }
    if (scoreLine) scoreLine.textContent = `${score.p1} — ${score.p2}`;
    if (overlay) overlay.hidden = false;
  }

  function hideMatchEnd(): void {
    const overlay = document.getElementById('match-end-overlay');
    if (overlay) overlay.hidden = true;
  }

  function quitFight(): void {
    game?.stop();
    game = null;
    hideMatchEnd();
  }

  // Navigation & Dialogs
  installDialogLightDismissFallback();

  document.getElementById('home-play-pve')?.addEventListener('click', () => {
    mode = 'pve';
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('home-play-2p')?.addEventListener('click', () => {
    mode = 'local2p';
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('home-play-training')?.addEventListener('click', () => {
    mode = 'training';
    renderCharSelect();
    showScreen('char');
  });

  document.getElementById('char-back-btn')?.addEventListener('click', () => showScreen('home'));
  document.getElementById('char-next-btn')?.addEventListener('click', () => {
    renderStageSelect();
    showScreen('stage');
  });
  document.getElementById('stage-back-btn')?.addEventListener('click', () => {
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('start-fight-btn')?.addEventListener('click', () => {
    showScreen('fight');
    hideMatchEnd();
    if (!game) {
      game = new GameOrchestrator({
        webglCanvas,
        hudCanvas,
        mode,
        p1Char: selectedP1,
        p2Char: selectedP2,
        stageId: selectedStageId,
        difficulty,
        quality,
        onMatchEnd: (winner, score) => showMatchEnd(winner, score),
      });
    }
    game.start();
  });

  const openSettings = () => settingsModal?.showModal();
  document.getElementById('home-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('char-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('stage-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('hud-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('pause-settings-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    openSettings();
  });

  document.getElementById('hud-pause-btn')?.addEventListener('click', () => {
    game?.setPaused(true);
    pauseModal?.showModal();
  });
  document.getElementById('pause-resume-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    game?.setPaused(false);
  });
  document.getElementById('pause-stage-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    quitFight();
    renderStageSelect();
    showScreen('stage');
  });
  document.getElementById('pause-char-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    quitFight();
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('pause-home-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    quitFight();
    showScreen('home');
  });

  document.getElementById('end-rematch-btn')?.addEventListener('click', () => {
    hideMatchEnd();
    game?.restart();
  });
  document.getElementById('end-stage-btn')?.addEventListener('click', () => {
    quitFight();
    renderStageSelect();
    showScreen('stage');
  });
  document.getElementById('end-char-btn')?.addEventListener('click', () => {
    quitFight();
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('end-home-btn')?.addEventListener('click', () => {
    quitFight();
    showScreen('home');
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
