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
      antiAirChance: 0.16,
      aggression: 0.34,
      fireballChance: 0.18,
      cancelChance: 0.14,
      gatlingChance: 0.22,
      superChance: 0.35,
      rollChance: 0.06,
      airDodgeChance: 0.06,
      cornerEscapeChance: 0.15,
      whiffPunishChance: 0.12,
      cloudMixupChance: 0.25,
      counterChance: 0.14,
    },
    normal: {
      reactionEvery: 7,
      blockChance: 0.62,
      antiAirChance: 0.52,
      aggression: 0.58,
      fireballChance: 0.32,
      cancelChance: 0.48,
      gatlingChance: 0.64,
      superChance: 0.68,
      rollChance: 0.36,
      airDodgeChance: 0.38,
      cornerEscapeChance: 0.55,
      whiffPunishChance: 0.48,
      cloudMixupChance: 0.62,
      counterChance: 0.42,
    },
    hard: {
      reactionEvery: 3,
      blockChance: 0.86,
      antiAirChance: 0.84,
      aggression: 0.8,
      fireballChance: 0.42,
      cancelChance: 0.82,
      gatlingChance: 0.9,
      superChance: 0.92,
      rollChance: 0.66,
      airDodgeChance: 0.74,
      cornerEscapeChance: 0.85,
      whiffPunishChance: 0.82,
      cloudMixupChance: 0.88,
      counterChance: 0.72,
    },
  };

  function setDodge(input) {
    input.dodge = true;
    input.shield = true;
  }

  class FighterAI {
    constructor(fighterId = 'p2', difficulty = 'normal') {
      this.fighterId = fighterId;
      this.setDifficulty(difficulty);
      this.intent = 'neutral';
      this.intentFrames = 0;
      this.blockFrames = 0;
      this.blockLow = false;
      this.cooldown = 0;
      this.gatlingPlan = null;
      this.yuMaskPlan = null;
    }

    setDifficulty(level) {
      this.difficulty = DIFFICULTY_PROFILES[level] ? level : 'normal';
      this.profile = DIFFICULTY_PROFILES[this.difficulty];
    }

    getInput(engine) {
      const input = emptyInput();
      if (!engine || engine.phase !== PHASE.FIGHT) return input;

      const self = this.fighterId === 'p1' ? engine.p1 : engine.p2;
      const opp = this.fighterId === 'p1' ? engine.p2 : engine.p1;
      const p = this.profile;

      const dx = opp.x - self.x;
      const dist = Math.abs(dx);
      const towards = self.facing === 1 ? 'right' : 'left';
      const away = self.facing === 1 ? 'left' : 'right';
      const isSonya = self.charId === 'sonya';
      const isCharlotte = self.charId === 'charlotte';
      const isYu = self.charId === 'yu';
      const isAaren = self.charId === 'aaren';
      const yuHeavyReady =
        isYu && (self.yuHeavyCharge || 0) >= (C.YU_HEAVY_ARROW_RECHARGE_FRAMES || 540);
      const hasBoomerang =
        isCharlotte &&
        typeof engine.hasActiveProjectileKind === 'function' &&
        engine.hasActiveProjectileKind(self.id, 'blade_boomerang');
      const hasSkyBlade =
        isCharlotte &&
        typeof engine.hasActiveProjectileKind === 'function' &&
        engine.hasActiveProjectileKind(self.id, 'blade_homing');
      const canUsePierce =
        isCharlotte &&
        (self.doubleTimer > 0 ||
          !(
            typeof engine.hasActiveBladeProjectile === 'function' &&
            engine.hasActiveBladeProjectile(self.id)
          ));
      const prev = self.prevInput || emptyInput();

      const inLeftCorner = self.x < C.STAGE_LEFT + 140;
      const inRightCorner = self.x > C.STAGE_RIGHT - 140;
      const isCornered = inLeftCorner || inRightCorner;
      const toCenter = inLeftCorner ? 'right' : 'left';

      const isFreeGround =
        self.grounded &&
        (self.state === STATE.IDLE ||
          self.state === STATE.WALK_FWD ||
          self.state === STATE.WALK_BACK ||
          self.state === STATE.CROUCH);

      if (this.cooldown > 0) this.cooldown--;
      if (self.state !== STATE.ATTACK) {
        this.gatlingPlan = null;
      }

      // 0. Invisibilite totale (Nuage Rose) : si l'adversaire est cache dedans, l'IA perd sa cible !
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
        if (this.intent === 'hesitate_guard' || this.intent === 'retreat') {
          input[away] = true;
        } else if (this.cooldown === 0 && engine.frame % 36 === 0 && Math.random() < 0.25) {
          input.light = true; // Coup prudent dans le vide (jamais heavy/special)
          this.cooldown = 30;
        }
        return input;
      }

      // 1. Enchainements Gatling (Sonya) & Cancels 2-in-1 (Sonya + Ryu) sur coup connecte
      if (self.state === STATE.ATTACK && self.currentMove && self.moveConnected && self.grounded) {
        const m = self.currentMove;

        // 1a. Sonya Gatling 3 coups + Cancel Special / Super
        if (isSonya && m.category === 'normal') {
          const chain = self.gatlingChain || 1;

          // Cancel en Super ou Special sur le 3e coup (ou 2e coup si opportunite forte)
          if (
            m.cancelable &&
            (chain >= C.GATLING_MAX_CHAIN || (chain === 2 && this.gatlingPlan === 'early_cancel'))
          ) {
            if (self.meter >= 100 && dist < 235 && !prev.super && Math.random() < p.superChance) {
              input.super = true;
              this.gatlingPlan = null;
              return input;
            }
            if (!prev.special && Math.random() < p.cancelChance) {
              if (dist < 175 && Math.random() < 0.65) {
                input[towards] = true;
                input.special = true; // Vocal Wave 3 hits
                this.gatlingPlan = null;
                return input;
              }
              if (dist < 205) {
                input.special = true; // Heart Lasso
                this.gatlingPlan = null;
                return input;
              }
            }
          }

          // Chaine Gatling (coup 1 -> coup 2 -> coup 3)
          if (chain > 0 && chain < C.GATLING_MAX_CHAIN) {
            if (this.gatlingPlan === null) {
              this.gatlingPlan = this._pickSonyaGatlingPlan(m, dist, self, opp, p);
            }

            if (this.gatlingPlan && this.gatlingPlan !== 'none') {
              // Relacher attackA 1 frame si maintenu precedemment pour declencher justPressed
              if (prev.attackA) {
                input.noUpJump = true;
                return input;
              }

              const nextDir = this._nextSonyaGatlingDir(this.gatlingPlan, chain, dist, opp);
              input.attackA = true;
              input.noUpJump = true;
              if (nextDir === 'side') input[towards] = true;
              else if (nextDir === 'down') input.down = true;
              else if (nextDir === 'up') input.up = true;
              return input;
            }
          }
        }

        // 1a-bis. Charlotte Gatling 3 coups + Cancel Boomerang / Estoc / Lame Celeste / Super Duo
        if (isCharlotte && m.category === 'normal') {
          const chain = self.gatlingChain || 1;

          if (
            m.cancelable &&
            (chain >= C.GATLING_MAX_CHAIN || (chain === 2 && this.gatlingPlan === 'early_cancel'))
          ) {
            if (
              self.meter >= 100 &&
              self.doubleTimer <= 0 &&
              dist < 250 &&
              !prev.super &&
              Math.random() < p.superChance
            ) {
              input.super = true;
              this.gatlingPlan = null;
              return input;
            }
            if (!prev.special && Math.random() < p.cancelChance) {
              if (
                opp.state === STATE.BLOCKSTUN &&
                dist < 175 &&
                canUsePierce &&
                Math.random() < 0.7
              ) {
                input.special = true; // Double Estoc Brise-Garde !
                this.gatlingPlan = null;
                return input;
              }
              if (!hasBoomerang && Math.random() < 0.62) {
                input[towards] = true;
                input.special = true; // Boomerang cancel
                this.gatlingPlan = null;
                return input;
              }
              if (!hasSkyBlade) {
                input.up = true;
                input.noUpJump = true;
                input.special = true; // Lame Celeste cancel
                this.gatlingPlan = null;
                return input;
              }
            }
          }

          if (chain > 0 && chain < C.GATLING_MAX_CHAIN) {
            if (this.gatlingPlan === null) {
              this.gatlingPlan = this._pickCharlotteGatlingPlan(m, dist, self, opp, p);
            }

            if (this.gatlingPlan && this.gatlingPlan !== 'none') {
              if (prev.attackA) {
                input.noUpJump = true;
                return input;
              }

              const nextDir = this._nextCharlotteGatlingDir(this.gatlingPlan, chain, dist, opp);
              input.attackA = true;
              input.noUpJump = true;
              if (nextDir === 'side') input[towards] = true;
              else if (nextDir === 'down') input.down = true;
              else if (nextDir === 'up') input.up = true;
              return input;
            }
          }
        }

        // 1a-ter. Aaren Gatling 3 coups (ou cancels Koglog)
        if (isAaren && m.category === 'normal') {
          const chain = self.gatlingChain || 1;
          const inKoglog = (self.aarenKoglogTimer || 0) > 0;

          if (
            m.cancelable &&
            (inKoglog || chain >= C.GATLING_MAX_CHAIN || (chain === 2 && this.gatlingPlan === 'early_cancel'))
          ) {
            if (self.meter >= 100 && !inKoglog && dist < 210 && !prev.super && Math.random() < p.superChance) {
              input.super = true;
              this.gatlingPlan = null;
              return input;
            }
            if (!inKoglog && !prev.special && Math.random() < p.cancelChance) {
              if (!engine.hasActiveProjectile(self.id) && dist >= 85 && Math.random() < 0.45) {
                input.special = true; // Crachat visqueux (Neutre Special)
                this.gatlingPlan = null;
                return input;
              }
              if (dist >= 90 && Math.random() < 0.45) {
                input[towards] = true;
                input.special = true; // Bouclier en arc de cercle (Cote Special)
                this.gatlingPlan = null;
                return input;
              }
              if (Math.random() < 0.4) {
                input.up = true;
                input.noUpJump = true;
                input.special = true; // Trampoline visqueux escape
                this.gatlingPlan = null;
                return input;
              }
            }
          }

          if (!inKoglog && chain > 0 && chain < C.GATLING_MAX_CHAIN) {
            if (this.gatlingPlan === null) {
              this.gatlingPlan = this._pickAarenGatlingPlan(m, dist, self, opp, p);
            }

            if (this.gatlingPlan && this.gatlingPlan !== 'none') {
              if (prev.attackA) {
                input.noUpJump = true;
                return input;
              }

              const nextDir = this._nextAarenGatlingDir(this.gatlingPlan, chain, dist, opp);
              input.attackA = true;
              input.noUpJump = true;
              if (nextDir === 'side') input[towards] = true;
              else if (nextDir === 'down') input.down = true;
              else if (nextDir === 'up') input.up = true;
              return input;
            }
          }
        }

        // 1b. Cancel 2-in-1 classique (Ryu ou normal cancelable)
        if (!isSonya && !isCharlotte && !isAaren && m.cancelable && Math.random() < p.cancelChance) {
          if (self.meter >= 100 && !prev.super && Math.random() < p.superChance) {
            input.super = true;
            return input;
          }
          if (!prev.special) {
            if (dist < 110 && Math.random() < 0.45) {
              input.up = true;
              input.special = true; // Shoryuken cancel
              return input;
            }
            if (dist < 160 && Math.random() < 0.35) {
              input.down = true;
              input.special = true; // Tatsumaki cancel
              return input;
            }
            if (!engine.hasActiveProjectile(self.id)) {
              input.special = true; // Hadouken cancel
              return input;
            }
          }
        }
      }

      // 2. Maintien de la garde classique (arriere / bas-arriere)
      const oppAttacking = Boolean(opp.state === STATE.ATTACK && opp.currentMove);
      if (this.blockFrames > 0) {
        this.blockFrames--;
        // Ajustement reactif high/low en cours de garde sur difficulte hard
        if (this.difficulty === 'hard' && oppAttacking) {
          if (opp.currentMove.hitLevel === 'low') this.blockLow = true;
          else if (opp.currentMove.hitLevel === 'high') this.blockLow = false;
        }
        input[away] = true;
        if (this.blockLow) input.down = true;
        return input;
      }

      // 3. Detection de projectiles adverses
      const projectiles = engine.projectiles || [];
      const incomingProj = projectiles.find((proj) => {
        if (proj.ownerId === self.id) return false;
        if (proj.kind === 'blade_homing') {
          return (
            proj.phase === 'dive' &&
            Math.hypot(proj.x - self.x, proj.y - (self.y - 70)) < 210
          );
        }
        const movingTowardSelf =
          (proj.vx > 0 && proj.x < self.x) || (proj.vx < 0 && proj.x > self.x);
        return movingTowardSelf && Math.abs(proj.x - self.x) < 185;
      });

      // 4. Defense aerienne : Air Dodge, Spotlight Grapple ou Lame Celeste aerienne
      if (!self.grounded && self.state === STATE.JUMP) {
        const oppThreatAir =
          (oppAttacking && dist < 165) ||
          (incomingProj && Math.abs(incomingProj.x - self.x) < 130) ||
          (isCornered && self.vy > 1.5 && dist < 140);

        if (oppThreatAir) {
          // Sonya en coin dans les airs -> Spotlight Grapple vers le centre
          if (
            isSonya &&
            isCornered &&
            !self.airSpecialUpUsed &&
            !prev.special &&
            Math.random() < p.cornerEscapeChance
          ) {
            input.up = true;
            input[toCenter] = true;
            input.special = true;
            this.cooldown = 22;
            return input;
          }

          // Air Dodge directionnel pour esquiver anti-air / projectile / piege de coin
          if (
            !self.airDodgeUsed &&
            !prev.dodge &&
            !prev.shield &&
            engine.frame % Math.max(2, p.reactionEvery) === 0 &&
            Math.random() < p.airDodgeChance
          ) {
            setDodge(input);
            input[isCornered ? toCenter : away] = true;
            if (self.y < C.GROUND_Y - 80) input.down = true;
            return input;
          }
        }

        // Charlotte en l'air : Lame Celeste aerienne (1x/saut) a mi-distance
        if (
          isCharlotte &&
          !self.airSpecialUpUsed &&
          !hasSkyBlade &&
          !prev.special &&
          dist > 115 &&
          dist < 340 &&
          self.vy < 4 &&
          engine.frame % p.reactionEvery === 0 &&
          Math.random() < p.fireballChance
        ) {
          input.up = true;
          input.special = true;
          this.cooldown = 20;
          return input;
        }

        // Attaque aerienne pendant un jump-in vers l'adversaire
        if (self.vy > 0 && dist < 145 && !prev.heavy && !prev.attackA) {
          if (isSonya || isCharlotte || isAaren) {
            input.attackA = true;
            input[towards] = true;
          } else {
            input.heavy = true;
          }
          return input;
        }
      }

      // 5. Reaction aux projectiles au sol : Contre (Charlotte) / Roulade / Saut / Garde classique
      if (incomingProj && isFreeGround) {
        const projDist = Math.abs(incomingProj.x - self.x);
        if (
          isCharlotte &&
          !incomingProj.isSuper &&
          projDist < 130 &&
          !prev.special &&
          this.cooldown === 0 &&
          Math.random() < p.counterChance
        ) {
          input.down = true;
          input.special = true; // Posture de Contre -> destruction +12 jauge !
          this.cooldown = 16;
          return input;
        }
        if (
          projDist < 145 &&
          !prev.dodge &&
          !prev.shield &&
          Math.random() < p.rollChance
        ) {
          // Roulade invulnerable vers l'avant a travers le projectile !
          setDodge(input);
          input[towards] = true;
          this.cooldown = 16;
          return input;
        }
        if (projDist > 105 && Math.random() < 0.24) {
          input.up = true;
          input.jump = true;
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

      // 6. Evasion de coin (Corner Escape) : Spotlight Grapple (Sonya) ou Roulade d'evasion
      const oppPressing =
        oppAttacking || opp.state === STATE.WALK_FWD || dist < 125;
      if (
        isCornered &&
        isFreeGround &&
        dist < 190 &&
        oppPressing &&
        this.cooldown === 0 &&
        engine.frame % p.reactionEvery === 0
      ) {
        if (isSonya && !prev.special && Math.random() < p.cornerEscapeChance) {
          // Spotlight Grapple vers le centre du stage par-dessus l'adversaire !
          input.up = true;
          input.noUpJump = true;
          input[toCenter] = true;
          input.special = true;
          this.cooldown = 34;
          return input;
        }
        if (
          isAaren &&
          isCornered &&
          dist < 135 &&
          !prev.special &&
          this.cooldown === 0 &&
          Math.random() < p.cornerEscapeChance
        ) {
          input.up = true;
          input.noUpJump = true;
          input.special = true; // Bimi Trampoline d'evasion
          this.cooldown = 30;
          return input;
        }
        if (
          dist < 145 &&
          !prev.dodge &&
          !prev.shield &&
          Math.random() < p.rollChance
        ) {
          // Roulade d'evasion vers le centre pour inverser le coin
          setDodge(input);
          input[toCenter] = true;
          this.cooldown = 24;
          return input;
        }
      }

      // 7. Whiff Punishing : punir l'adversaire pendant la recovery d'un coup dans le vide !
      const oppInRecovery =
        oppAttacking &&
        opp.stateFrame >= opp.currentMove.startup + opp.currentMove.active;
      const oppRemRecovery = oppInRecovery
        ? opp.currentMove.startup +
          opp.currentMove.active +
          opp.currentMove.recovery -
          opp.stateFrame
        : 0;

      if (
        oppInRecovery &&
        oppRemRecovery >= 5 &&
        isFreeGround &&
        this.cooldown === 0 &&
        dist < 320 &&
        engine.frame % Math.max(1, Math.floor(p.reactionEvery / 2)) === 0 &&
        Math.random() < p.whiffPunishChance
      ) {
        return this._buildWhiffPunish(input, isSonya, isCharlotte, dist, towards, self, engine, p, prev, isAaren);
      }

      // 8. Reaction defensive aux attaques adverses actives/startup (Contre Charlotte, Garde ou Roulade)
      const oppThreatening =
        oppAttacking &&
        opp.stateFrame < opp.currentMove.startup + opp.currentMove.active;
      if (
        oppThreatening &&
        dist < 185 &&
        isFreeGround &&
        engine.frame % p.reactionEvery === 0
      ) {
        if (
          isCharlotte &&
          dist < 160 &&
          opp.currentMove.category !== 'super' &&
          !prev.special &&
          this.cooldown === 0 &&
          Math.random() < p.counterChance
        ) {
          input.down = true;
          input.special = true; // Posture de Contre reactive contre melee !
          this.cooldown = 18;
          return input;
        }
        if (
          isAaren &&
          dist < 155 &&
          opp.currentMove.category !== 'super' &&
          !opp.currentMove.unblockable &&
          !prev.special &&
          this.cooldown === 0 &&
          Math.random() < p.counterChance
        ) {
          input.down = true;
          input.special = true; // Gueule d'Ombre (Contre Morsure & Crachat)
          this.cooldown = 20;
          return input;
        }
        if (
          isAaren &&
          dist >= 110 &&
          !opp.currentMove.unblockable &&
          !prev.special &&
          this.cooldown === 0 &&
          Math.random() < p.blockChance * 0.65
        ) {
          input[towards] = true;
          input.special = true; // Bouclier en arc de cercle (Cote Special)
          this.cooldown = 28;
          return input;
        }
        if (
          isCornered &&
          dist < 120 &&
          !prev.dodge &&
          !prev.shield &&
          Math.random() < p.rollChance * 0.55
        ) {
          setDodge(input);
          input[toCenter] = true;
          this.cooldown = 20;
          return input;
        }
        if (Math.random() < p.blockChance) {
          this.blockFrames = 16;
          this.blockLow = opp.currentMove.hitLevel === 'low';
          input[away] = true;
          if (this.blockLow) input.down = true;
          return input;
        }
      }

      // 9. Anti-air quand l'adversaire saute a proximite
      if (!opp.grounded && dist < 140 && isFreeGround && this.cooldown === 0) {
        if (engine.frame % p.reactionEvery === 0 && Math.random() < p.antiAirChance) {
          if (isSonya) {
            // Arc Whip (Normal Haut) : anti-air 5f qui enchaine en Gatling !
            if (!prev.attackA) {
              input.up = true;
              input.noUpJump = true;
              input.attackA = true;
              this.cooldown = 14;
              return input;
            }
          } else if (isCharlotte) {
            // Pirouette anti-air (Normal Haut) ou Lame Celeste (Special Haut)
            if (dist < 115 && !prev.attackA && Math.random() < 0.7) {
              input.up = true;
              input.noUpJump = true;
              input.attackA = true;
              this.cooldown = 14;
              return input;
            }
            if (!hasSkyBlade && !prev.special) {
              input.up = true;
              input.noUpJump = true;
              input.special = true;
              this.cooldown = 22;
              return input;
            }
          } else if (isAaren) {
            // Crocs Ascendants (Normal Haut anti-air -> Gatling)
            if (!prev.attackA) {
              input.up = true;
              input.noUpJump = true;
              input.attackA = true;
              this.cooldown = 14;
              return input;
            }
          } else if (!prev.special) {
            input.up = true;
            input.special = true; // Shoryuken
            this.cooldown = 28;
            return input;
          }
        }
      }

      // 10. Punition optimale sur cible charmee (Love Song Finale 5s -> combo booste +25%)
      if (opp.charmStunActive && isFreeGround) {
        if (dist > 88) {
          input[towards] = true;
          return input;
        }
        if (this.cooldown === 0 && !prev.attackA && !prev.heavy) {
          if (isSonya || isCharlotte || isAaren) {
            input.attackA = true;
            input.noUpJump = true;
            if (dist > 60) input[towards] = true;
          } else {
            input.heavy = true;
          }
          this.cooldown = 10;
          return input;
        }
      }

      // 11. Mixup furtif de Sonya depuis son propre Nuage Rose (invisible pour l'adversaire)
      const selfInPinkCloud =
        isSonya &&
        typeof engine.isFighterInPinkCloud === 'function' &&
        engine.isFighterInPinkCloud(self);

      if (
        selfInPinkCloud &&
        isFreeGround &&
        this.cooldown === 0 &&
        engine.frame % p.reactionEvery === 0 &&
        Math.random() < p.cloudMixupChance
      ) {
        const r = Math.random();
        if (dist < 155 && r < 0.34 && !prev.attackA) {
          // Mixup bas surprise (Whip Trip) depuis le nuage
          input.down = true;
          input.attackA = true;
          input.noUpJump = true;
          this.cooldown = 16;
          return input;
        }
        if (dist < 175 && r < 0.58 && !prev.special) {
          // Vocal Wave surprise
          input[towards] = true;
          input.special = true;
          this.cooldown = 22;
          return input;
        }
        if (dist < 210 && r < 0.78 && !prev.special) {
          // Heart Lasso depuis la fumee
          input.special = true;
          this.cooldown = 24;
          return input;
        }
        if (dist < 200 && r < 0.92 && !prev.special) {
          // Cross-up aerien Spotlight Grapple depuis le nuage
          input.up = true;
          input.noUpJump = true;
          input[towards] = true;
          input.special = true;
          this.cooldown = 28;
          return input;
        }
        // Saut offensif overhead surprise
        input.up = true;
        input.jump = true;
        input[towards] = true;
        this.cooldown = 20;
        return input;
      }

      // 11-ter. Yù : roue crantée des 4 masques puis Spéciaux du masque porté
      if (isYu) {
        const wheelInput = this._yuMaskWheelInput(self, prev);
        if (wheelInput) return wheelInput;

        if (isFreeGround && this.cooldown === 0) {
          // Aucun masque utilisable : ouvrir la roue et viser le masque adapté à la distance
          if ((self.yuMask === undefined || self.yuMask < 0) && !prev.attackA && !prev.down) {
            const index = this._yuPickMask(self, dist);
            if (index >= 0 && Math.random() < 0.72) {
              this.yuMaskPlan = { index, phase: 'open' };
              const open = this._yuMaskWheelInput(self, prev);
              if (open) return open;
            }
          }
          // Masque porté : Spécial du masque selon la distance, la garde et l'état adverse
          if (self.yuMask >= 0) {
            const special = this._yuPickSpecial(self, opp, dist, prev, yuHeavyReady);
            if (special) {
              this.cooldown = this.difficulty === 'hard' ? 12 : 20;
              return special;
            }
          }
        }
      }

      // 12. Decision tactique periodique (deplacements / footsies / okizeme)
      if (this.intentFrames > 0) {
        this.intentFrames--;
      } else {
        this._pickIntent(dist, self, opp, selfInPinkCloud);
      }

      if (this.intent === 'approach') {
        input[towards] = true;
      } else if (this.intent === 'retreat') {
        input[away] = true;
      } else if (this.intent === 'crouch_guard') {
        input[away] = true;
        input.down = true;
      } else if (this.intent === 'jump_in' && self.grounded) {
        input.up = true;
        input.jump = true;
        input[towards] = true;
        this.intent = 'air_attack';
        this.intentFrames = 18;
      }

      // 13. Actions offensives au sol
      if (isFreeGround && this.cooldown === 0 && engine.frame % p.reactionEvery === 0) {
        const superMaxRange = isSonya ? 230 : isCharlotte ? 320 : isAaren ? 220 : 520;
        const superMinRange = isSonya ? 55 : isCharlotte ? 40 : isAaren ? 25 : 110;
        const duoReady =
          (!isCharlotte || self.doubleTimer <= 0) &&
          (!isAaren || (self.aarenKoglogTimer || 0) <= 0);
        const superProb = isCharlotte || isAaren ? p.superChance * 0.85 : p.superChance * 0.45;

        // Super Art si jauge pleine et adversaire a portee
        if (
          self.meter >= 100 &&
          duoReady &&
          !prev.super &&
          dist >= superMinRange &&
          dist <= superMaxRange &&
          Math.random() < superProb
        ) {
          input.super = true;
          this.cooldown = 35;
          return input;
        }

        // Charlotte : Double Estoc Brise-Garde contre un adversaire en garde ou accroupi
        const oppGuarding =
          opp.state === STATE.BLOCKSTUN ||
          opp.state === STATE.WALK_BACK ||
          opp.state === STATE.CROUCH;
        if (
          isCharlotte &&
          canUsePierce &&
          oppGuarding &&
          dist < 175 &&
          !prev.special &&
          Math.random() < p.aggression * 0.65
        ) {
          input.special = true; // Double Estoc Lourd (Unblockable)
          this.cooldown = 24;
          return input;
        }

        const effAggression =
          isCharlotte && self.doubleTimer > 0
            ? Math.min(0.98, p.aggression * 1.25)
            : p.aggression;

        // Corps-a-corps (< 120px)
        if (dist < 120 && Math.random() < effAggression) {
          const r = Math.random();
          if (isSonya) {
            if (!prev.attackA) {
              input.noUpJump = true;
              if (r < 0.36) {
                input.attackA = true; // Mic Punch 1 -> Gatling
              } else if (r < 0.62) {
                input.down = true;
                input.attackA = true; // Whip Trip 1 -> Gatling
              } else if (r < 0.8) {
                input[towards] = true;
                input.attackA = true; // Mic Throw 1 -> Gatling
              } else {
                input.up = true;
                input.attackA = true; // Arc Whip 1 -> Gatling launch
              }
            }
          } else if (isCharlotte) {
            if (r < 0.34 && !prev.attackA) {
              input.noUpJump = true;
              input.attackA = true; // Twin Slash 1 -> Gatling
            } else if (r < 0.58 && !prev.attackA) {
              input.down = true;
              input.noUpJump = true;
              input.attackA = true; // Slide Sweep 1 -> Gatling
            } else if (r < 0.76 && !prev.attackA) {
              input[towards] = true;
              input.noUpJump = true;
              input.attackA = true; // Crescent Sweep 1 -> Gatling
            } else if (r < 0.88 && !prev.attackA) {
              input.up = true;
              input.noUpJump = true;
              input.attackA = true; // Pirouette Rise 1 -> Gatling
            } else if (canUsePierce && !prev.special) {
              input.special = true; // Double Estoc Brise-Garde
            } else if (!prev.attackA) {
              input.noUpJump = true;
              input.attackA = true;
            }
          } else if (isYu) {
            if (!prev.attackA) {
              input.noUpJump = true;
              if (r < 0.4) {
                input.attackA = true; // Flèche simple à bout portant
              } else if (r < 0.76) {
                input[towards] = true;
                input.attackA = true; // Chaîne corps à corps à l'arc
              } else {
                input.up = true;
                input.attackA = true; // Pluie de flèches
              }
            }
          } else if (isAaren) {
            if (!prev.attackA) {
              input.noUpJump = true;
              if (r < 0.36) {
                input.attackA = true; // Griffes / Koglog Neutre
              } else if (r < 0.64) {
                input.down = true;
                input.attackA = true; // Vrille Basse / Onde Suppressive (slow!)
              } else if (r < 0.84) {
                input[towards] = true;
                input.attackA = true; // Fouet d'Ombre / Charge d'Ombre
              } else {
                input.up = true;
                input.attackA = true; // Crocs Ascendants
              }
            }
          } else {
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
              input.special = true; // Shoryuken
            }
          }
          this.cooldown = this.difficulty === 'hard' ? 10 : 18;
          return input;
        }

        // Mi-distance (120 - 260px) — zone forte de Sonya et Charlotte
        if (
          dist >= 120 &&
          dist < 260 &&
          Math.random() < effAggression * (isSonya || isCharlotte ? 0.82 : 0.65)
        ) {
          const r = Math.random();
          if (isSonya) {
            const hasOwnCloud = (engine.pinkClouds || []).some(
              (c) => c.ownerId === self.id
            );
            if (dist < 175 && r < 0.26 && !prev.special) {
              input[towards] = true;
              input.special = true; // Vocal Wave 3 hits
            } else if (r < 0.54 && !prev.attackA) {
              input[towards] = true;
              input.attackA = true; // Mic Throw 1 longue portee -> Gatling
              input.noUpJump = true;
            } else if (r < 0.72 && !prev.special) {
              input.special = true; // Heart Lasso (pull)
            } else if (r < 0.86 && !prev.attackA) {
              input.down = true;
              input.attackA = true; // Whip Trip 1 -> Gatling
              input.noUpJump = true;
            } else if (!hasOwnCloud && dist >= 175 && !prev.special) {
              input.down = true;
              input.special = true; // Pink Mist Cloud 5s
            } else if (!prev.attackA) {
              input[towards] = true;
              input.attackA = true;
              input.noUpJump = true;
            }
          } else if (isCharlotte) {
            if (dist < 175 && r < 0.34 && !prev.attackA) {
              input[towards] = true;
              input.attackA = true; // Crescent Sweep 1 -> Gatling
              input.noUpJump = true;
            } else if (dist < 165 && r < 0.52 && !prev.attackA) {
              input.down = true;
              input.attackA = true; // Slide Sweep 1 -> Gatling
              input.noUpJump = true;
            } else if (!hasBoomerang && r < 0.74 && !prev.special) {
              input[towards] = true;
              input.special = true; // Boomerang zoning
            } else if (!hasSkyBlade && r < 0.9 && !prev.special) {
              input.up = true;
              input.noUpJump = true;
              input.special = true; // Lame Celeste
            } else if (dist < 180 && canUsePierce && !prev.special) {
              input.special = true; // Double Estoc Brise-Garde
            } else if (!prev.attackA) {
              input[towards] = true;
              input.attackA = true;
              input.noUpJump = true;
            }
          } else if (isYu) {
            if (!prev.attackA) {
              input.noUpJump = true;
              if (r < 0.55) {
                input[towards] = true;
                input.attackA = true; // Chaîne corps à corps à l'arc
              } else if (r < 0.8) {
                input.attackA = true; // Flèche simple
              } else {
                input.up = true;
                input.attackA = true; // Pluie de flèches
              }
            }
          } else if (isAaren) {
            if (dist < 185 && !prev.attackA) {
              input.noUpJump = true;
              if (r < 0.56) {
                input[towards] = true;
                input.attackA = true; // Masse d'encre allongee / Charge Koglog
              } else if (r < 0.84) {
                input.down = true;
                input.attackA = true; // Flaque balayeuse (slow!)
              } else {
                input.attackA = true;
              }
            } else if (!engine.hasActiveProjectile(self.id) && !prev.special && r < 0.45) {
              input.special = true; // Crachat visqueux (Neutre Special)
            } else if (!prev.special && r < 0.78) {
              input[towards] = true;
              input.special = true; // Avance sous Bouclier en arc de cercle (Cote Special)
            } else {
              input[towards] = true;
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
          this.cooldown = isSonya || isCharlotte || isAaren ? 18 : 24;
          return input;
        }

        // Longue distance (>= 260px)
        if (dist >= 260 && Math.random() < p.fireballChance) {
          if (isSonya) {
            const hasOwnCloud = (engine.pinkClouds || []).some(
              (c) => c.ownerId === self.id
            );
            if (!hasOwnCloud && !prev.special && Math.random() < 0.55) {
              input.down = true;
              input.special = true; // Poser un Nuage Rose a distance sure
              this.cooldown = 36;
              return input;
            }
          } else if (isCharlotte && !prev.special) {
            if (!hasBoomerang && Math.random() < 0.58) {
              input[towards] = true;
              input.special = true; // Boomerang longue portee
              this.cooldown = 28;
              return input;
            }
            if (!hasSkyBlade) {
              input.up = true;
              input.noUpJump = true;
              input.special = true; // Lame Celeste homing
              this.cooldown = 30;
              return input;
            }
          } else if (isYu && !prev.attackA) {
            input.noUpJump = true;
            input.attackA = true; // Flèche simple de zoning
            this.cooldown = 26;
            return input;
          } else if (isAaren && !engine.hasActiveProjectile(self.id) && !prev.special) {
            input.special = true; // Crachat visqueux zoning (slow)
            this.cooldown = 28;
            return input;
          } else if (!engine.hasActiveProjectile(self.id) && !prev.special) {
            input.special = true; // Hadouken zoning
            this.cooldown = 32;
            return input;
          }
        }
      }

      return input;
    }

    // =======================================================================
    // Yù (Artemis · The Huntress) : roue crantée des 4 masques + 16 Spéciaux
    // =======================================================================

    /**
     * Pilote la roue crantée du Normal Bas en deux temps :
     *   1) Bas + attaque (le personnage ouvre la roue),
     *   2) relâchement puis appui sur la direction du masque voulu.
     * Renvoie null quand aucun plan n'est en cours.
     */
    _yuMaskWheelInput(self, prev) {
      const dirs = ['up', 'right', 'down', 'left']; // index de masque -> direction
      const plan = this.yuMaskPlan;
      if (!plan) return null;

      if (self.state === STATE.MASK_WHEEL) {
        if (plan.phase === 'open') {
          plan.phase = 'pick';
          return emptyInput(); // relâche Bas pour que la visée soit un appui net
        }
        const input = emptyInput();
        input[dirs[plan.index]] = true;
        input.noUpJump = true;
        this.yuMaskPlan = null;
        return input;
      }

      if (plan.phase === 'pick') {
        // La roue s'est refermée sans succès (masque brisé / délai écoulé)
        this.yuMaskPlan = null;
        return null;
      }

      if (prev.attackA) return emptyInput(); // on attend le relâchement de la touche
      const input = emptyInput();
      input.down = true;
      input.attackA = true;
      input.noUpJump = true;
      return input;
    }

    /** Choisit le masque le plus utile selon la distance (les masques brisés sont exclus). */
    _yuPickMask(self, dist) {
      const broken = self.yuMaskBroken || [false, false, false, false];
      const available = [0, 1, 2, 3].filter((i) => !broken[i]);
      if (!available.length) return -1;
      const preference = dist < 140 ? [0, 3, 1, 2] : dist < 300 ? [1, 3, 2, 0] : [2, 0, 3, 1];
      for (const index of preference) {
        if (available.indexOf(index) >= 0) return index;
      }
      return available[0];
    }

    /** Spécial du masque porté, choisi selon la distance, la garde et l'état adverse. */
    _yuPickSpecial(self, opp, dist, prev, heavyReady) {
      if (prev.special) return null;
      const special = (dir) => {
        const input = emptyInput();
        input.special = true;
        input.noUpJump = true;
        if (dir) input[dir] = true;
        return input;
      };
      const oppAir = !opp.grounded;
      const oppGuarding =
        opp.state === STATE.BLOCKSTUN ||
        opp.state === STATE.WALK_BACK ||
        opp.state === STATE.CROUCH;
      const rand = Math.random();

      switch (self.yuMask) {
        case 0: // Ours : lourd, courte portée, gros recul (flèche lourde rechargeable)
          if (oppAir && dist < 240) return special('up'); // anti-air qui plaque au sol
          if (heavyReady && dist >= 170) return special(); // grosse flèche lourde
          if (dist < 150) return rand < 0.5 ? special('side') : special('down'); // brise-élan / launcher
          return heavyReady ? special() : dist < 210 ? special('side') : null;
        case 1: // Loup : fin, très rapide, perce-garde
          if (oppAir && dist < 220) return special('up'); // anti-air quasi instantané
          if (oppGuarding && dist < 320) return special('down'); // perce-bouclier
          if (dist < 120) return rand < 0.5 ? special('side') : special(); // bond + tir
          return special(); // double tir rapide
        case 2: // Aigle : tête chercheuse, contrôle des sauts
          if (oppAir) return special('up'); // tir sauté en piqué
          if (oppGuarding && dist > 140) return special('down'); // cloche par-dessus la garde
          if (dist > 240) return rand < 0.55 ? special('side') : special(); // volée chercheuse
          return special('side');
        case 3: // Renard : vitesse, illusions, mix-up, stun
          if (oppAir) return special('up'); // double fantomatique + stun
          if (dist < 150) return rand < 0.5 ? special('side') : special('down'); // feinte / leurre
          if (dist > 250) return rand < 0.5 ? special() : special('down'); // mirage / leurre
          return special('up'); // illusion qui tire en rafale
        default:
          return null;
      }
    }

    _pickSonyaGatlingPlan(move, dist, self, opp, p) {
      if (Math.random() > p.gatlingChance) return 'none';

      // Si l'adversaire est en l'air ou frappe par Arc Whip -> chaine Up 1 -> Up 2 -> Up 3 (launch)
      if (!opp.grounded || move.normalDir === 'up') {
        return 'launch';
      }

      // Si Sonya a 100% de jauge et peut convertir en Super -> cancel rapide ou complet
      if (self.meter >= 100 && dist < 200 && Math.random() < p.superChance) {
        return Math.random() < 0.5 ? 'early_cancel' : 'special_finish';
      }

      const r = Math.random();
      if (r < 0.42) return 'knockdown'; // Neutral/Side 1 -> Side 2 -> Down 3 (Whip Takedown)
      if (r < 0.72) return 'special_finish'; // Neutral 1 -> Side 2 -> Side 3 -> Vocal Wave / Lasso
      return 'launch'; // -> Up 2 -> Up 3
    }

    _nextSonyaGatlingDir(plan, currentChain, dist, opp) {
      if (plan === 'launch') {
        return 'up';
      }
      if (plan === 'knockdown') {
        if (currentChain === 1) return dist > 80 ? 'side' : 'neutral';
        return 'down'; // Coup 3 : Whip Takedown knockdown
      }
      if (plan === 'special_finish') {
        if (currentChain === 1) return 'side';
        return dist < 95 && opp.grounded ? 'neutral' : 'side';
      }
      if (plan === 'early_cancel') {
        return 'side';
      }
      return 'neutral';
    }

    _pickCharlotteGatlingPlan(move, dist, self, opp, p) {
      if (Math.random() > p.gatlingChance) return 'none';

      if (!opp.grounded || move.normalDir === 'up') {
        return 'launch';
      }

      if (self.meter >= 100 && self.doubleTimer <= 0 && dist < 210 && Math.random() < p.superChance) {
        return Math.random() < 0.5 ? 'early_cancel' : 'special_finish';
      }

      const r = Math.random();
      if (r < 0.38) return 'knockdown'; // Neutral/Side 1 -> Side 2 -> Down 3 (Slide Finale)
      if (r < 0.72) return 'special_finish'; // Neutral 1 -> Side 2 -> Side 3 -> Boomerang / Estoc
      return 'launch'; // -> Pirouette 2 -> Pirouette 3
    }

    _nextCharlotteGatlingDir(plan, currentChain, dist, opp) {
      if (plan === 'launch') {
        return 'up';
      }
      if (plan === 'knockdown') {
        if (currentChain === 1) return dist > 85 ? 'side' : 'neutral';
        return 'down';
      }
      if (plan === 'special_finish') {
        if (currentChain === 1) return 'side';
        return dist < 95 && opp.grounded ? 'neutral' : 'side';
      }
      if (plan === 'early_cancel') {
        return 'side';
      }
      return 'neutral';
    }

    _pickAarenGatlingPlan(move, dist, self, opp, p) {
      if (Math.random() > p.gatlingChance) return 'none';

      if (!opp.grounded || move.normalDir === 'up') {
        return 'launch';
      }
      if (self.meter >= 100 && (self.aarenKoglogTimer || 0) <= 0 && dist < 200 && Math.random() < p.superChance) {
        return 'early_cancel';
      }
      const r = Math.random();
      if (r < 0.45) return 'slow'; // -> Vrille Basse 3 (Etreinte d'Ombre slowFrames)
      if (r < 0.78) return 'reach'; // -> Fouet / Projection d'Ombre
      return 'launch'; // -> Crocs Ascendants
    }

    _nextAarenGatlingDir(plan, currentChain, dist, opp) {
      if (plan === 'launch') return 'up';
      if (plan === 'slow') {
        if (currentChain === 1) return dist > 85 ? 'side' : 'neutral';
        return 'down';
      }
      if (plan === 'reach') {
        if (currentChain === 1) return dist < 80 && opp.grounded ? 'neutral' : 'side';
        return 'side';
      }
      if (plan === 'early_cancel') return 'side';
      return 'neutral';
    }

    _buildWhiffPunish(input, isSonya, isCharlotte, dist, towards, self, engine, p, prev, isAaren = false) {
      if (isSonya) {
        if (self.meter >= 100 && dist < 240 && !prev.super && Math.random() < p.superChance) {
          input.super = true;
          this.cooldown = 34;
          return input;
        }
        if (dist < 95 && !prev.attackA) {
          input.attackA = true; // Mic Punch 1 -> combo Gatling complet
          input.noUpJump = true;
          this.cooldown = 12;
          return input;
        }
        if (dist < 168) {
          if (Math.random() < 0.55 && !prev.attackA) {
            input[towards] = true;
            input.attackA = true; // Mic Throw 1 whiff punish
            input.noUpJump = true;
          } else if (!prev.special) {
            input[towards] = true;
            input.special = true; // Vocal Wave 3 hits
          }
          this.cooldown = 18;
          return input;
        }
        if (dist < 210 && !prev.special) {
          input.special = true; // Heart Lasso longue portee
          this.cooldown = 22;
          return input;
        }
      } else if (isCharlotte) {
        const hasBoomerang =
          typeof engine.hasActiveProjectileKind === 'function' &&
          engine.hasActiveProjectileKind(self.id, 'blade_boomerang');
        const hasSkyBlade =
          typeof engine.hasActiveProjectileKind === 'function' &&
          engine.hasActiveProjectileKind(self.id, 'blade_homing');
        const canUsePierce =
          self.doubleTimer > 0 ||
          !(
            typeof engine.hasActiveBladeProjectile === 'function' &&
            engine.hasActiveBladeProjectile(self.id)
          );

        if (
          self.meter >= 100 &&
          self.doubleTimer <= 0 &&
          dist < 250 &&
          !prev.super &&
          Math.random() < p.superChance
        ) {
          input.super = true;
          this.cooldown = 34;
          return input;
        }
        if (dist < 102 && !prev.attackA) {
          input.attackA = true; // Twin Slash 1 -> Gatling
          input.noUpJump = true;
          this.cooldown = 12;
          return input;
        }
        if (dist < 170) {
          if (Math.random() < 0.65 && !prev.attackA) {
            input[towards] = true;
            input.attackA = true; // Crescent Sweep 1 whiff punish
            input.noUpJump = true;
          } else if (canUsePierce && !prev.special) {
            input.special = true; // Double Estoc Lourd punish
          }
          this.cooldown = 18;
          return input;
        }
        if (dist < 310 && !prev.special) {
          if (!hasBoomerang) {
            input[towards] = true;
            input.special = true; // Boomerang punish
            this.cooldown = 24;
            return input;
          }
          if (!hasSkyBlade) {
            input.up = true;
            input.noUpJump = true;
            input.special = true; // Lame Celeste punish
            this.cooldown = 26;
            return input;
          }
        }
      } else if (isAaren) {
        if (self.meter >= 100 && (self.aarenKoglogTimer || 0) <= 0 && dist < 210 && !prev.super && Math.random() < p.superChance) {
          input.super = true;
          this.cooldown = 34;
          return input;
        }
        if (dist < 102 && !prev.attackA) {
          input.attackA = true; // Griffes de Bimi 1 -> Gatling
          input.noUpJump = true;
          this.cooldown = 12;
          return input;
        }
        if (dist < 185 && !prev.attackA) {
          input[towards] = true;
          input.attackA = true; // Fouet d'Ombre whiff punish
          input.noUpJump = true;
          this.cooldown = 16;
          return input;
        }
      } else {
        if (self.meter >= 100 && dist < 480 && !prev.super && Math.random() < p.superChance) {
          input.super = true;
          this.cooldown = 34;
          return input;
        }
        if (dist < 105 && !prev.heavy) {
          input.heavy = true; // Direct Lourd whiff punish
          this.cooldown = 16;
          return input;
        }
        if (dist < 165) {
          if (Math.random() < 0.6 && !prev.heavy) {
            input.down = true;
            input.heavy = true; // Balayette knockdown
          } else if (isAaren) {
            // Crocs Ascendants (Normal Haut anti-air -> Gatling)
            if (!prev.attackA) {
              input.up = true;
              input.noUpJump = true;
              input.attackA = true;
              this.cooldown = 14;
              return input;
            }
          } else if (!prev.special) {
            input.down = true;
            input.special = true; // Tatsumaki
          }
          this.cooldown = 20;
          return input;
        }
        if (dist < 320 && !engine.hasActiveProjectile(self.id) && !prev.special) {
          input.special = true; // Hadouken
          this.cooldown = 26;
          return input;
        }
      }
      return input;
    }

    _pickIntent(dist, self, opp, selfInPinkCloud = false) {
      const r = Math.random();
      if (opp.state === STATE.KNOCKDOWN) {
        // Pression a la relevee (okizeme)
        this.intent = dist > 105 ? 'approach' : 'neutral';
        this.intentFrames = 14;
        return;
      }

      if (selfInPinkCloud) {
        // Depuis son Nuage Rose, Sonya avance pour imposer son mixup
        this.intent = dist > 130 ? 'approach' : r < 0.5 ? 'neutral' : 'approach';
        this.intentFrames = 12;
        return;
      }

      if (dist > 280) {
        if (r < 0.68) this.intent = 'approach';
        else if (r < 0.85) this.intent = 'jump_in';
        else this.intent = 'neutral';
        this.intentFrames = 22;
      } else if (dist > 130) {
        if (r < 0.48) this.intent = 'approach';
        else if (r < 0.66) this.intent = 'retreat';
        else if (r < 0.82) this.intent = 'jump_in';
        else this.intent = 'neutral';
        this.intentFrames = 16;
      } else {
        if (r < 0.32) this.intent = 'retreat';
        else if (r < 0.52) this.intent = 'crouch_guard';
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
