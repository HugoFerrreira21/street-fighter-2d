(function (root) {
  'use strict';

  const { emptyInput } = root.SF.Engine;

  class KeyboardController {
    constructor() {
      this.keys = new Set();
      this.mouseButtons = new Set();
      this.wheelSuperPulse = false;
      this.canvas = null;

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onKeyUp = this._onKeyUp.bind(this);
      this._onMouseDown = this._onMouseDown.bind(this);
      this._onMouseUp = this._onMouseUp.bind(this);
      this._onContextMenu = this._onContextMenu.bind(this);
      this._onWheel = this._onWheel.bind(this);
      this._onBlur = this._onBlur.bind(this);
      this.onHotkey = null;
    }

    attach(canvas = null) {
      this.canvas = canvas;
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('mouseup', this._onMouseUp);
      window.addEventListener('blur', this._onBlur);

      if (this.canvas) {
        this.canvas.addEventListener('mousedown', this._onMouseDown);
        this.canvas.addEventListener('contextmenu', this._onContextMenu);
        this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
      }
    }

    detach() {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('mouseup', this._onMouseUp);
      window.removeEventListener('blur', this._onBlur);

      if (this.canvas) {
        this.canvas.removeEventListener('mousedown', this._onMouseDown);
        this.canvas.removeEventListener('contextmenu', this._onContextMenu);
        this.canvas.removeEventListener('wheel', this._onWheel);
      }
    }

    _onKeyDown(e) {
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      if (!e.repeat && this.onHotkey) {
        if (e.code === 'KeyH') this.onHotkey('toggle_debug');
        if (e.code === 'KeyR') this.onHotkey('restart');
        if (e.code === 'KeyP' || e.code === 'Escape') this.onHotkey('pause');
        if (e.code === 'KeyM') this.onHotkey('mute');
      }

      this.keys.add(e.code);
    }

    _onKeyUp(e) {
      this.keys.delete(e.code);
    }

    _onMouseDown(e) {
      // Empecher l'auto-scroll du clic molette et le menu clic droit sur le canvas
      if (e.button === 1 || e.button === 2) {
        e.preventDefault();
      }
      this.mouseButtons.add(e.button);
    }

    _onMouseUp(e) {
      this.mouseButtons.delete(e.button);
    }

    _onContextMenu(e) {
      e.preventDefault();
    }

    _onWheel(e) {
      e.preventDefault();
      this.wheelSuperPulse = true;
    }

    _onBlur() {
      this.keys.clear();
      this.mouseButtons.clear();
      this.wheelSuperPulse = false;
    }

    /**
     * P1 (Controles facon Smash Bros + 4 directions propres) :
     * - Deplacements fluides : Q / D (ou Fleches), Espace = Saut uniquement, Z = Direction Haut au sol
     * - Bouclier & Esquives : Shift (Maintenir = Bouclier, Shift+Q/D = Roulade, Shift en l'air = Air Dodge)
     * - Attaques Souris 2 boutons :
     *     Clic Gauche (+ direction) = 4 Normaux (Neutre, Cotes, Z=Haut, S=Bas) — Gatling 3 coups max !
     *     Clic Droit (+ direction)  = 4 Speciaux (Neutre, Cotes, Z=Haut, S=Bas)
     *     Molette / Clic Molette / F = Super Art (100%)
     */
    getP1Input(allowArrows = true) {
      const k = this.keys;
      const m = this.mouseButtons;
      const input = emptyInput();

      input.left = k.has('KeyA') || (allowArrows && k.has('ArrowLeft'));
      input.right = k.has('KeyD') || (allowArrows && k.has('ArrowRight'));
      input.up = k.has('KeyW') || (allowArrows && k.has('ArrowUp'));
      input.jump = k.has('Space');
      input.noUpJump = true; // Z vise Haut au sol sans jamais sauter par accident
      input.down = k.has('KeyS') || (allowArrows && k.has('ArrowDown'));
      input.shield = k.has('ShiftLeft') || k.has('ShiftRight');

      input.attackA = m.has(0);
      input.light = k.has('KeyJ');
      input.heavy = k.has('KeyK');
      input.special = m.has(2) || m.has(3) || k.has('KeyE') || k.has('KeyL');
      input.super = this.wheelSuperPulse || m.has(1) || m.has(4) || k.has('KeyF') || k.has('KeyI');

      this.wheelSuperPulse = false;

      return input;
    }

    getP2Input() {
      const k = this.keys;
      const input = emptyInput();
      input.left = k.has('ArrowLeft');
      input.right = k.has('ArrowRight');
      input.up = k.has('ArrowUp');
      input.down = k.has('ArrowDown');
      input.light = k.has('Numpad1') || k.has('Digit1');
      input.heavy = k.has('Numpad2') || k.has('Digit2');
      input.special = k.has('Numpad3') || k.has('Digit3');
      input.super = k.has('Numpad0') || k.has('Digit4');
      return input;
    }
  }

  root.SF = root.SF || {};
  root.SF.Input = { KeyboardController };
})(window);
