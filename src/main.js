(function (root) {
  'use strict';

  const C = root.SF.CONSTANTS;
  const CHARACTERS = root.SF.CHARACTERS;
  const { FightEngine } = root.SF.Engine;
  const { FighterAI } = root.SF.AI;
  const { KeyboardController } = root.SF.Input;
  const { FightRenderer } = root.SF.Renderer;
  const { SoundFX } = root.SF.Audio;

  function boot() {
    const canvas = document.getElementById('game-canvas');
    const stageWrap = document.getElementById('stage-wrap');
    const selectOverlay = document.getElementById('select-overlay');
    const p1RosterEl = document.getElementById('p1-roster');
    const p2RosterEl = document.getElementById('p2-roster');
    const p1SummaryEl = document.getElementById('p1-summary');
    const p2SummaryEl = document.getElementById('p2-summary');
    const p2ColTitleEl = document.getElementById('p2-col-title');
    const startFightBtn = document.getElementById('start-fight-btn');
    const selectBtn = document.getElementById('select-btn');

    const modeSelect = document.getElementById('mode-select');
    const diffSelect = document.getElementById('difficulty-select');
    const debugBtn = document.getElementById('debug-btn');
    const muteBtn = document.getElementById('mute-btn');
    const pauseBtn = document.getElementById('pause-btn');
    const restartBtn = document.getElementById('restart-btn');

    let selectedP1 = 'sonya';
    let selectedP2 = 'ryu';
    let inSelectScreen = true;

    const engine = new FightEngine({ p1Char: selectedP1, p2Char: selectedP2 });
    const ai = new FighterAI('p2', diffSelect.value);
    const input = new KeyboardController();
    const renderer = new FightRenderer(canvas);
    const audio = new SoundFX();

    let mode = modeSelect.value; // 'pve' | 'local2p'
    let paused = false;
    let loopRunning = false;
    let rafId = null;
    let lastTime = 0;
    let accumulator = 0;

    function renderSelectOverlay() {
      const charList = Object.values(CHARACTERS);
      p2ColTitleEl.textContent = mode === 'pve' ? 'JOUEUR 2 (IA)' : 'JOUEUR 2 (LOCAL)';

      function fillRoster(container, currentId, isP2) {
        container.innerHTML = '';
        for (const ch of charList) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className =
            'char-btn' +
            (ch.id === currentId ? (isP2 ? ' selected-p2' : ' selected') : '');
          const thumbSrc = ch.id === 'sonya' ? 'assets/sprites/sonya_idle.png' : 'assets/sprites/ryu_idle.png';
          btn.innerHTML = `
            <div class="char-btn-row">
              <img class="char-thumb" src="${thumbSrc}" alt="${ch.name}" />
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
            renderSelectOverlay();
          });
          container.appendChild(btn);
        }
      }

      function fillSummary(ul, charId) {
        const ch = CHARACTERS[charId];
        ul.innerHTML = '';
        for (const line of ch.summary) {
          const li = document.createElement('li');
          li.textContent = line;
          ul.appendChild(li);
        }
      }

      fillRoster(p1RosterEl, selectedP1, false);
      fillRoster(p2RosterEl, selectedP2, true);
      fillSummary(p1SummaryEl, selectedP1);
      fillSummary(p2SummaryEl, selectedP2);
    }

    function openSelectScreen() {
      inSelectScreen = true;
      selectOverlay.hidden = false;
      renderSelectOverlay();
      syncUI();
    }

    function startSelectedMatch() {
      inSelectScreen = false;
      selectOverlay.hidden = true;
      paused = false;
      engine.setCharacters(selectedP1, selectedP2);
      syncUI();
    }

    function syncUI() {
      debugBtn.setAttribute('aria-pressed', String(renderer.showDebug));
      debugBtn.textContent = renderer.showDebug ? 'Hitboxes: ON (H)' : 'Hitboxes: OFF (H)';
      muteBtn.setAttribute('aria-pressed', String(audio.muted));
      muteBtn.textContent = audio.muted ? 'Son: OFF (M)' : 'Son: ON (M)';
      pauseBtn.setAttribute('aria-pressed', String(paused));
      pauseBtn.textContent = paused ? 'Reprendre (P)' : 'Pause (P)';
      diffSelect.disabled = mode !== 'pve';

      const p1Def = CHARACTERS[engine.p1CharId];
      const p2Def = CHARACTERS[engine.p2CharId];
      engine.p1.name = `P1 · ${p1Def.name}`;
      engine.p2.name =
        mode === 'pve'
          ? `IA · ${p2Def.name} (${ai.difficulty.toUpperCase()})`
          : `P2 · ${p2Def.name}`;
    }

    function toggleDebug() {
      renderer.showDebug = !renderer.showDebug;
      syncUI();
    }

    function toggleMute() {
      audio.toggleMute();
      syncUI();
    }

    function togglePause() {
      if (inSelectScreen) return;
      paused = !paused;
      syncUI();
    }

    function restartMatch() {
      if (inSelectScreen) {
        startSelectedMatch();
        return;
      }
      engine.resetMatch();
      paused = false;
      syncUI();
    }

    input.onHotkey = (action) => {
      if (action === 'toggle_debug') toggleDebug();
      if (action === 'mute') toggleMute();
      if (action === 'pause') togglePause();
      if (action === 'restart') restartMatch();
    };
    input.attach(canvas);

    window.addEventListener('keydown', (e) => {
      if (inSelectScreen && e.code === 'Enter') {
        e.preventDefault();
        startSelectedMatch();
      }
    });

    selectBtn.addEventListener('click', () => {
      openSelectScreen();
      selectBtn.blur();
    });

    startFightBtn.addEventListener('click', () => {
      startSelectedMatch();
      startFightBtn.blur();
    });

    modeSelect.addEventListener('change', () => {
      mode = modeSelect.value;
      if (inSelectScreen) {
        renderSelectOverlay();
      } else {
        restartMatch();
      }
    });

    diffSelect.addEventListener('change', () => {
      ai.setDifficulty(diffSelect.value);
      syncUI();
    });

    debugBtn.addEventListener('click', () => {
      toggleDebug();
      debugBtn.blur();
    });
    muteBtn.addEventListener('click', () => {
      toggleMute();
      muteBtn.blur();
    });
    pauseBtn.addEventListener('click', () => {
      togglePause();
      pauseBtn.blur();
    });
    restartBtn.addEventListener('click', () => {
      restartMatch();
      restartBtn.blur();
    });

    function tick(now) {
      if (!loopRunning) return;
      if (!lastTime) lastTime = now;
      const elapsed = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (!paused && !inSelectScreen) {
        accumulator += elapsed;
        while (accumulator >= C.FIXED_DT) {
          const p1Input = input.getP1Input(mode === 'pve');
          const p2Input = mode === 'pve' ? ai.getInput(engine) : input.getP2Input();
          const events = engine.step(p1Input, p2Input);
          renderer.ingestEvents(events);
          audio.playEvents(events);
          accumulator -= C.FIXED_DT;
        }
      }

      renderer.render(engine, paused && !inSelectScreen);
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (loopRunning) return;
      loopRunning = true;
      lastTime = 0;
      accumulator = 0;
      rafId = requestAnimationFrame(tick);
    }

    function stopLoop() {
      loopRunning = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    stageWrap.addEventListener('contentvisibilityautostatechange', (event) => {
      if (event.skipped) {
        stopLoop();
      } else {
        startLoop();
      }
    });

    if (!('contentVisibility' in document.documentElement.style)) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) startLoop();
            else stopLoop();
          });
        },
        { rootMargin: '200px' }
      );
      observer.observe(stageWrap);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    });

    renderSelectOverlay();
    syncUI();
    startLoop();
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
