(function (root) {
  'use strict';

  const C =
    typeof module !== 'undefined' && module.exports
      ? require('./constants')
      : root.SF.CONSTANTS;
  const { emptyInput } =
    typeof module !== 'undefined' && module.exports
      ? require('./engine')
      : root.SF.Engine;

  const { STATE, PHASE } = C;

  const DIFFICULTY_PROFILES = {
    easy: {
      reactionEvery: 14,
      blockChance: 0.28,
      antiAirChance: 0.15,
      aggression: 0.32,
      fireballChance: 0.18,
      cancelChance: 0.1,
      superChance: 0.35,
    },
    normal: {
      reactionEvery: 8,
      blockChance: 0.62,
      antiAirChance: 0.48,
      aggression: 0.55,
      fireballChance: 0.32,
      cancelChance: 0.45,
      superChance: 0.65,
    },
    hard: {
      reactionEvery: 4,
      blockChance: 0.86,
      antiAirChance: 0.8,
      aggression: 0.78,
      fireballChance: 0.42,
      cancelChance: 0.78,
      superChance: 0.9,
    },
  };

  class FighterAI {
    constructor(fighterId = 'p2', difficulty = 'normal') {
      this.fighterId = fighterId;
      this.setDifficulty(difficulty);
      this.intent = 'neutral';
      this.intentFrames = 0;
      this.blockFrames = 0;
      this.blockLow = false;
      this.cooldown = 0;
    }

    setDifficulty(level) {
      this.difficulty = DIFFICULTY_PROFILES[level] ? level : 'normal';
      this.profile = DIFFICULTY_PROFILES[this.difficulty];
    }

    getInput(engine) {
      const input = emptyInput();
      if (engine.phase !== PHASE.FIGHT) return input;

      const self = this.fighterId === 'p1' ? engine.p1 : engine.p2;
      const opp = this.fighterId === 'p1' ? engine.p2 : engine.p1;
      const p = this.profile;

      const dx = opp.x - self.x;
      const dist = Math.abs(dx);
      const towards = self.facing === 1 ? 'right' : 'left';
      const away = self.facing === 1 ? 'left' : 'right';

      if (this.cooldown > 0) this.cooldown--;

      // 0. Invisibilite totale hardcore (Nuage Rose) : l'IA perd completement sa cible !
      const oppHidden =
        typeof engine.isFighterInPinkCloud === 'function' &&
        engine.isFighterInPinkCloud(opp);
      if (oppHidden) {
        if (this.intentFrames > 0) {
          this.intentFrames--;
        } else {
          const r = Math.random();
          this.intent = r < 0.35 ? 'hesitate_guard' : r < 0.65 ? 'retreat' : 'neutral';
          this.intentFrames = 18;
        }
        if (this.intent === 'hesitate_guard') {
          input[away] = true;
        } else if (this.intent === 'retreat') {
          input[away] = true;
        } else if (this.cooldown === 0 && engine.frame % 36 === 0 && Math.random() < 0.25) {
          input.light = true; // Coup prudent dans le vide
          this.cooldown = 30;
        }
        return input;
      }

      // 1. Cancel 2-in-1 si l'IA vient de toucher avec un normal cancelable
      if (
        self.state === STATE.ATTACK &&
        self.currentMove &&
        self.currentMove.cancelable &&
        self.moveConnected &&
        self.grounded &&
        !self.prevInput.special &&
        Math.random() < p.cancelChance
      ) {
        if (self.meter >= 100 && Math.random() < p.superChance) {
          input.super = true;
          return input;
        }
        input.special = true;
        if (dist < 110 && Math.random() < 0.45) {
          input.up = true; // Shoryuken cancel
        }
        return input;
      }

      // 2. Maintien de la garde en cours
      if (this.blockFrames > 0) {
        this.blockFrames--;
        input[away] = true;
        if (this.blockLow) input.down = true;
        return input;
      }

      // 3. Detection d'un projectile adverse arrivant vers soi
      const incomingProj = engine.projectiles.find((proj) => {
        if (proj.ownerId === self.id) return false;
        const movingTowardSelf =
          (proj.vx > 0 && proj.x < self.x) || (proj.vx < 0 && proj.x > self.x);
        return movingTowardSelf && Math.abs(proj.x - self.x) < 175;
      });

      if (incomingProj && self.grounded) {
        if (Math.abs(incomingProj.x - self.x) > 110 && Math.random() < 0.22) {
          // Sauter par-dessus la boule de feu
          input.up = true;
          input[towards] = true;
          return input;
        }
        if (Math.random() < p.blockChance) {
          this.blockFrames = 14;
          this.blockLow = false;
          input[away] = true;
          return input;
        }
      }

      // 4. Reaction aux attaques adverses a portee
      const oppAttacking = opp.state === STATE.ATTACK && opp.currentMove;
      if (oppAttacking && dist < 175 && self.grounded && engine.frame % p.reactionEvery === 0) {
        if (Math.random() < p.blockChance) {
          this.blockFrames = 16;
          this.blockLow = opp.currentMove.hitLevel === 'low';
          input[away] = true;
          if (this.blockLow) input.down = true;
          return input;
        }
      }

      // 5. Anti-air (Shoryuken) si l'adversaire saute a proximite
      if (!opp.grounded && dist < 135 && self.grounded && this.cooldown === 0) {
        if (engine.frame % p.reactionEvery === 0 && Math.random() < p.antiAirChance) {
          input.up = true;
          input.special = true;
          this.cooldown = 28;
          return input;
        }
      }

      // 6. Decision tactique periodique
      if (this.intentFrames > 0) {
        this.intentFrames--;
      } else {
        this._pickIntent(dist, self, opp);
      }

      // Appliquer le mouvement d'intention
      if (this.intent === 'approach') {
        input[towards] = true;
      } else if (this.intent === 'retreat') {
        input[away] = true;
      } else if (this.intent === 'crouch_guard') {
        input[away] = true;
        input.down = true;
      } else if (this.intent === 'jump_in' && self.grounded) {
        input.up = true;
        input[towards] = true;
        this.intent = 'air_attack';
        this.intentFrames = 18;
      }

      // Attaque en l'air pendant un jump-in
      if (!self.grounded && self.vy > 0 && dist < 140 && !self.prevInput.heavy) {
        input.heavy = true;
        return input;
      }

      // 7. Actions offensives au sol
      if (self.grounded && this.cooldown === 0 && engine.frame % p.reactionEvery === 0) {
        const isSonya = self.charId === 'sonya';
        const superMaxRange = isSonya ? 210 : 520;
        const superMinRange = isSonya ? 60 : 110;

        // Super Art si jauge pleine et adversaire a portee
        if (
          self.meter >= 100 &&
          dist >= superMinRange &&
          dist <= superMaxRange &&
          Math.random() < p.superChance * 0.45
        ) {
          input.super = true;
          this.cooldown = 35;
          return input;
        }

        // Corps-a-corps (< 120px)
        if (dist < 120 && Math.random() < p.aggression) {
          const r = Math.random();
          if (r < 0.36) {
            input.light = true;
          } else if (r < 0.58) {
            input.down = true;
            input.light = true;
          } else if (r < 0.78) {
            input.heavy = true;
          } else if (r < 0.92) {
            input.down = true;
            input.heavy = true; // Balayette
          } else {
            input.up = true;
            input.special = true; // Anti-air
          }
          this.cooldown = this.difficulty === 'hard' ? 10 : 18;
          return input;
        }

        // Mi-distance (120 - 260px) — zone forte de Sonya (Mic Throw, Heart Lasso, Vocal Wave, Nuage Rose)
        if (dist >= 120 && dist < 260 && Math.random() < p.aggression * (isSonya ? 0.8 : 0.65)) {
          const r = Math.random();
          if (isSonya) {
            if (dist < 175 && r < 0.30) {
              input[towards] = true;
              input.special = true; // Vocal Wave 3 hits
            } else if (r < 0.54) {
              input.heavy = true; // Mic Throw longue portee
            } else if (r < 0.74) {
              input.special = true; // Heart Lasso (pull)
            } else if (r < 0.88) {
              input.down = true;
              input.heavy = true; // Whip Trip
            } else {
              input.down = true;
              input.special = true; // Pink Mist Cloud
            }
          } else if (r < 0.55) {
            input.down = true;
            input.heavy = true; // Balayette
          } else if (r < 0.8) {
            input.down = true;
            input.special = true; // Tatsumaki
          } else if (!engine.hasActiveProjectile(self.id)) {
            input.special = true; // Hadouken
          }
          this.cooldown = isSonya ? 20 : 24;
          return input;
        }

        // Longue distance (>= 260px)
        if (dist >= 260 && !engine.hasActiveProjectile(self.id) && Math.random() < p.fireballChance) {
          input.special = true; // Brume Rose / Hadouken zoning
          this.cooldown = 32;
          return input;
        }
      }

      return input;
    }

    _pickIntent(dist, self, opp) {
      const r = Math.random();
      if (opp.state === STATE.KNOCKDOWN) {
        // Mettre la pression a la relevee (okizeme)
        this.intent = dist > 105 ? 'approach' : 'neutral';
        this.intentFrames = 14;
        return;
      }

      if (dist > 280) {
        if (r < 0.68) this.intent = 'approach';
        else if (r < 0.85) this.intent = 'jump_in';
        else this.intent = 'neutral';
        this.intentFrames = 22;
      } else if (dist > 130) {
        if (r < 0.45) this.intent = 'approach';
        else if (r < 0.65) this.intent = 'retreat';
        else if (r < 0.8) this.intent = 'jump_in';
        else this.intent = 'neutral';
        this.intentFrames = 16;
      } else {
        if (r < 0.35) this.intent = 'retreat';
        else if (r < 0.55) this.intent = 'crouch_guard';
        else this.intent = 'neutral';
        this.intentFrames = 12;
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { FighterAI };
  } else {
    root.SF = root.SF || {};
    root.SF.AI = { FighterAI };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
