(function (root) {
  'use strict';

  const C =
    typeof module !== 'undefined' && module.exports
      ? require('./constants')
      : root.SF.CONSTANTS;
  const MOVES =
    typeof module !== 'undefined' && module.exports
      ? require('./moves')
      : root.SF.MOVES;
  const CHARACTERS =
    typeof module !== 'undefined' && module.exports
      ? require('./characters')
      : root.SF.CHARACTERS;

  const { STATE, PHASE } = C;

  function emptyInput() {
    return {
      left: false,
      right: false,
      up: false,
      jump: false,
      noUpJump: false,
      down: false,
      light: false,
      heavy: false,
      special: false,
      super: false,
      shield: false,
      attackA: false,
    };
  }

  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /**
   * Calcule la direction numpad relative a l'orientation du combattant (facing: 1 ou -1)
   * 7 8 9
   * 4 5 6   (6 = avant, 4 = arriere, 2 = bas, 8 = haut)
   * 1 2 3
   */
  function getNumpadDir(input, facing) {
    const forward = facing === 1 ? input.right : input.left;
    const back = facing === 1 ? input.left : input.right;
    const x = (forward ? 1 : 0) - (back ? 1 : 0);
    const y = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    return 5 + x + y * 3;
  }

  function createFighter(id, x, facing, charId, isMirrorP2 = false) {
    const def = CHARACTERS[charId] || CHARACTERS.ryu;
    const defaultP2Ryu = id === 'p2' && def.id === 'ryu';
    const color = defaultP2Ryu
      ? '#fb7185'
      : isMirrorP2
        ? '#c084fc'
        : def.color;
    const accent = defaultP2Ryu
      ? '#ffe4e6'
      : isMirrorP2
        ? '#f3e8ff'
        : def.accent;

    return {
      id,
      charId: def.id,
      name: `${id.toUpperCase()} · ${def.name}`,
      color,
      accent,
      secondary: def.secondary,
      hairColor: def.hairColor,
      skinColor: def.skinColor,
      hasNose: def.hasNose !== false,

      walkForwardSpeed: def.walkForwardSpeed,
      walkBackwardSpeed: def.walkBackwardSpeed,
      jumpVelocity: def.jumpVelocity,
      jumpForwardSpeed: def.jumpForwardSpeed,
      jumpBackwardSpeed: def.jumpBackwardSpeed,
      moveMap: def.moves,

      x,
      y: C.GROUND_Y,
      vx: 0,
      vy: 0,
      facing,
      grounded: true,

      maxHealth: def.maxHealth,
      health: def.maxHealth,
      displayHealth: def.maxHealth,
      meter: 0,
      roundsWon: 0,

      state: STATE.IDLE,
      stateFrame: 0,
      stunFrames: 0,
      invulnFrames: 0,

      // Bouclier & Esquives facon Smash Bros
      shieldHealth: C.MAX_SHIELD,
      airDodgeUsed: false,
      airSpecialUpUsed: false,
      rollDir: 0,

      // Statuts speciaux (Sonya Nuage Rose / Lasso / Love Song Stun 5s / Whip Trip)
      bewitchedFrames: 0,
      confusedFrames: 0,
      wrappedFrames: 0,
      charmStunActive: false,
      charmComboBonus: false,
      tripKnockdownTimer: 0,
      spotlightDir: 0,
      spotlightAnchor: null,

      currentMove: null,
      gatlingChain: 0,
      moveHasHit: false,
      moveConnected: false,
      moveHitsDone: 0,
      nextHitFrame: 0,
      projectileSpawned: false,
      pinkCloudSpawned: false,

      comboCount: 0,
      comboTimer: 0,
      lastMoveName: '',
      frameAdvantage: 0,

      prevInput: emptyInput(),
      dirHistory: [],
    };
  }

  class FightEngine {
    constructor(options = {}) {
      this.p1CharId = options.p1Char || 'ryu';
      this.p2CharId = options.p2Char || 'ryu';
      this.resetMatch();
    }

    setCharacters(p1CharId, p2CharId) {
      this.p1CharId = CHARACTERS[p1CharId] ? p1CharId : 'ryu';
      this.p2CharId = CHARACTERS[p2CharId] ? p2CharId : 'ryu';
      this.resetMatch();
    }

    _getMove(f, slot) {
      const moveId = f.moveMap && f.moveMap[slot];
      if (Array.isArray(moveId)) {
        return MOVES[moveId[0]] || null;
      }
      return moveId ? MOVES[moveId] : null;
    }

    _getGatlingMove(f, dir, step) {
      const list = f.moveMap && f.moveMap[`normal_${dir}`];
      if (!Array.isArray(list) || list.length === 0) return null;
      const idx = clamp(step - 1, 0, list.length - 1);
      return MOVES[list[idx]] || null;
    }

    _resolveNormalDir(input) {
      if (input.up) return 'up';
      if (input.down) return 'down';
      if (input.left || input.right) return 'side';
      return 'neutral';
    }

    isFighterInPinkCloud(f) {
      if (!this.pinkClouds || this.pinkClouds.length === 0) return false;
      for (const cloud of this.pinkClouds) {
        if (
          Math.abs(f.x - cloud.x) <= cloud.radiusX &&
          f.y >= C.GROUND_Y - cloud.height
        ) {
          return true;
        }
      }
      return false;
    }

    resetMatch() {
      this.frame = 0;
      this.roundNumber = 1;
      this.phase = PHASE.INTRO;
      this.phaseFrame = 0;
      this.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;

      this.hitstopFrames = 0;
      this.superFlashFrames = 0;
      this.superFlashOwner = null;
      this.shakeFrames = 0;
      this.shakeIntensity = 0;

      this.winnerId = null;
      this.roundWinnerId = null;
      this.endReason = '';

      const isMirror = this.p1CharId === this.p2CharId;
      this.p1 = createFighter('p1', 280, 1, this.p1CharId, false);
      this.p2 = createFighter('p2', 680, -1, this.p2CharId, isMirror);

      this.projectiles = [];
      this.pinkClouds = [];
      this.events = [];
    }

    resetRound() {
      const p1Rounds = this.p1.roundsWon;
      const p2Rounds = this.p2.roundsWon;
      const p1Meter = Math.min(C.MAX_METER, this.p1.meter);
      const p2Meter = Math.min(C.MAX_METER, this.p2.meter);
      const p1Name = this.p1.name;
      const p2Name = this.p2.name;
      const isMirror = this.p1CharId === this.p2CharId;

      this.p1 = createFighter('p1', 280, 1, this.p1CharId, false);
      this.p2 = createFighter('p2', 680, -1, this.p2CharId, isMirror);

      this.p1.name = p1Name;
      this.p2.name = p2Name;
      this.p1.roundsWon = p1Rounds;
      this.p2.roundsWon = p2Rounds;
      this.p1.meter = p1Meter;
      this.p2.meter = p2Meter;

      this.phase = PHASE.INTRO;
      this.phaseFrame = 0;
      this.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;
      this.hitstopFrames = 0;
      this.superFlashFrames = 0;
      this.superFlashOwner = null;
      this.roundWinnerId = null;
      this.endReason = '';
      this.projectiles = [];
      this.pinkClouds = [];
    }

    getHurtbox(f) {
      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK &&
          f.currentMove &&
          (f.currentMove.id.includes('crouch_') || f.currentMove.normalDir === 'down')) ||
        (f.state === STATE.BLOCKSTUN && f.prevInput.down);

      const height =
        f.state === STATE.KNOCKDOWN || f.state === STATE.KO
          ? 34
          : isCrouching
            ? C.CROUCH_HEIGHT
            : C.STAND_HEIGHT;

      const width =
        f.state === STATE.KNOCKDOWN || f.state === STATE.KO
          ? 110
          : C.HURTBOX_WIDTH;

      return {
        x: f.x - width / 2,
        y: f.y - height,
        width,
        height,
      };
    }

    getPushbox(f) {
      return {
        x: f.x - C.PUSHBOX_WIDTH / 2,
        y: f.y - 110,
        width: C.PUSHBOX_WIDTH,
        height: 110,
      };
    }

    getActiveHitbox(f) {
      if (f.state !== STATE.ATTACK || !f.currentMove || !f.currentMove.hitbox) {
        return null;
      }
      const m = f.currentMove;
      const inActive =
        f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active;
      if (!inActive) return null;

      const hb = m.hitbox;
      const x =
        f.facing === 1
          ? f.x + hb.offsetX
          : f.x - hb.offsetX - hb.width;

      return {
        x,
        y: f.y + hb.offsetY,
        width: hb.width,
        height: hb.height,
      };
    }

    hasActiveProjectile(ownerId) {
      return this.projectiles.some((p) => p.ownerId === ownerId);
    }

    matchMotion(history, sequence) {
      let seqIdx = sequence.length - 1;
      for (let i = history.length - 1; i >= 0 && seqIdx >= 0; i--) {
        if (history[i] === sequence[seqIdx]) {
          seqIdx--;
        }
      }
      return seqIdx < 0;
    }

    step(rawInputP1, rawInputP2) {
      this.events = [];
      this.frame++;

      const in1 = Object.assign(emptyInput(), rawInputP1 || {});
      const in2 = Object.assign(emptyInput(), rawInputP2 || {});

      for (const f of [this.p1, this.p2]) {
        if (f.displayHealth > f.health) {
          f.displayHealth = Math.max(f.health, f.displayHealth - 4.5);
        } else {
          f.displayHealth = f.health;
        }
        if (f.comboTimer > 0) {
          f.comboTimer--;
          if (f.comboTimer === 0) f.comboCount = 0;
        }
      }

      if (this.shakeFrames > 0) {
        this.shakeFrames--;
      }

      if (this.superFlashFrames > 0) {
        this.superFlashFrames--;
        return this.events;
      }

      if (this.hitstopFrames > 0) {
        this.hitstopFrames--;
        return this.events;
      }

      if (this.phase === PHASE.INTRO) {
        this.phaseFrame++;
        if (this.phaseFrame === 1) {
          this.events.push({ type: 'round_intro', round: this.roundNumber });
        }
        if (this.phaseFrame >= C.INTRO_FRAMES) {
          this.phase = PHASE.FIGHT;
          this.phaseFrame = 0;
          this.events.push({ type: 'fight_start' });
        }
        this.p1.prevInput = in1;
        this.p2.prevInput = in2;
        return this.events;
      }

      if (this.phase === PHASE.KO) {
        this.phaseFrame++;
        if (this.phaseFrame % 2 === 0) {
          this._updatePhysics(this.p1);
          this._updatePhysics(this.p2);
        }
        if (this.phaseFrame >= C.KO_FRAMES) {
          this._finishRound();
        }
        return this.events;
      }

      if (this.phase === PHASE.ROUND_END) {
        this.phaseFrame++;
        if (this.phaseFrame >= C.ROUND_END_FRAMES) {
          this.roundNumber++;
          this.resetRound();
        }
        return this.events;
      }

      if (this.phase === PHASE.MATCH_END) {
        this.phaseFrame++;
        return this.events;
      }

      // --- PHASE FIGHT ---
      if (this.roundTimerFrames > 0) {
        this.roundTimerFrames--;
        if (this.roundTimerFrames === 0) {
          this._triggerTimeOver();
          return this.events;
        }
      }

      // Appliquer l'inversion gauche/droite si un combattant est confus (Brume Rose)
      const effIn1 = this._applyConfusion(this.p1, in1);
      const effIn2 = this._applyConfusion(this.p2, in2);

      this._updateFighter(this.p1, this.p2, effIn1);
      this._updateFighter(this.p2, this.p1, effIn2);

      this._resolvePushboxes();
      this._updateProjectiles();
      this._updatePinkClouds();

      this._checkMeleeHit(this.p1, this.p2, effIn2);
      this._checkMeleeHit(this.p2, this.p1, effIn1);
      this._checkProjectileHits(effIn1, effIn2);

      if (this.p1.health <= 0 || this.p2.health <= 0) {
        this._triggerKO();
      }

      this.p1.prevInput = effIn1;
      this.p2.prevInput = effIn2;

      return this.events;
    }

    _applyConfusion(f, rawInput) {
      if (f.confusedFrames <= 0) return rawInput;
      return Object.assign({}, rawInput, {
        left: rawInput.right,
        right: rawInput.left,
      });
    }

    _updateFighter(f, opp, input) {
      const justPressed = {
        light: input.light && !f.prevInput.light,
        heavy: input.heavy && !f.prevInput.heavy,
        special: input.special && !f.prevInput.special,
        super: input.super && !f.prevInput.super,
        up: input.up && !f.prevInput.up,
        jump: input.jump && !f.prevInput.jump,
        shield: input.shield && !f.prevInput.shield,
        attackA: input.attackA && !f.prevInput.attackA,
      };
      const wantJump = input.jump || (!input.noUpJump && input.up);
      const justPressedJump = justPressed.jump || (!input.noUpJump && justPressed.up);

      const dir = getNumpadDir(input, f.facing);
      f.dirHistory.push(dir);
      if (f.dirHistory.length > 18) f.dirHistory.shift();

      if (f.invulnFrames > 0) f.invulnFrames--;
      if (f.bewitchedFrames > 0) f.bewitchedFrames--;
      if (f.confusedFrames > 0) f.confusedFrames--;
      if (f.wrappedFrames > 0) f.wrappedFrames--;
      if (f.spotlightAnchor) {
        f.spotlightAnchor.life--;
        if (f.spotlightAnchor.life <= 0) f.spotlightAnchor = null;
      }

      // Regeneration douce du bouclier quand on ne l'utilise pas
      if (f.state !== STATE.SHIELD && f.state !== STATE.BLOCKSTUN) {
        f.shieldHealth = clamp(f.shieldHealth + C.SHIELD_REGEN_PER_FRAME, 0, C.MAX_SHIELD);
      }

      const canTurn =
        f.grounded &&
        (f.state === STATE.IDLE ||
          f.state === STATE.WALK_FWD ||
          f.state === STATE.WALK_BACK ||
          f.state === STATE.CROUCH);
      if (canTurn && opp.x !== f.x && !this.isFighterInPinkCloud(opp)) {
        f.facing = opp.x > f.x ? 1 : -1;
      }

      f.stateFrame++;

      // --- ROULADE AU SOL (ROLL) ---
      if (f.state === STATE.ROLL) {
        if (f.stateFrame <= C.ROLL_INVULN_FRAMES) {
          f.vx = f.rollDir * C.ROLL_SPEED;
        } else {
          f.vx *= 0.72;
        }
        if (f.stateFrame >= C.ROLL_FRAMES) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      // --- ESQUIVE AERIENNE (AIR DODGE) ---
      if (f.state === STATE.AIR_DODGE) {
        f.vx *= 0.92;
        f.vy *= 0.9;
        if (f.grounded || f.stateFrame >= C.AIR_DODGE_FRAMES) {
          f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      // --- BOUCLIER DEDIE (SHIELD) ---
      if (f.state === STATE.SHIELD) {
        f.vx *= 0.75;
        f.shieldHealth = Math.max(0, f.shieldHealth - C.SHIELD_DRAIN_PER_FRAME);

        // Roulade depuis le bouclier avec Gauche ou Droite !
        if (input.left && !input.right) {
          this._startRoll(f, -1);
          this._updatePhysics(f);
          return;
        }
        if (input.right && !input.left) {
          this._startRoll(f, 1);
          this._updatePhysics(f);
          return;
        }

        // Saut hors du bouclier (Out of Shield jump facon Smash!)
        if (justPressedJump) {
          f.grounded = false;
          f.vy = f.jumpVelocity;
          f.state = STATE.JUMP;
          f.stateFrame = 0;
          this.events.push({ type: 'jump', ownerId: f.id, x: f.x, y: f.y });
          this._updatePhysics(f);
          return;
        }

        if (!input.shield || f.shieldHealth <= 0) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.HITSTUN || f.state === STATE.BLOCKSTUN) {
        f.stunFrames--;
        // Whip Trip (Normal Bas 1/2) : fait tomber l'ennemi au sol si pas d'enchainement
        if (f.state === STATE.HITSTUN && f.tripKnockdownTimer > 0) {
          f.tripKnockdownTimer--;
          if (f.tripKnockdownTimer === 0) {
            f.state = STATE.KNOCKDOWN;
            f.stateFrame = 0;
            f.vy = -5.4;
            f.grounded = false;
            f.charmStunActive = false;
            f.charmComboBonus = false;
            this._updatePhysics(f);
            return;
          }
        }
        if (f.stunFrames <= 0) {
          f.state = f.grounded ? (input.down ? STATE.CROUCH : STATE.IDLE) : STATE.JUMP;
          f.stateFrame = 0;
          f.charmStunActive = false;
          f.charmComboBonus = false;
          f.tripKnockdownTimer = 0;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.KNOCKDOWN) {
        if (f.grounded && f.stateFrame >= C.KNOCKDOWN_FRAMES) {
          f.state = STATE.WAKEUP;
          f.stateFrame = 0;
          f.invulnFrames = C.WAKEUP_INVULN_FRAMES;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.WAKEUP) {
        if (f.stateFrame >= 10) {
          f.state = STATE.IDLE;
          f.stateFrame = 0;
        }
        this._updatePhysics(f);
        return;
      }

      if (f.state === STATE.ATTACK) {
        const m = f.currentMove;

        // 1. Cancel 2-in-1 vers Special / Super sur hit
        if (m.cancelable && f.moveConnected && f.grounded) {
          const canceled = this._trySpecialOrSuper(f, input, justPressed);
          if (canceled) {
            this._updatePhysics(f);
            return;
          }
        }

        // 2. Chaine Gatling libre (3 coups max par serie de Normaux) pour Sonya
        if (
          m.category === 'normal' &&
          f.grounded &&
          f.moveMap &&
          f.moveMap.normal_neutral &&
          f.gatlingChain > 0 &&
          f.gatlingChain < C.GATLING_MAX_CHAIN &&
          (f.moveConnected || f.stateFrame >= m.startup + m.active)
        ) {
          let nextDir = null;
          if (justPressed.attackA) {
            nextDir = this._resolveNormalDir(input);
          } else if (justPressed.light) {
            nextDir = input.up ? 'up' : input.down ? 'down' : 'neutral';
          } else if (justPressed.heavy) {
            nextDir = input.up ? 'up' : input.down ? 'down' : 'side';
          }
          if (nextDir) {
            const nextMove = this._getGatlingMove(f, nextDir, f.gatlingChain + 1);
            if (nextMove) {
              this._startMove(f, nextMove, f.gatlingChain + 1);
              this._updatePhysics(f);
              return;
            }
          }
        }

        // 3. Spotlight Grapple (Special Haut) : projecteur au-dessus + fuite au fouet !
        if (m.spotlightGrapple && m.takeoffFrame && f.stateFrame === m.takeoffFrame) {
          const sg = m.spotlightGrapple;
          const escDir = f.spotlightDir || -f.facing;
          f.vx = escDir * sg.launchSpeedX;
          f.vy = sg.launchSpeedY;
          f.grounded = false;
          const anchorX = clamp(f.x + escDir * 112, C.STAGE_LEFT + 40, C.STAGE_RIGHT - 40);
          const anchorY = Math.max(46, f.y + sg.anchorOffsetY);
          f.spotlightAnchor = { x: anchorX, y: anchorY, life: 26, maxLife: 26 };
          this.events.push({
            type: 'spotlight_grapple',
            ownerId: f.id,
            x: anchorX,
            y: anchorY,
          });
        } else if (m.takeoffFrame && f.stateFrame === m.takeoffFrame) {
          f.vx = f.facing * m.selfVelX;
          f.vy = m.selfVelY;
          f.grounded = false;
        }

        if (m.moveVelX && f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active) {
          f.vx = f.facing * m.moveVelX;
        }

        // 4. Nuage Rose d'invisibilite (Special Bas : 0.2s incantation -> 5s nuage)
        if (m.spawnsPinkCloud && !f.pinkCloudSpawned && f.stateFrame === m.startup) {
          f.pinkCloudSpawned = true;
          const pc = m.spawnsPinkCloud;
          // 1 seul nuage actif par Sonya (remplace l'ancien)
          this.pinkClouds = this.pinkClouds.filter((c) => c.ownerId !== f.id);
          this.pinkClouds.push({
            ownerId: f.id,
            x: f.x,
            y: C.GROUND_Y,
            radiusX: pc.radiusX,
            height: pc.height,
            framesLeft: pc.duration,
            maxFrames: pc.duration,
            ripples: [],
          });
          this.events.push({
            type: 'pink_cloud_spawn',
            ownerId: f.id,
            x: f.x,
            y: C.GROUND_Y - 70,
          });
        }

        if (m.spawnsProjectile && !f.projectileSpawned && f.stateFrame === m.startup) {
          f.projectileSpawned = true;
          const pDef = m.spawnsProjectile;
          this.projectiles.push({
            id: `${f.id}_${this.frame}`,
            ownerId: f.id,
            kind: pDef.kind || 'fireball',
            x: f.x + f.facing * pDef.offsetX,
            y: f.y + pDef.offsetY,
            vx: f.facing * pDef.speed,
            width: pDef.width,
            height: pDef.height,
            facing: f.facing,
            move: m,
            hitsRemaining: pDef.hits,
            hitCooldown: 0,
            lifetime: pDef.lifetime || null,
            isSuper: pDef.isSuper,
            color: f.color,
            accent: f.accent,
          });
          this.events.push({
            type: pDef.kind === 'pink_mist' ? 'pink_mist' : pDef.isSuper ? 'super_fireball' : 'fireball',
            ownerId: f.id,
            x: f.x + f.facing * pDef.offsetX,
            y: f.y + pDef.offsetY,
          });
        }

        const totalFrames = m.startup + m.active + m.recovery;
        if (m.category === 'air' && f.grounded) {
          f.state = STATE.IDLE;
          f.currentMove = null;
          f.gatlingChain = 0;
          f.stateFrame = 0;
        } else if (m.spotlightGrapple && f.stateFrame >= totalFrames) {
          f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
          f.currentMove = null;
          f.gatlingChain = 0;
          f.stateFrame = 0;
        } else if (f.stateFrame >= totalFrames && f.grounded) {
          f.state = input.down ? STATE.CROUCH : STATE.IDLE;
          f.currentMove = null;
          f.gatlingChain = 0;
          f.stateFrame = 0;
        }

        this._updatePhysics(f);
        return;
      }

      // --- ETATS LIBRES ---
      if (f.grounded) {
        // 0. Bouclier / Roulade (Shift)
        if (input.shield && f.shieldHealth > 8) {
          if (input.left && !input.right) {
            this._startRoll(f, -1);
            this._updatePhysics(f);
            return;
          }
          if (input.right && !input.left) {
            this._startRoll(f, 1);
            this._updatePhysics(f);
            return;
          }
          f.state = STATE.SHIELD;
          f.stateFrame = 0;
          this._updatePhysics(f);
          return;
        }

        if (this._trySpecialOrSuper(f, input, justPressed)) {
          this._updatePhysics(f);
          return;
        }

        // Attaque normale directionnelle facon Smash (Bouton A / Clic Gauche)
        if (justPressed.attackA) {
          if (f.moveMap && f.moveMap.normal_neutral) {
            const nDir = this._resolveNormalDir(input);
            this._startMove(f, this._getGatlingMove(f, nDir, 1), 1);
          } else {
            const holdingForward = f.facing === 1 ? input.right : input.left;
            const holdingBack = f.facing === 1 ? input.left : input.right;
            if (input.down) {
              this._startMove(f, this._getMove(f, 'crouch_heavy'));
            } else if (holdingForward || holdingBack) {
              this._startMove(f, this._getMove(f, 'stand_heavy'));
            } else {
              this._startMove(f, this._getMove(f, 'stand_light'));
            }
          }
          this._updatePhysics(f);
          return;
        }

        if (justPressed.heavy) {
          if (f.moveMap && f.moveMap.normal_neutral) {
            const nDir = input.up ? 'up' : input.down ? 'down' : 'side';
            this._startMove(f, this._getGatlingMove(f, nDir, 1), 1);
          } else {
            this._startMove(f, this._getMove(f, input.down ? 'crouch_heavy' : 'stand_heavy'));
          }
          this._updatePhysics(f);
          return;
        }
        if (justPressed.light) {
          if (f.moveMap && f.moveMap.normal_neutral) {
            const nDir = input.up ? 'up' : input.down ? 'down' : 'neutral';
            this._startMove(f, this._getGatlingMove(f, nDir, 1), 1);
          } else {
            this._startMove(f, this._getMove(f, input.down ? 'crouch_light' : 'stand_light'));
          }
          this._updatePhysics(f);
          return;
        }

        if (wantJump) {
          f.grounded = false;
          f.vy = f.jumpVelocity;
          const forward = f.facing === 1 ? input.right : input.left;
          const back = f.facing === 1 ? input.left : input.right;
          if (forward) f.vx = f.facing * f.jumpForwardSpeed;
          else if (back) f.vx = -f.facing * f.jumpBackwardSpeed;
          else f.vx *= 0.85;
          f.state = STATE.JUMP;
          f.stateFrame = 0;
          this.events.push({ type: 'jump', ownerId: f.id, x: f.x, y: f.y });
          this._updatePhysics(f);
          return;
        }

        if (input.down) {
          f.state = STATE.CROUCH;
          f.vx *= 0.72;
          this._updatePhysics(f);
          return;
        }

        // Course fluide avec acceleration, inertie et derapage (skid)
        const forward = f.facing === 1 ? input.right : input.left;
        const back = f.facing === 1 ? input.left : input.right;
        if (forward && !back) {
          const targetVx = f.facing * f.walkForwardSpeed;
          if (f.vx * f.facing < -C.SKID_THRESHOLD) {
            this.events.push({ type: 'skid', ownerId: f.id, x: f.x, y: f.y });
          }
          f.vx += clamp(targetVx - f.vx, -C.GROUND_ACCEL, C.GROUND_ACCEL);
          f.state = STATE.WALK_FWD;
        } else if (back && !forward) {
          const targetVx = -f.facing * f.walkBackwardSpeed;
          if (f.vx * f.facing > C.SKID_THRESHOLD) {
            this.events.push({ type: 'skid', ownerId: f.id, x: f.x, y: f.y });
          }
          f.vx += clamp(targetVx - f.vx, -C.GROUND_ACCEL, C.GROUND_ACCEL);
          f.state = STATE.WALK_BACK;
        } else {
          // Deceleration douce (inertie)
          if (Math.abs(f.vx) <= C.GROUND_DECEL) f.vx = 0;
          else f.vx -= Math.sign(f.vx) * C.GROUND_DECEL;
          f.state = STATE.IDLE;
        }
      } else {
        // En l'air : Special Haut aerien (Spotlight Grapple — 1 fois par saut !)
        if (justPressed.special && input.up && !f.airSpecialUpUsed) {
          const spUp = this._getMove(f, 'special_up');
          if (spUp && spUp.usableInAir) {
            f.airSpecialUpUsed = true;
            f.spotlightDir = input.left && !input.right ? -1 : input.right && !input.left ? 1 : -f.facing;
            this._startMove(f, spUp);
            this._updatePhysics(f);
            return;
          }
        }

        // En l'air : Esquive aerienne (Air Dodge avec Shift)
        if (justPressed.shield && !f.airDodgeUsed) {
          f.airDodgeUsed = true;
          f.state = STATE.AIR_DODGE;
          f.stateFrame = 0;
          f.invulnFrames = C.AIR_DODGE_INVULN_FRAMES;
          const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
          if (dx !== 0 || dy !== 0) {
            const len = Math.hypot(dx, dy);
            f.vx = (dx / len) * C.AIR_DODGE_SPEED;
            f.vy = (dy / len) * C.AIR_DODGE_SPEED * 0.7;
          } else {
            f.vx *= 0.4;
            f.vy = -2.5;
          }
          this.events.push({ type: 'dodge', ownerId: f.id, x: f.x, y: f.y - 60 });
          this._updatePhysics(f);
          return;
        }

        if (justPressed.attackA) {
          const hasDir = input.left || input.right || input.down || input.up;
          this._startMove(f, this._getMove(f, hasDir ? 'jump_heavy' : 'jump_light'));
        } else if (justPressed.heavy) {
          this._startMove(f, this._getMove(f, 'jump_heavy'));
        } else if (justPressed.light) {
          this._startMove(f, this._getMove(f, 'jump_light'));
        }
      }

      this._updatePhysics(f);
    }

    _trySpecialOrSuper(f, input, justPressed) {
      const superMove = this._getMove(f, 'super');
      const spNeutral = this._getMove(f, 'special_neutral');
      const spSide = this._getMove(f, 'special_side');
      const spUp = this._getMove(f, 'special_up');
      const spDown = this._getMove(f, 'special_down');

      if (justPressed.super && superMove && f.meter >= (superMove.meterCost || 100)) {
        f.meter -= superMove.meterCost || 100;
        this._startMove(f, superMove);
        this.superFlashFrames = superMove.superFlashFrames || 22;
        this.superFlashOwner = f.id;
        this.events.push({ type: 'super_flash', ownerId: f.id, x: f.x, y: f.y - 80 });
        return true;
      }

      if (justPressed.special) {
        const back = f.facing === 1 ? input.left : input.right;
        const holdingSide = input.left || input.right;
        if (input.up && spUp) {
          if (spUp.spotlightGrapple) {
            f.spotlightDir = input.left && !input.right ? -1 : input.right && !input.left ? 1 : -f.facing;
          }
          this._startMove(f, spUp);
          return true;
        }
        if (input.down && spDown) {
          this._startMove(f, spDown);
          return true;
        }
        if (holdingSide && spSide) {
          this._startMove(f, spSide);
          return true;
        }
        if (back && spDown && !spSide) {
          this._startMove(f, spDown);
          return true;
        }
        if (spNeutral && (!spNeutral.spawnsProjectile || !this.hasActiveProjectile(f.id))) {
          this._startMove(f, spNeutral);
          return true;
        }
      }

      if (justPressed.light || justPressed.heavy) {
        if (spUp && !spUp.spotlightGrapple && this.matchMotion(f.dirHistory, [6, 2, 3])) {
          this._startMove(f, spUp);
          return true;
        }
        if (
          spNeutral &&
          spNeutral.spawnsProjectile &&
          this.matchMotion(f.dirHistory, [2, 3, 6]) &&
          !this.hasActiveProjectile(f.id)
        ) {
          this._startMove(f, spNeutral);
          return true;
        }
        if (spDown && !spDown.spawnsPinkCloud && this.matchMotion(f.dirHistory, [2, 1, 4])) {
          this._startMove(f, spDown);
          return true;
        }
      }

      return false;
    }

    _startRoll(f, dir) {
      f.state = STATE.ROLL;
      f.stateFrame = 0;
      f.rollDir = dir;
      f.invulnFrames = C.ROLL_INVULN_FRAMES;
      f.vx = dir * C.ROLL_SPEED;
      this.events.push({ type: 'dodge', ownerId: f.id, x: f.x, y: f.y - 40 });
    }

    _startMove(f, move, gatlingStep = 0) {
      if (!move) return;
      f.state = STATE.ATTACK;
      f.currentMove = move;
      f.gatlingChain = gatlingStep;
      f.stateFrame = 0;
      f.moveHasHit = false;
      f.moveConnected = false;
      f.moveHitsDone = 0;
      f.nextHitFrame = move.startup;
      f.projectileSpawned = false;
      f.pinkCloudSpawned = false;
      f.lastMoveName = move.name;
      if (f.grounded) f.vx *= 0.25;
      if (move.invulnFrames) {
        f.invulnFrames = Math.max(f.invulnFrames, move.invulnFrames);
      }
      f.meter = clamp(f.meter + (move.meterGainWhiff || 0), 0, C.MAX_METER);
      this.events.push({ type: 'whiff', ownerId: f.id, moveId: move.id });
    }

    _updatePhysics(f) {
      f.x += f.vx;
      f.y += f.vy;

      if (!f.grounded) {
        f.vy += C.GRAVITY;
        f.vx *= C.AIR_FRICTION;
        if (f.y >= C.GROUND_Y) {
          f.y = C.GROUND_Y;
          f.vy = 0;
          f.grounded = true;
          f.airDodgeUsed = false;
          f.airSpecialUpUsed = false;
          if (f.state === STATE.JUMP || f.state === STATE.AIR_DODGE) {
            f.state = STATE.IDLE;
            f.stateFrame = 0;
            f.vx *= 0.55;
          } else if (f.state === STATE.HITSTUN) {
            f.vx *= 0.5;
          } else if (f.state === STATE.KNOCKDOWN) {
            f.vx *= 0.4;
            this.events.push({ type: 'land_heavy', ownerId: f.id, x: f.x, y: f.y });
          }
        }
      } else {
        if (
          f.state !== STATE.WALK_FWD &&
          f.state !== STATE.WALK_BACK &&
          f.state !== STATE.IDLE &&
          f.state !== STATE.ROLL &&
          !(f.state === STATE.ATTACK && f.currentMove && f.currentMove.moveVelX)
        ) {
          f.vx *= C.GROUND_FRICTION;
          if (Math.abs(f.vx) < 0.15) f.vx = 0;
        }
      }

      f.x = clamp(f.x, C.STAGE_LEFT, C.STAGE_RIGHT);
    }

    _resolvePushboxes() {
      // Ne pas bloquer pendant une roulade / esquive aerienne (traverse l'adversaire)
      if (
        this.p1.state === STATE.ROLL ||
        this.p2.state === STATE.ROLL ||
        this.p1.state === STATE.AIR_DODGE ||
        this.p2.state === STATE.AIR_DODGE
      ) {
        return;
      }
      if (Math.abs(this.p1.y - this.p2.y) > 95) return;

      const b1 = this.getPushbox(this.p1);
      const b2 = this.getPushbox(this.p2);
      if (!rectsOverlap(b1, b2)) return;

      const overlapX =
        Math.min(b1.x + b1.width, b2.x + b2.width) - Math.max(b1.x, b2.x);
      if (overlapX <= 0) return;

      const dir = this.p1.x <= this.p2.x ? -1 : 1;
      const half = overlapX / 2 + 0.5;
      this.p1.x = clamp(this.p1.x + dir * half, C.STAGE_LEFT, C.STAGE_RIGHT);
      this.p2.x = clamp(this.p2.x - dir * half, C.STAGE_LEFT, C.STAGE_RIGHT);
    }

    _updateProjectiles() {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.x += p.vx;
        if (p.hitCooldown > 0) p.hitCooldown--;
        if (p.lifetime !== null) {
          p.lifetime--;
          if (p.lifetime <= 0) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
        if (p.x < C.STAGE_LEFT - 140 || p.x > C.STAGE_RIGHT + 140) {
          this.projectiles.splice(i, 1);
        }
      }

      for (let i = 0; i < this.projectiles.length; i++) {
        for (let j = i + 1; j < this.projectiles.length; j++) {
          const a = this.projectiles[i];
          const b = this.projectiles[j];
          if (a.ownerId === b.ownerId) continue;
          const ra = { x: a.x - a.width / 2, y: a.y - a.height / 2, width: a.width, height: a.height };
          const rb = { x: b.x - b.width / 2, y: b.y - b.height / 2, width: b.width, height: b.height };
          if (rectsOverlap(ra, rb)) {
            a.hitsRemaining--;
            b.hitsRemaining--;
            this.events.push({
              type: 'clash',
              x: (a.x + b.x) / 2,
              y: (a.y + b.y) / 2,
            });
          }
        }
      }
      this.projectiles = this.projectiles.filter((p) => p.hitsRemaining > 0);
    }

    _updatePinkClouds() {
      for (let i = this.pinkClouds.length - 1; i >= 0; i--) {
        const cloud = this.pinkClouds[i];
        cloud.framesLeft--;
        if (cloud.framesLeft <= 0) {
          this.pinkClouds.splice(i, 1);
          continue;
        }
        for (let r = cloud.ripples.length - 1; r >= 0; r--) {
          cloud.ripples[r].life--;
          if (cloud.ripples[r].life <= 0) cloud.ripples.splice(r, 1);
        }
        // Ondulations subtiles du nuage quand un combattant bouge ou attaque dedans
        for (const f of [this.p1, this.p2]) {
          if (
            Math.abs(f.x - cloud.x) <= cloud.radiusX &&
            f.y >= C.GROUND_Y - cloud.height
          ) {
            const moving = Math.abs(f.vx) > 0.45 || Math.abs(f.vy) > 0.45;
            const attacking = f.state === STATE.ATTACK && f.stateFrame % 5 === 0;
            if ((moving && this.frame % 6 === 0) || attacking) {
              cloud.ripples.push({
                x: f.x,
                y: f.y - 62,
                radius: attacking ? 26 : 18,
                life: 16,
                maxLife: 16,
              });
              if (cloud.ripples.length > 8) cloud.ripples.shift();
            }
          }
        }
      }
    }

    _checkMeleeHit(attacker, defender, defenderInput) {
      const m = attacker.currentMove;
      if (!m) return;

      const maxHits = m.multiHit || 1;
      if (maxHits > 1) {
        if (attacker.moveHitsDone >= maxHits || attacker.stateFrame < attacker.nextHitFrame) {
          return;
        }
      } else if (attacker.moveHasHit) {
        return;
      }

      if (defender.invulnFrames > 0 || defender.state === STATE.KNOCKDOWN || defender.state === STATE.KO) {
        return;
      }

      const hitbox = this.getActiveHitbox(attacker);
      if (!hitbox) return;

      const hurtbox = this.getHurtbox(defender);
      if (!rectsOverlap(hitbox, hurtbox)) return;

      attacker.moveHitsDone++;
      if (maxHits > 1) {
        attacker.nextHitFrame = attacker.stateFrame + (m.multiHitInterval || 4);
        if (attacker.moveHitsDone >= maxHits) attacker.moveHasHit = true;
      } else {
        attacker.moveHasHit = true;
      }
      attacker.moveConnected = true;

      const impactX = (Math.max(hitbox.x, hurtbox.x) + Math.min(hitbox.x + hitbox.width, hurtbox.x + hurtbox.width)) / 2;
      const impactY = (Math.max(hitbox.y, hurtbox.y) + Math.min(hitbox.y + hitbox.height, hurtbox.y + hurtbox.height)) / 2;

      this._applyHit(attacker, defender, m, defenderInput, impactX, impactY, false);
    }

    _checkProjectileHits(in1, in2) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (p.hitCooldown > 0) continue;

        const attacker = p.ownerId === 'p1' ? this.p1 : this.p2;
        const defender = p.ownerId === 'p1' ? this.p2 : this.p1;
        const defInput = p.ownerId === 'p1' ? in2 : in1;

        if (defender.invulnFrames > 0 || defender.state === STATE.KNOCKDOWN || defender.state === STATE.KO) {
          continue;
        }

        const pRect = {
          x: p.x - p.width / 2,
          y: p.y - p.height / 2,
          width: p.width,
          height: p.height,
        };
        const hurtbox = this.getHurtbox(defender);

        if (rectsOverlap(pRect, hurtbox)) {
          this._applyHit(attacker, defender, p.move, defInput, p.x, p.y, true);
          p.hitsRemaining--;
          p.hitCooldown = 6;
          if (p.hitsRemaining <= 0) {
            this.projectiles.splice(i, 1);
          }
        }
      }
    }

    _canBlock(defender, defenderInput, hitLevel) {
      if (!defender.grounded) return false;
      // Bouclier dedie facon Smash Bros : bloque tous les niveaux (high, mid, low)
      if (defender.state === STATE.SHIELD && defender.shieldHealth > 0) {
        return true;
      }
      const blockableState =
        defender.state === STATE.IDLE ||
        defender.state === STATE.WALK_BACK ||
        defender.state === STATE.CROUCH ||
        defender.state === STATE.BLOCKSTUN;
      if (!blockableState) return false;

      const holdingBack =
        defender.facing === 1 ? defenderInput.left : defenderInput.right;
      if (!holdingBack) return false;

      const crouching = defenderInput.down;
      if (hitLevel === 'low' && !crouching) return false;
      if (hitLevel === 'high' && crouching) return false;
      return true;
    }

    _applyHit(attacker, defender, move, defenderInput, impactX, impactY, isProjectile) {
      const blocked = this._canBlock(defender, defenderInput, move.hitLevel);
      const pushDir = attacker.x <= defender.x ? 1 : -1;

      this.hitstopFrames = Math.max(this.hitstopFrames, move.hitstop);

      if (blocked) {
        if (defender.state === STATE.SHIELD) {
          defender.shieldHealth = Math.max(0, defender.shieldHealth - Math.round(move.damage * 0.25));
        }
        const chip = move.chipDamage || 0;
        if (chip > 0) {
          const minHp = move.category === 'super' ? 0 : 1;
          defender.health = Math.max(minHp, defender.health - chip);
        }
        defender.state = STATE.BLOCKSTUN;
        defender.stateFrame = 0;
        defender.stunFrames = move.blockstun;
        defender.vx = pushDir * move.pushbackBlock;

        const nearCorner =
          (pushDir === 1 && defender.x >= C.STAGE_RIGHT - 16) ||
          (pushDir === -1 && defender.x <= C.STAGE_LEFT + 16);
        if (nearCorner && !isProjectile) {
          attacker.vx = -pushDir * move.pushbackBlock * 0.85;
        }

        attacker.meter = clamp(attacker.meter + (move.meterGainBlock || 0), 0, C.MAX_METER);
        defender.meter = clamp(defender.meter + 3, 0, C.MAX_METER);

        this.events.push({
          type: 'block',
          x: impactX,
          y: impactY,
          defenderId: defender.id,
          moveId: move.id,
        });
      } else {
        const wasInHitstun = defender.state === STATE.HITSTUN;
        attacker.comboCount = wasInHitstun ? attacker.comboCount + 1 : 1;
        attacker.comboTimer = 55;

        // Bonus +25% degats sur le 1er combo apres Love Song Finale (stun 5s) !
        const brokeCharmStun = Boolean(defender.charmStunActive && !move.charmStunFrames);
        if (brokeCharmStun) {
          defender.charmStunActive = false;
          defender.charmComboBonus = true;
          attacker.comboCount = 1; // Demarre un nouveau combo booste plein pot (+25%) !
        }
        const charmMult = defender.charmComboBonus && !move.charmStunFrames ? 1.25 : 1.0;

        const scale = Math.max(0.65, 1 - (attacker.comboCount - 1) * 0.1);
        const dmg = Math.round(move.damage * scale * charmMult);
        defender.health = Math.max(0, defender.health - dmg);

        attacker.meter = clamp(attacker.meter + (move.meterGainHit || 0), 0, C.MAX_METER);
        defender.meter = clamp(defender.meter + Math.round(dmg * 0.08), 0, C.MAX_METER);

        defender.currentMove = null;
        defender.gatlingChain = 0;

        // Effet Wrap & Pull (Heart Lasso)
        if (move.pullTarget) {
          const targetX = clamp(
            attacker.x + attacker.facing * (move.pullDistance || 82),
            C.STAGE_LEFT,
            C.STAGE_RIGHT
          );
          defender.x = targetX;
          defender.vx = 0;
          defender.wrappedFrames = 24;
          this.events.push({
            type: 'lasso_pull',
            x: defender.x,
            y: defender.y - 68,
            attackerId: attacker.id,
            defenderId: defender.id,
          });
        } else {
          defender.vx = pushDir * move.pushbackHit;
        }

        // Effet Whip Trip (Normal Bas) : attrape les jambes et fait tomber au sol
        if (move.wrapTrip) {
          defender.wrappedFrames = Math.max(defender.wrappedFrames, 18);
          defender.tripKnockdownTimer = move.tripKnockdownDelay || 0;
        } else {
          defender.tripKnockdownTimer = 0;
        }

        // Effet Super Art Love Song Finale : Stun charme 5 secondes (300 frames) !
        if (move.charmStunFrames) {
          defender.charmStunActive = true;
          defender.charmComboBonus = false;
          defender.bewitchedFrames = Math.max(defender.bewitchedFrames, move.charmStunFrames);
          this.events.push({
            type: 'love_song_stun',
            x: defender.x,
            y: defender.y - 118,
            attackerId: attacker.id,
            defenderId: defender.id,
            duration: move.charmStunFrames,
          });
        }

        // Effet Brume Rose (Stun leger puis Confusion, respecte hasNose)
        if (move.bewitchFrames || move.confuseFrames) {
          if (!move.requiresNose || defender.hasNose) {
            defender.bewitchedFrames = Math.max(defender.bewitchedFrames, move.bewitchFrames || 0);
            defender.confusedFrames = Math.max(defender.confusedFrames, move.confuseFrames || 0);
            this.events.push({
              type: 'bewitch',
              x: defender.x,
              y: defender.y - 115,
              defenderId: defender.id,
            });
          } else {
            this.events.push({
              type: 'immune',
              x: defender.x,
              y: defender.y - 115,
              defenderId: defender.id,
            });
          }
        }

        if (move.blackMistExplosion) {
          this.events.push({
            type: 'black_mist',
            x: defender.x,
            y: defender.y - 68,
            attackerId: attacker.id,
          });
        }

        if (move.knockdown || (!defender.grounded && !move.charmStunFrames)) {
          defender.state = STATE.KNOCKDOWN;
          defender.stateFrame = 0;
          defender.vy = move.launchVy || -8.2;
          defender.grounded = false;
          defender.charmStunActive = false;
          defender.charmComboBonus = false;
          defender.tripKnockdownTimer = 0;
        } else {
          defender.state = STATE.HITSTUN;
          defender.stateFrame = 0;
          if (move.charmStunFrames) {
            defender.stunFrames = move.charmStunFrames;
          } else if (brokeCharmStun) {
            // 1er coup sur la cible charmee : transition fluide vers hitstun de combo booste !
            defender.stunFrames = move.hitstun + 4;
          } else {
            // Si Brume Rose touche un adversaire sans nez, stun reduit normal
            defender.stunFrames =
              move.requiresNose && !defender.hasNose ? 14 : move.hitstun;
          }
        }

        if (move.damage >= 80) {
          this.shakeFrames = move.category === 'super' ? 14 : 8;
          this.shakeIntensity = move.category === 'super' ? 10 : 5;
        }

        this.events.push({
          type: 'hit',
          x: impactX,
          y: impactY,
          damage: dmg,
          combo: attacker.comboCount,
          heavy: move.damage >= 80,
          attackerId: attacker.id,
          defenderId: defender.id,
          moveId: move.id,
        });
      }

      if (!isProjectile && attacker.currentMove) {
        const remainingRecovery =
          attacker.currentMove.startup +
          attacker.currentMove.active +
          attacker.currentMove.recovery -
          attacker.stateFrame;
        const stun = blocked ? move.blockstun : move.hitstun;
        attacker.frameAdvantage = stun - remainingRecovery;
      }
    }

    _triggerKO() {
      this.phase = PHASE.KO;
      this.phaseFrame = 0;
      this.shakeFrames = 14;
      this.shakeIntensity = 9;
      this.endReason = 'K.O.';

      if (this.p1.health <= 0 && this.p2.health <= 0) {
        this.roundWinnerId = 'draw';
        this.p1.state = STATE.KO;
        this.p2.state = STATE.KO;
      } else if (this.p1.health <= 0) {
        this.roundWinnerId = 'p2';
        this.p1.state = STATE.KO;
        this.p1.vy = -8;
        this.p1.grounded = false;
        this.p2.state = STATE.VICTORY;
      } else {
        this.roundWinnerId = 'p1';
        this.p2.state = STATE.KO;
        this.p2.vy = -8;
        this.p2.grounded = false;
        this.p1.state = STATE.VICTORY;
      }

      this.events.push({ type: 'ko', winnerId: this.roundWinnerId });
    }

    _triggerTimeOver() {
      this.phase = PHASE.KO;
      this.phaseFrame = 0;
      this.endReason = 'TIME OVER';

      const p1Pct = this.p1.health / this.p1.maxHealth;
      const p2Pct = this.p2.health / this.p2.maxHealth;

      if (p1Pct === p2Pct) {
        this.roundWinnerId = 'draw';
      } else if (p1Pct > p2Pct) {
        this.roundWinnerId = 'p1';
        this.p1.state = STATE.VICTORY;
      } else {
        this.roundWinnerId = 'p2';
        this.p2.state = STATE.VICTORY;
      }

      this.events.push({ type: 'time_over', winnerId: this.roundWinnerId });
    }

    _finishRound() {
      if (this.roundWinnerId === 'p1') this.p1.roundsWon++;
      else if (this.roundWinnerId === 'p2') this.p2.roundsWon++;

      if (this.p1.roundsWon >= C.ROUNDS_TO_WIN) {
        this.winnerId = 'p1';
        this.phase = PHASE.MATCH_END;
        this.phaseFrame = 0;
      } else if (this.p2.roundsWon >= C.ROUNDS_TO_WIN) {
        this.winnerId = 'p2';
        this.phase = PHASE.MATCH_END;
        this.phaseFrame = 0;
      } else {
        this.phase = PHASE.ROUND_END;
        this.phaseFrame = 0;
      }
    }
  }

  const exported = { FightEngine, emptyInput };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.SF = root.SF || {};
    root.SF.Engine = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
