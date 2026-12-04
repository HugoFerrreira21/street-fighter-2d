import {
  GATLING_MAX_CHAIN,
  GROUND_Y,
  PHASE,
  STAGE_LEFT,
  STAGE_RIGHT,
  STATE,
  YU_HEAVY_ARROW_RECHARGE_FRAMES,
} from './constants';
import { emptyInput, type FightEngine } from './engine';
import type { AIDifficulty, InputState, MoveDef, NormalDir, PlayerSlot } from './types';
import type { CharlotteExtraState } from '../characters/charlotte/logic';
import type { YuExtraState } from '../characters/yu/logic';
import type { AarenExtraState } from '../characters/aaren/logic';

export interface AIDifficultyProfile {
  reactionEvery: number;
  blockChance: number;
  antiAirChance: number;
  aggression: number;
  fireballChance: number;
  cancelChance: number;
  gatlingChance: number;
  superChance: number;
  rollChance: number;
  airDodgeChance: number;
  cornerEscapeChance: number;
  whiffPunishChance: number;
  cloudMixupChance: number;
  counterChance: number;
}

const DIFFICULTY_PROFILES: Record<AIDifficulty, AIDifficultyProfile> = {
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

function setDodge(input: InputState): void {
  input.dodge = true;
  input.shield = true;
}

type DirectionKey = 'left' | 'right' | 'up' | 'down';

export class FighterAI {
  fighterId: PlayerSlot;
  difficulty: AIDifficulty = 'normal';
  profile: AIDifficultyProfile = DIFFICULTY_PROFILES.normal;
  intent: string = 'neutral';
  intentFrames = 0;
  blockFrames = 0;
  blockLow = false;
  cooldown = 0;
  gatlingPlan: string | null = null;
  yuMaskPlan: { index: number; phase: 'open' | 'pick' } | null = null;

  private _rngState: number;

  constructor(fighterId: PlayerSlot = 'p2', difficulty: AIDifficulty | string = 'normal', seed?: number) {
    this.fighterId = fighterId;
    this.setDifficulty(difficulty);
    const diffSeed = this.difficulty === 'hard' ? 3 : this.difficulty === 'easy' ? 1 : 2;
    this._rngState =
      (seed !== undefined
        ? seed
        : (fighterId === 'p1' ? 0x9e3779b1 : 0x85ebca6b) ^ (diffSeed * 0x27d4eb2d)) >>> 0 || 1;
  }

  /** Deterministic Mulberry32 PRNG in [0, 1) — zero Math.random usage */
  private _rand(): number {
    let t = (this._rngState = (this._rngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  setDifficulty(level: string): void {
    const key: AIDifficulty =
      level === 'easy' || level === 'normal' || level === 'hard' ? level : 'normal';
    this.difficulty = key;
    this.profile = DIFFICULTY_PROFILES[key];
  }

  getInput(engine: FightEngine | null): InputState {
    const input = emptyInput();
    if (!engine || engine.phase !== PHASE.FIGHT) return input;

    const self = this.fighterId === 'p1' ? engine.p1 : engine.p2;
    const opp = this.fighterId === 'p1' ? engine.p2 : engine.p1;
    const p = this.profile;

    const dx = opp.x - self.x;
    const dist = Math.abs(dx);
    const towards: 'left' | 'right' = self.facing === 1 ? 'right' : 'left';
    const away: 'left' | 'right' = self.facing === 1 ? 'left' : 'right';

    const isSonya = self.charId === 'sonya';
    const isCharlotte = self.charId === 'charlotte';
    const isYu = self.charId === 'yu';
    const isAaren = self.charId === 'aaren';

    const charExtra = isCharlotte ? (self.extra as unknown as CharlotteExtraState) : null;
    const yuExtra = isYu ? (self.extra as unknown as YuExtraState) : null;
    const aarenExtra = isAaren ? (self.extra as unknown as AarenExtraState) : null;

    const doubleTimer = charExtra?.doubleTimer ?? 0;
    const yuHeavyReady =
      isYu && (yuExtra?.yuHeavyCharge ?? 0) >= (YU_HEAVY_ARROW_RECHARGE_FRAMES || 540);
    const hasBoomerang =
      isCharlotte && engine.hasActiveProjectileKind(self.id, 'blade_boomerang');
    const hasSkyBlade =
      isCharlotte && engine.hasActiveProjectileKind(self.id, 'blade_homing');
    const canUsePierce =
      isCharlotte && (doubleTimer > 0 || !engine.hasActiveBladeProjectile(self.id));
    const prev = self.prevInput || emptyInput();

    const inLeftCorner = self.x < STAGE_LEFT + 140;
    const inRightCorner = self.x > STAGE_RIGHT - 140;
    const isCornered = inLeftCorner || inRightCorner;
    const toCenter: 'left' | 'right' = inLeftCorner ? 'right' : 'left';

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

    // 0. Invisibilite totale (Nuage Rose)
    const oppHidden = engine.isFighterInPinkCloud(opp);
    if (oppHidden) {
      if (this.intentFrames > 0) {
        this.intentFrames--;
      } else {
        const r = this._rand();
        this.intent = r < 0.35 ? 'hesitate_guard' : r < 0.65 ? 'retreat' : 'neutral';
        this.intentFrames = 18;
      }
      if (this.intent === 'hesitate_guard' || this.intent === 'retreat') {
        input[away] = true;
      } else if (this.cooldown === 0 && engine.frame % 36 === 0 && this._rand() < 0.25) {
        input.light = true;
        this.cooldown = 30;
      }
      return input;
    }

    // 1. Enchainements Gatling & Cancels 2-in-1 sur coup connecte
    if (self.state === STATE.ATTACK && self.currentMove && self.moveConnected && self.grounded) {
      const m = self.currentMove;

      if (isSonya && m.category === 'normal') {
        const chain = self.gatlingChain || 1;
        if (
          m.cancelable &&
          (chain >= GATLING_MAX_CHAIN || (chain === 2 && this.gatlingPlan === 'early_cancel'))
        ) {
          if (self.meter >= 100 && dist < 235 && !prev.super && this._rand() < p.superChance) {
            input.super = true;
            this.gatlingPlan = null;
            return input;
          }
          if (!prev.special && this._rand() < p.cancelChance) {
            if (dist < 175 && this._rand() < 0.65) {
              input[towards] = true;
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
            if (dist < 205) {
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
          }
        }

        if (chain > 0 && chain < GATLING_MAX_CHAIN) {
          if (this.gatlingPlan === null) {
            this.gatlingPlan = this._pickSonyaGatlingPlan(m, dist, self.meter, opp.grounded, p);
          }
          if (this.gatlingPlan && this.gatlingPlan !== 'none') {
            if (prev.attackA) {
              input.noUpJump = true;
              return input;
            }
            const nextDir = this._nextSonyaGatlingDir(this.gatlingPlan, chain, dist, opp.grounded);
            input.attackA = true;
            input.noUpJump = true;
            if (nextDir === 'side') input[towards] = true;
            else if (nextDir === 'down') input.down = true;
            else if (nextDir === 'up') input.up = true;
            return input;
          }
        }
      }

      if (isCharlotte && m.category === 'normal') {
        const chain = self.gatlingChain || 1;
        if (
          m.cancelable &&
          (chain >= GATLING_MAX_CHAIN || (chain === 2 && this.gatlingPlan === 'early_cancel'))
        ) {
          if (
            self.meter >= 100 &&
            doubleTimer <= 0 &&
            dist < 250 &&
            !prev.super &&
            this._rand() < p.superChance
          ) {
            input.super = true;
            this.gatlingPlan = null;
            return input;
          }
          if (!prev.special && this._rand() < p.cancelChance) {
            if (
              opp.state === STATE.BLOCKSTUN &&
              dist < 175 &&
              canUsePierce &&
              this._rand() < 0.7
            ) {
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
            if (!hasBoomerang && this._rand() < 0.62) {
              input[towards] = true;
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
            if (!hasSkyBlade) {
              input.up = true;
              input.noUpJump = true;
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
          }
        }

        if (chain > 0 && chain < GATLING_MAX_CHAIN) {
          if (this.gatlingPlan === null) {
            this.gatlingPlan = this._pickCharlotteGatlingPlan(
              m,
              dist,
              self.meter,
              doubleTimer,
              opp.grounded,
              p
            );
          }
          if (this.gatlingPlan && this.gatlingPlan !== 'none') {
            if (prev.attackA) {
              input.noUpJump = true;
              return input;
            }
            const nextDir = this._nextCharlotteGatlingDir(
              this.gatlingPlan,
              chain,
              dist,
              opp.grounded
            );
            input.attackA = true;
            input.noUpJump = true;
            if (nextDir === 'side') input[towards] = true;
            else if (nextDir === 'down') input.down = true;
            else if (nextDir === 'up') input.up = true;
            return input;
          }
        }
      }

      if (isAaren && m.category === 'normal') {
        const chain = self.gatlingChain || 1;
        const inKoglog = (aarenExtra?.aarenKoglogTimer ?? 0) > 0;

        if (
          m.cancelable &&
          (inKoglog ||
            chain >= GATLING_MAX_CHAIN ||
            (chain === 2 && this.gatlingPlan === 'early_cancel'))
        ) {
          if (
            self.meter >= 100 &&
            !inKoglog &&
            dist < 210 &&
            !prev.super &&
            this._rand() < p.superChance
          ) {
            input.super = true;
            this.gatlingPlan = null;
            return input;
          }
          if (!inKoglog && !prev.special && this._rand() < p.cancelChance) {
            if (!engine.hasActiveProjectile(self.id) && dist >= 85 && this._rand() < 0.45) {
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
            if (dist >= 90 && this._rand() < 0.45) {
              input[towards] = true;
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
            if (this._rand() < 0.4) {
              input.up = true;
              input.noUpJump = true;
              input.special = true;
              this.gatlingPlan = null;
              return input;
            }
          }
        }

        if (!inKoglog && chain > 0 && chain < GATLING_MAX_CHAIN) {
          if (this.gatlingPlan === null) {
            this.gatlingPlan = this._pickAarenGatlingPlan(
              m,
              dist,
              self.meter,
              aarenExtra?.aarenKoglogTimer ?? 0,
              opp.grounded,
              p
            );
          }
          if (this.gatlingPlan && this.gatlingPlan !== 'none') {
            if (prev.attackA) {
              input.noUpJump = true;
              return input;
            }
            const nextDir = this._nextAarenGatlingDir(this.gatlingPlan, chain, dist, opp.grounded);
            input.attackA = true;
            input.noUpJump = true;
            if (nextDir === 'side') input[towards] = true;
            else if (nextDir === 'down') input.down = true;
            else if (nextDir === 'up') input.up = true;
            return input;
          }
        }
      }

      if (isYu && m.category === 'normal' && m.cancelable && this._rand() < p.cancelChance) {
        if (self.meter >= 100 && !prev.super && this._rand() < p.superChance) {
          input.super = true;
          return input;
        }
      }
    }

    // 2. Maintien de la garde classique
    const oppAttacking = Boolean(opp.state === STATE.ATTACK && opp.currentMove);
    if (this.blockFrames > 0) {
      this.blockFrames--;
      if (this.difficulty === 'hard' && oppAttacking && opp.currentMove) {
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

    // 4. Defense aerienne
    if (!self.grounded && self.state === STATE.JUMP) {
      const oppThreatAir =
        (oppAttacking && dist < 165) ||
        (incomingProj && Math.abs(incomingProj.x - self.x) < 130) ||
        (isCornered && self.vy > 1.5 && dist < 140);

      if (oppThreatAir) {
        if (
          isSonya &&
          isCornered &&
          !self.airSpecialUpUsed &&
          !prev.special &&
          this._rand() < p.cornerEscapeChance
        ) {
          input.up = true;
          input[toCenter] = true;
          input.special = true;
          this.cooldown = 22;
          return input;
        }

        if (
          !self.airDodgeUsed &&
          !prev.dodge &&
          !prev.shield &&
          engine.frame % Math.max(2, p.reactionEvery) === 0 &&
          this._rand() < p.airDodgeChance
        ) {
          setDodge(input);
          input[isCornered ? toCenter : away] = true;
          if (self.y < GROUND_Y - 80) input.down = true;
          return input;
        }
      }

      if (
        isCharlotte &&
        !self.airSpecialUpUsed &&
        !hasSkyBlade &&
        !prev.special &&
        dist > 115 &&
        dist < 340 &&
        self.vy < 4 &&
        engine.frame % p.reactionEvery === 0 &&
        this._rand() < p.fireballChance
      ) {
        input.up = true;
        input.special = true;
        this.cooldown = 20;
        return input;
      }

      if (self.vy > 0 && dist < 145 && !prev.heavy && !prev.attackA) {
        input.attackA = true;
        input[towards] = true;
        return input;
      }
    }

    // 5. Reaction aux projectiles au sol
    if (incomingProj && isFreeGround) {
      const projDist = Math.abs(incomingProj.x - self.x);
      if (
        isCharlotte &&
        !incomingProj.isSuper &&
        projDist < 130 &&
        !prev.special &&
        this.cooldown === 0 &&
        this._rand() < p.counterChance
      ) {
        input.down = true;
        input.special = true;
        this.cooldown = 16;
        return input;
      }
      if (projDist < 145 && !prev.dodge && !prev.shield && this._rand() < p.rollChance) {
        setDodge(input);
        input[towards] = true;
        this.cooldown = 16;
        return input;
      }
      if (projDist > 105 && this._rand() < 0.24) {
        input.up = true;
        input.jump = true;
        input[towards] = true;
        return input;
      }
      if (this._rand() < p.blockChance) {
        this.blockFrames = 14;
        this.blockLow = false;
        input[away] = true;
        return input;
      }
    }

    // 6. Corner escape
    const oppPressing = oppAttacking || opp.state === STATE.WALK_FWD || dist < 125;
    if (
      isCornered &&
      isFreeGround &&
      dist < 190 &&
      oppPressing &&
      this.cooldown === 0 &&
      engine.frame % p.reactionEvery === 0
    ) {
      if (isSonya && !prev.special && this._rand() < p.cornerEscapeChance) {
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
        this._rand() < p.cornerEscapeChance
      ) {
        input.up = true;
        input.noUpJump = true;
        input.special = true;
        this.cooldown = 30;
        return input;
      }
      if (dist < 145 && !prev.dodge && !prev.shield && this._rand() < p.rollChance) {
        setDodge(input);
        input[toCenter] = true;
        this.cooldown = 24;
        return input;
      }
    }

    // 7. Whiff Punishing
    const oppMove = opp.currentMove;
    const oppStartup = oppMove?.startup ?? 0;
    const oppActive = oppMove?.active ?? 0;
    const oppRecovery = oppMove?.recovery ?? 0;
    const oppInRecovery = oppAttacking && oppMove && opp.stateFrame >= oppStartup + oppActive;
    const oppRemRecovery = oppInRecovery
      ? oppStartup + oppActive + oppRecovery - opp.stateFrame
      : 0;

    if (
      oppInRecovery &&
      oppRemRecovery >= 5 &&
      isFreeGround &&
      this.cooldown === 0 &&
      dist < 320 &&
      engine.frame % Math.max(1, Math.floor(p.reactionEvery / 2)) === 0 &&
      this._rand() < p.whiffPunishChance
    ) {
      return this._buildWhiffPunish(
        input,
        isSonya,
        isCharlotte,
        dist,
        towards,
        self.id,
        self.meter,
        doubleTimer,
        aarenExtra?.aarenKoglogTimer ?? 0,
        engine,
        p,
        prev,
        isAaren
      );
    }

    // 8. Defensive reaction
    const oppThreatening = oppAttacking && oppMove && opp.stateFrame < oppStartup + oppActive;
    if (
      oppThreatening &&
      oppMove &&
      dist < 185 &&
      isFreeGround &&
      engine.frame % p.reactionEvery === 0
    ) {
      if (
        isCharlotte &&
        dist < 160 &&
        oppMove.category !== 'super' &&
        !prev.special &&
        this.cooldown === 0 &&
        this._rand() < p.counterChance
      ) {
        input.down = true;
        input.special = true;
        this.cooldown = 18;
        return input;
      }
      if (
        isAaren &&
        dist < 155 &&
        oppMove.category !== 'super' &&
        !oppMove.unblockable &&
        !prev.special &&
        this.cooldown === 0 &&
        this._rand() < p.counterChance
      ) {
        input.down = true;
        input.special = true;
        this.cooldown = 20;
        return input;
      }
      if (
        isAaren &&
        dist >= 110 &&
        !oppMove.unblockable &&
        !prev.special &&
        this.cooldown === 0 &&
        this._rand() < p.blockChance * 0.65
      ) {
        input[towards] = true;
        input.special = true;
        this.cooldown = 28;
        return input;
      }
      if (isCornered && dist < 120 && !prev.dodge && !prev.shield && this._rand() < p.rollChance * 0.55) {
        setDodge(input);
        input[toCenter] = true;
        this.cooldown = 20;
        return input;
      }
      if (this._rand() < p.blockChance) {
        this.blockFrames = 16;
        this.blockLow = oppMove.hitLevel === 'low';
        input[away] = true;
        if (this.blockLow) input.down = true;
        return input;
      }
    }

    // 9. Anti-air
    if (!opp.grounded && dist < 140 && isFreeGround && this.cooldown === 0) {
      if (engine.frame % p.reactionEvery === 0 && this._rand() < p.antiAirChance) {
        if (isSonya) {
          if (!prev.attackA) {
            input.up = true;
            input.noUpJump = true;
            input.attackA = true;
            this.cooldown = 14;
            return input;
          }
        } else if (isCharlotte) {
          if (dist < 115 && !prev.attackA && this._rand() < 0.7) {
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
          if (!prev.attackA) {
            input.up = true;
            input.noUpJump = true;
            input.attackA = true;
            this.cooldown = 14;
            return input;
          }
        } else if (!prev.attackA) {
          input.up = true;
          input.noUpJump = true;
          input.attackA = true;
          this.cooldown = 16;
          return input;
        }
      }
    }

    // 10. Punish charmed target
    if (opp.charmStunActive && isFreeGround) {
      if (dist > 88) {
        input[towards] = true;
        return input;
      }
      if (this.cooldown === 0 && !prev.attackA && !prev.heavy) {
        input.attackA = true;
        input.noUpJump = true;
        if (dist > 60) input[towards] = true;
        this.cooldown = 10;
        return input;
      }
    }

    // 11. Sonya Pink Cloud stealth mixup
    const selfInPinkCloud = isSonya && engine.isFighterInPinkCloud(self);
    if (
      selfInPinkCloud &&
      isFreeGround &&
      this.cooldown === 0 &&
      engine.frame % p.reactionEvery === 0 &&
      this._rand() < p.cloudMixupChance
    ) {
      const r = this._rand();
      if (dist < 155 && r < 0.34 && !prev.attackA) {
        input.down = true;
        input.attackA = true;
        input.noUpJump = true;
        this.cooldown = 16;
        return input;
      }
      if (dist < 175 && r < 0.58 && !prev.special) {
        input[towards] = true;
        input.special = true;
        this.cooldown = 22;
        return input;
      }
      if (dist < 210 && r < 0.78 && !prev.special) {
        input.special = true;
        this.cooldown = 24;
        return input;
      }
      if (dist < 200 && r < 0.92 && !prev.special) {
        input.up = true;
        input.noUpJump = true;
        input[towards] = true;
        input.special = true;
        this.cooldown = 28;
        return input;
      }
      input.up = true;
      input.jump = true;
      input[towards] = true;
      this.cooldown = 20;
      return input;
    }

    // 11-ter. Yu mask wheel + 16 specials
    if (isYu && yuExtra) {
      const wheelInput = this._yuMaskWheelInput(self.state, prev);
      if (wheelInput) return wheelInput;

      if (isFreeGround && this.cooldown === 0) {
        if (yuExtra.yuMask < 0 && !prev.attackA && !prev.down) {
          const index = this._yuPickMask(yuExtra, dist);
          if (index >= 0 && this._rand() < 0.72) {
            this.yuMaskPlan = { index, phase: 'open' };
            const open = this._yuMaskWheelInput(self.state, prev);
            if (open) return open;
          }
        }
        if (yuExtra.yuMask >= 0) {
          const special = this._yuPickSpecial(
            yuExtra.yuMask,
            opp.grounded,
            opp.state,
            dist,
            towards,
            prev,
            yuHeavyReady
          );
          if (special) {
            this.cooldown = this.difficulty === 'hard' ? 12 : 20;
            return special;
          }
        }
      }
    }

    // 12. Periodic intent
    if (this.intentFrames > 0) {
      this.intentFrames--;
    } else {
      this._pickIntent(dist, opp.state, selfInPinkCloud);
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

    // 13. Ground offensive actions
    if (isFreeGround && this.cooldown === 0 && engine.frame % p.reactionEvery === 0) {
      const superMaxRange = isSonya ? 230 : isCharlotte ? 320 : isAaren ? 220 : 520;
      const superMinRange = isSonya ? 55 : isCharlotte ? 40 : isAaren ? 25 : 110;
      const duoReady =
        (!isCharlotte || doubleTimer <= 0) &&
        (!isAaren || (aarenExtra?.aarenKoglogTimer ?? 0) <= 0);
      const superProb = isCharlotte || isAaren ? p.superChance * 0.85 : p.superChance * 0.45;

      if (
        self.meter >= 100 &&
        duoReady &&
        !prev.super &&
        dist >= superMinRange &&
        dist <= superMaxRange &&
        this._rand() < superProb
      ) {
        input.super = true;
        this.cooldown = 35;
        return input;
      }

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
        this._rand() < p.aggression * 0.65
      ) {
        input.special = true;
        this.cooldown = 24;
        return input;
      }

      const effAggression =
        isCharlotte && doubleTimer > 0 ? Math.min(0.98, p.aggression * 1.25) : p.aggression;

      if (dist < 120 && this._rand() < effAggression) {
        const r = this._rand();
        if (isSonya) {
          if (!prev.attackA) {
            input.noUpJump = true;
            if (r < 0.36) input.attackA = true;
            else if (r < 0.62) {
              input.down = true;
              input.attackA = true;
            } else if (r < 0.8) {
              input[towards] = true;
              input.attackA = true;
            } else {
              input.up = true;
              input.attackA = true;
            }
          }
        } else if (isCharlotte) {
          if (r < 0.34 && !prev.attackA) {
            input.noUpJump = true;
            input.attackA = true;
          } else if (r < 0.58 && !prev.attackA) {
            input.down = true;
            input.noUpJump = true;
            input.attackA = true;
          } else if (r < 0.76 && !prev.attackA) {
            input[towards] = true;
            input.noUpJump = true;
            input.attackA = true;
          } else if (r < 0.88 && !prev.attackA) {
            input.up = true;
            input.noUpJump = true;
            input.attackA = true;
          } else if (canUsePierce && !prev.special) {
            input.special = true;
          } else if (!prev.attackA) {
            input.noUpJump = true;
            input.attackA = true;
          }
        } else if (isYu) {
          if (!prev.attackA) {
            input.noUpJump = true;
            if (r < 0.4) input.attackA = true;
            else if (r < 0.76) {
              input[towards] = true;
              input.attackA = true;
            } else {
              input.up = true;
              input.attackA = true;
            }
          }
        } else if (isAaren) {
          if (!prev.attackA) {
            input.noUpJump = true;
            if (r < 0.36) input.attackA = true;
            else if (r < 0.64) {
              input.down = true;
              input.attackA = true;
            } else if (r < 0.84) {
              input[towards] = true;
              input.attackA = true;
            } else {
              input.up = true;
              input.attackA = true;
            }
          }
        }
        this.cooldown = this.difficulty === 'hard' ? 10 : 18;
        return input;
      }

      if (dist >= 120 && dist < 260 && this._rand() < effAggression * (isSonya || isCharlotte ? 0.82 : 0.65)) {
        const r = this._rand();
        if (isSonya) {
          const hasOwnCloud = (engine.pinkClouds || []).some((c) => c.ownerId === self.id);
          if (dist < 175 && r < 0.26 && !prev.special) {
            input[towards] = true;
            input.special = true;
          } else if (r < 0.54 && !prev.attackA) {
            input[towards] = true;
            input.attackA = true;
            input.noUpJump = true;
          } else if (r < 0.72 && !prev.special) {
            input.special = true;
          } else if (r < 0.86 && !prev.attackA) {
            input.down = true;
            input.attackA = true;
            input.noUpJump = true;
          } else if (!hasOwnCloud && dist >= 175 && !prev.special) {
            input.down = true;
            input.special = true;
          } else if (!prev.attackA) {
            input[towards] = true;
            input.attackA = true;
            input.noUpJump = true;
          }
        } else if (isCharlotte) {
          if (dist < 175 && r < 0.34 && !prev.attackA) {
            input[towards] = true;
            input.attackA = true;
            input.noUpJump = true;
          } else if (dist < 165 && r < 0.52 && !prev.attackA) {
            input.down = true;
            input.attackA = true;
            input.noUpJump = true;
          } else if (!hasBoomerang && r < 0.74 && !prev.special) {
            input[towards] = true;
            input.special = true;
          } else if (!hasSkyBlade && r < 0.9 && !prev.special) {
            input.up = true;
            input.noUpJump = true;
            input.special = true;
          } else if (dist < 180 && canUsePierce && !prev.special) {
            input.special = true;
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
              input.attackA = true;
            } else if (r < 0.8) {
              input.attackA = true;
            } else {
              input.up = true;
              input.attackA = true;
            }
          }
        } else if (isAaren) {
          if (dist < 185 && !prev.attackA) {
            input.noUpJump = true;
            if (r < 0.56) {
              input[towards] = true;
              input.attackA = true;
            } else if (r < 0.84) {
              input.down = true;
              input.attackA = true;
            } else {
              input.attackA = true;
            }
          } else if (!engine.hasActiveProjectile(self.id) && !prev.special && r < 0.45) {
            input.special = true;
          } else if (!prev.special && r < 0.78) {
            input[towards] = true;
            input.special = true;
          } else {
            input[towards] = true;
          }
        }
        this.cooldown = 18;
        return input;
      }

      if (dist >= 260 && this._rand() < p.fireballChance) {
        if (isSonya) {
          const hasOwnCloud = (engine.pinkClouds || []).some((c) => c.ownerId === self.id);
          if (!hasOwnCloud && !prev.special && this._rand() < 0.55) {
            input.down = true;
            input.special = true;
            this.cooldown = 36;
            return input;
          }
        } else if (isCharlotte && !prev.special) {
          if (!hasBoomerang && this._rand() < 0.58) {
            input[towards] = true;
            input.special = true;
            this.cooldown = 28;
            return input;
          }
          if (!hasSkyBlade) {
            input.up = true;
            input.noUpJump = true;
            input.special = true;
            this.cooldown = 30;
            return input;
          }
        } else if (isYu && !prev.attackA) {
          input.noUpJump = true;
          input.attackA = true;
          this.cooldown = 26;
          return input;
        } else if (isAaren && !engine.hasActiveProjectile(self.id) && !prev.special) {
          input.special = true;
          this.cooldown = 28;
          return input;
        }
      }
    }

    return input;
  }

  private _yuMaskWheelInput(state: string, prev: InputState): InputState | null {
    const dirs: readonly DirectionKey[] = ['up', 'right', 'down', 'left'];
    const plan = this.yuMaskPlan;
    if (!plan) return null;

    if (state === STATE.MASK_WHEEL) {
      if (plan.phase === 'open') {
        plan.phase = 'pick';
        return emptyInput();
      }
      const input = emptyInput();
      const d = dirs[plan.index];
      if (d) input[d] = true;
      input.noUpJump = true;
      this.yuMaskPlan = null;
      return input;
    }

    if (plan.phase === 'pick') {
      this.yuMaskPlan = null;
      return null;
    }

    if (prev.attackA) return emptyInput();
    const input = emptyInput();
    input.down = true;
    input.attackA = true;
    input.noUpJump = true;
    return input;
  }

  private _yuPickMask(yuExtra: YuExtraState, dist: number): number {
    const broken = yuExtra.yuMaskBroken || [false, false, false, false];
    const available = [0, 1, 2, 3].filter((i) => !broken[i]);
    if (!available.length) return -1;
    const preference = dist < 140 ? [0, 3, 1, 2] : dist < 300 ? [1, 3, 2, 0] : [2, 0, 3, 1];
    for (const index of preference) {
      if (available.indexOf(index) >= 0) return index;
    }
    return available[0];
  }

  private _yuPickSpecial(
    mask: number,
    oppGrounded: boolean,
    oppState: string,
    dist: number,
    towards: 'left' | 'right',
    prev: InputState,
    heavyReady: boolean
  ): InputState | null {
    if (prev.special) return null;
    const special = (dir?: NormalDir): InputState => {
      const input = emptyInput();
      input.special = true;
      input.noUpJump = true;
      if (dir === 'up') input.up = true;
      else if (dir === 'down') input.down = true;
      else if (dir === 'side') input[towards] = true;
      return input;
    };
    const oppAir = !oppGrounded;
    const oppGuarding =
      oppState === STATE.BLOCKSTUN ||
      oppState === STATE.WALK_BACK ||
      oppState === STATE.CROUCH;
    const rand = this._rand();

    switch (mask) {
      case 0:
        if (oppAir && dist < 240) return special('up');
        if (heavyReady && dist >= 170) return special();
        if (dist < 150) return rand < 0.5 ? special('side') : special('down');
        return heavyReady ? special() : dist < 210 ? special('side') : null;
      case 1:
        if (oppAir && dist < 220) return special('up');
        if (oppGuarding && dist < 320) return special('down');
        if (dist < 120) return rand < 0.5 ? special('side') : special();
        return special();
      case 2:
        if (oppAir) return special('up');
        if (oppGuarding && dist > 140) return special('down');
        if (dist > 240) return rand < 0.55 ? special('side') : special();
        return special('side');
      case 3:
        if (oppAir) return special('up');
        if (dist < 150) return rand < 0.5 ? special('side') : special('down');
        if (dist > 250) return rand < 0.5 ? special() : special('down');
        return special('up');
      default:
        return null;
    }
  }

  private _pickSonyaGatlingPlan(
    move: MoveDef,
    dist: number,
    meter: number,
    oppGrounded: boolean,
    p: AIDifficultyProfile
  ): string {
    if (this._rand() > p.gatlingChance) return 'none';
    if (!oppGrounded || move.normalDir === 'up') return 'launch';
    if (meter >= 100 && dist < 200 && this._rand() < p.superChance) {
      return this._rand() < 0.5 ? 'early_cancel' : 'special_finish';
    }
    const r = this._rand();
    if (r < 0.42) return 'knockdown';
    if (r < 0.72) return 'special_finish';
    return 'launch';
  }

  private _nextSonyaGatlingDir(
    plan: string,
    currentChain: number,
    dist: number,
    oppGrounded: boolean
  ): NormalDir {
    if (plan === 'launch') return 'up';
    if (plan === 'knockdown') {
      if (currentChain === 1) return dist > 80 ? 'side' : 'neutral';
      return 'down';
    }
    if (plan === 'special_finish') {
      if (currentChain === 1) return 'side';
      return dist < 95 && oppGrounded ? 'neutral' : 'side';
    }
    if (plan === 'early_cancel') return 'side';
    return 'neutral';
  }

  private _pickCharlotteGatlingPlan(
    move: MoveDef,
    dist: number,
    meter: number,
    doubleTimer: number,
    oppGrounded: boolean,
    p: AIDifficultyProfile
  ): string {
    if (this._rand() > p.gatlingChance) return 'none';
    if (!oppGrounded || move.normalDir === 'up') return 'launch';
    if (meter >= 100 && doubleTimer <= 0 && dist < 210 && this._rand() < p.superChance) {
      return this._rand() < 0.5 ? 'early_cancel' : 'special_finish';
    }
    const r = this._rand();
    if (r < 0.38) return 'knockdown';
    if (r < 0.72) return 'special_finish';
    return 'launch';
  }

  private _nextCharlotteGatlingDir(
    plan: string,
    currentChain: number,
    dist: number,
    oppGrounded: boolean
  ): NormalDir {
    if (plan === 'launch') return 'up';
    if (plan === 'knockdown') {
      if (currentChain === 1) return dist > 85 ? 'side' : 'neutral';
      return 'down';
    }
    if (plan === 'special_finish') {
      if (currentChain === 1) return 'side';
      return dist < 95 && oppGrounded ? 'neutral' : 'side';
    }
    if (plan === 'early_cancel') return 'side';
    return 'neutral';
  }

  private _pickAarenGatlingPlan(
    move: MoveDef,
    dist: number,
    meter: number,
    koglogTimer: number,
    oppGrounded: boolean,
    p: AIDifficultyProfile
  ): string {
    if (this._rand() > p.gatlingChance) return 'none';
    if (!oppGrounded || move.normalDir === 'up') return 'launch';
    if (meter >= 100 && koglogTimer <= 0 && dist < 200 && this._rand() < p.superChance) {
      return 'early_cancel';
    }
    const r = this._rand();
    if (r < 0.45) return 'slow';
    if (r < 0.78) return 'reach';
    return 'launch';
  }

  private _nextAarenGatlingDir(
    plan: string,
    currentChain: number,
    dist: number,
    oppGrounded: boolean
  ): NormalDir {
    if (plan === 'launch') return 'up';
    if (plan === 'slow') {
      if (currentChain === 1) return dist > 85 ? 'side' : 'neutral';
      return 'down';
    }
    if (plan === 'reach') {
      if (currentChain === 1) return dist < 80 && oppGrounded ? 'neutral' : 'side';
      return 'side';
    }
    if (plan === 'early_cancel') return 'side';
    return 'neutral';
  }

  private _buildWhiffPunish(
    input: InputState,
    isSonya: boolean,
    isCharlotte: boolean,
    dist: number,
    towards: 'left' | 'right',
    selfId: PlayerSlot,
    selfMeter: number,
    doubleTimer: number,
    koglogTimer: number,
    engine: FightEngine,
    p: AIDifficultyProfile,
    prev: InputState,
    isAaren = false
  ): InputState {
    if (isSonya) {
      if (selfMeter >= 100 && dist < 240 && !prev.super && this._rand() < p.superChance) {
        input.super = true;
        this.cooldown = 34;
        return input;
      }
      if (dist < 95 && !prev.attackA) {
        input.attackA = true;
        input.noUpJump = true;
        this.cooldown = 12;
        return input;
      }
      if (dist < 168) {
        if (this._rand() < 0.55 && !prev.attackA) {
          input[towards] = true;
          input.attackA = true;
          input.noUpJump = true;
        } else if (!prev.special) {
          input[towards] = true;
          input.special = true;
        }
        this.cooldown = 18;
        return input;
      }
      if (dist < 210 && !prev.special) {
        input.special = true;
        this.cooldown = 22;
        return input;
      }
    } else if (isCharlotte) {
      const hasBoomerang = engine.hasActiveProjectileKind(selfId, 'blade_boomerang');
      const hasSkyBlade = engine.hasActiveProjectileKind(selfId, 'blade_homing');
      const canUsePierce = doubleTimer > 0 || !engine.hasActiveBladeProjectile(selfId);

      if (
        selfMeter >= 100 &&
        doubleTimer <= 0 &&
        dist < 250 &&
        !prev.super &&
        this._rand() < p.superChance
      ) {
        input.super = true;
        this.cooldown = 34;
        return input;
      }
      if (dist < 102 && !prev.attackA) {
        input.attackA = true;
        input.noUpJump = true;
        this.cooldown = 12;
        return input;
      }
      if (dist < 170) {
        if (this._rand() < 0.65 && !prev.attackA) {
          input[towards] = true;
          input.attackA = true;
          input.noUpJump = true;
        } else if (canUsePierce && !prev.special) {
          input.special = true;
        }
        this.cooldown = 18;
        return input;
      }
      if (dist < 310 && !prev.special) {
        if (!hasBoomerang) {
          input[towards] = true;
          input.special = true;
          this.cooldown = 24;
          return input;
        }
        if (!hasSkyBlade) {
          input.up = true;
          input.noUpJump = true;
          input.special = true;
          this.cooldown = 26;
          return input;
        }
      }
    } else if (isAaren) {
      if (
        selfMeter >= 100 &&
        koglogTimer <= 0 &&
        dist < 210 &&
        !prev.super &&
        this._rand() < p.superChance
      ) {
        input.super = true;
        this.cooldown = 34;
        return input;
      }
      if (dist < 102 && !prev.attackA) {
        input.attackA = true;
        input.noUpJump = true;
        this.cooldown = 12;
        return input;
      }
      if (dist < 185 && !prev.attackA) {
        input[towards] = true;
        input.attackA = true;
        input.noUpJump = true;
        this.cooldown = 16;
        return input;
      }
    } else if (!prev.attackA) {
      input.noUpJump = true;
      if (dist < 180) input[towards] = true;
      input.attackA = true;
      this.cooldown = 16;
      return input;
    }
    return input;
  }

  private _pickIntent(dist: number, oppState: string, selfInPinkCloud = false): void {
    const r = this._rand();
    if (oppState === STATE.KNOCKDOWN) {
      this.intent = dist > 105 ? 'approach' : 'neutral';
      this.intentFrames = 14;
      return;
    }

    if (selfInPinkCloud) {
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
