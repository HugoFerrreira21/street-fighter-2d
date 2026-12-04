import type { MoveDef } from '../../core/types';
import type { CharacterMeta } from '../types';

export const AAREN_META: CharacterMeta = {
  "id": "aaren",
  "name": "AAREN",
  "title": "Koglog · Shadow Symbiote",
  "subtitle": "Koglog · Shadow Symbiote",
  "archetype": "Symbiote Rushdown",
  "maxHp": 880,
  "walkSpeed": 6.9,
  "backWalkSpeed": 5.5,
  "jumpVel": -18.4,
  "jumpForwardSpeed": 5.7,
  "jumpBackwardSpeed": 4.6,
  "gravity": 0.92,
  "hasNose": true,
  "color": "#a855f7",
  "accent": "#e9d5ff",
  "secondary": "#1e1038",
  "hairColor": "#a68c74",
  "skinColor": "#dec8b2",
  "modelUrl": "./assets/models/Aaren.opt.vrm",
  "portraitUrl": "./assets/sprites/aaren_idle.webp",
  "fxUrls": [
    "./assets/models/aaren_fx.glb"
  ],
  "moveMap": {
    "normal_neutral": [
      "aaren_neutral_1",
      "aaren_neutral_2",
      "aaren_neutral_3"
    ],
    "normal_side": [
      "aaren_side_1",
      "aaren_side_2",
      "aaren_side_3"
    ],
    "normal_up": [
      "aaren_up_1",
      "aaren_up_2",
      "aaren_up_3"
    ],
    "normal_down": [
      "aaren_down_1",
      "aaren_down_2",
      "aaren_down_3"
    ],
    "stand_light": "aaren_neutral_1",
    "stand_heavy": "aaren_side_1",
    "crouch_light": "aaren_down_1",
    "crouch_heavy": "aaren_down_1",
    "jump_light": "aaren_jump_light",
    "jump_heavy": "aaren_jump_heavy",
    "special_neutral": "aaren_special_spit",
    "special_side": "aaren_special_shield",
    "special_down": "aaren_special_counter",
    "special_up": "aaren_special_trampoline",
    "super": "aaren_super_koglog",
    "koglog_neutral": "aaren_koglog_neutral",
    "koglog_side": "aaren_koglog_side",
    "koglog_up": "aaren_koglog_up",
    "koglog_down": "aaren_koglog_down"
  },
  "movesetSummary": [
    "880 PV · Symbiote · Chaîne Gatling 3 coups sur 4 Normaux (Frappe tentaculaire / Masse d’encre allongée / Geyser noir / Flaque balayeuse)",
    "Passif : Bimi attaque en restant lié à Aaren — grande allonge + ralentissement, mais la hurtbox de Bimi reste vulnérable",
    "Clic Droit / E : Crachat visqueux ralentissant (Neutre) · Bouclier en arc de cercle 2 PV (Côté) · Gueule gloutonne (S) · Trampoline visqueux Sol (Z)",
    "Molette / F (100%) : FUSION DE KOGLOG (4,5s : +25% vitesse, normaux Koglog dévastateurs, 12f vulnérabilité en sortie)"
  ]
};

export const AAREN_MOVES: Record<string, MoveDef> = {
  "aaren_neutral_1": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 5,
    "knockdown": false,
    "pushbackHit": 3.5,
    "pushbackBlock": 3.5,
    "meterGainHit": 6,
    "meterGainBlock": 3,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 15,
    "spriteAnim": "attack_light",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 1,
        "spriteIndex": 1
      },
      {
        "fromFrame": 4,
        "spriteIndex": 2
      },
      {
        "fromFrame": 7,
        "spriteIndex": 3
      },
      {
        "fromFrame": 10,
        "spriteIndex": 4
      },
      {
        "fromFrame": 12,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 26,
      "offsetY": -108,
      "width": 72,
      "height": 30
    },
    "id": "aaren_neutral_1",
    "name": "Frappe tentaculaire 1",
    "normalDir": "neutral",
    "gatlingStep": 1,
    "startup": 4,
    "active": 3,
    "recovery": 8,
    "damage": 32,
    "hitstun": 17,
    "blockstun": 10,
    "moveVelX": -1.1,
    "bimiVisual": {
      "form": "attack",
      "style": "claw",
      "reach": 84,
      "tipY": -96,
      "arc": "diag_down"
    }
  },
  "aaren_neutral_2": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 6,
    "knockdown": false,
    "pushbackHit": 4.5,
    "pushbackBlock": 4,
    "meterGainHit": 7,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 17,
    "spriteAnim": "attack_light",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 5,
        "spriteIndex": 2
      },
      {
        "fromFrame": 8,
        "spriteIndex": 3
      },
      {
        "fromFrame": 12,
        "spriteIndex": 4
      },
      {
        "fromFrame": 14,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 28,
      "offsetY": -110,
      "width": 84,
      "height": 32
    },
    "id": "aaren_neutral_2",
    "name": "Frappe tentaculaire 2",
    "normalDir": "neutral",
    "gatlingStep": 2,
    "startup": 5,
    "active": 3,
    "recovery": 9,
    "damage": 42,
    "hitstun": 19,
    "blockstun": 11,
    "moveVelX": -1.2,
    "bimiVisual": {
      "form": "attack",
      "style": "claw_double",
      "reach": 96,
      "tipY": -98,
      "arc": "diag_up"
    }
  },
  "aaren_neutral_3": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 8,
    "knockdown": false,
    "pushbackHit": 9,
    "pushbackBlock": 7,
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 3,
    "cancelable": true,
    "totalFrames": 25,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 7,
        "spriteIndex": 2
      },
      {
        "fromFrame": 11,
        "spriteIndex": 3
      },
      {
        "fromFrame": 17,
        "spriteIndex": 4
      },
      {
        "fromFrame": 22,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 30,
      "offsetY": -112,
      "width": 96,
      "height": 38
    },
    "id": "aaren_neutral_3",
    "name": "Frappe tentaculaire 3",
    "normalDir": "neutral",
    "gatlingStep": 3,
    "startup": 7,
    "active": 4,
    "recovery": 14,
    "damage": 64,
    "hitstun": 22,
    "blockstun": 14,
    "moveVelX": -1.4,
    "bimiVisual": {
      "form": "attack",
      "style": "claw_finisher",
      "reach": 114,
      "tipY": -96,
      "arc": "cross"
    }
  },
  "aaren_side_1": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 6,
    "knockdown": false,
    "pushbackHit": 5,
    "pushbackBlock": 4.8,
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 23,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 7,
        "spriteIndex": 2
      },
      {
        "fromFrame": 11,
        "spriteIndex": 3
      },
      {
        "fromFrame": 16,
        "spriteIndex": 4
      },
      {
        "fromFrame": 20,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 30,
      "offsetY": -106,
      "width": 118,
      "height": 30
    },
    "id": "aaren_side_1",
    "name": "Masse d'encre allongée 1",
    "normalDir": "side",
    "gatlingStep": 1,
    "startup": 7,
    "active": 4,
    "recovery": 12,
    "damage": 44,
    "hitstun": 19,
    "blockstun": 12,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "attack",
      "style": "tendril",
      "reach": 132,
      "tipY": -92,
      "arc": "horizontal"
    }
  },
  "aaren_side_2": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 7,
    "knockdown": false,
    "pushbackHit": 6,
    "pushbackBlock": 5.5,
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 26,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 8,
        "spriteIndex": 2
      },
      {
        "fromFrame": 12,
        "spriteIndex": 3
      },
      {
        "fromFrame": 18,
        "spriteIndex": 4
      },
      {
        "fromFrame": 23,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 32,
      "offsetY": -108,
      "width": 138,
      "height": 32
    },
    "id": "aaren_side_2",
    "name": "Masse d'encre allongée 2",
    "normalDir": "side",
    "gatlingStep": 2,
    "startup": 8,
    "active": 4,
    "recovery": 14,
    "damage": 56,
    "hitstun": 21,
    "blockstun": 13,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "attack",
      "style": "tendril",
      "reach": 154,
      "tipY": -94,
      "arc": "horizontal_rev"
    }
  },
  "aaren_side_3": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 9,
    "knockdown": false,
    "pushbackHit": 11.5,
    "pushbackBlock": 8,
    "meterGainHit": 12,
    "meterGainBlock": 7,
    "meterGainWhiff": 3,
    "cancelable": true,
    "totalFrames": 31,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 4,
        "spriteIndex": 1
      },
      {
        "fromFrame": 9,
        "spriteIndex": 2
      },
      {
        "fromFrame": 14,
        "spriteIndex": 3
      },
      {
        "fromFrame": 21,
        "spriteIndex": 4
      },
      {
        "fromFrame": 28,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 32,
      "offsetY": -112,
      "width": 158,
      "height": 38
    },
    "id": "aaren_side_3",
    "name": "Masse d'encre allongée 3",
    "normalDir": "side",
    "gatlingStep": 3,
    "startup": 9,
    "active": 5,
    "recovery": 17,
    "damage": 78,
    "hitstun": 24,
    "blockstun": 15,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "attack",
      "style": "tendril_wave",
      "reach": 176,
      "tipY": -90,
      "arc": "cleave"
    }
  },
  "aaren_up_1": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 6,
    "knockdown": false,
    "pushbackHit": 3.5,
    "pushbackBlock": 4,
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 21,
    "spriteAnim": "attack_up",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 5,
        "spriteIndex": 2
      },
      {
        "fromFrame": 10,
        "spriteIndex": 3
      },
      {
        "fromFrame": 14,
        "spriteIndex": 4
      },
      {
        "fromFrame": 18,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": -12,
      "offsetY": -168,
      "width": 112,
      "height": 100
    },
    "id": "aaren_up_1",
    "name": "Geyser noir 1",
    "normalDir": "up",
    "gatlingStep": 1,
    "startup": 5,
    "active": 5,
    "recovery": 11,
    "damage": 40,
    "hitstun": 21,
    "blockstun": 12,
    "bimiVisual": {
      "form": "attack",
      "style": "fang_up",
      "reach": 112,
      "tipY": -160,
      "arc": "spin_up"
    }
  },
  "aaren_up_2": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 7,
    "knockdown": false,
    "pushbackHit": 4,
    "pushbackBlock": 4.5,
    "meterGainHit": 9,
    "meterGainBlock": 5,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 23,
    "spriteAnim": "attack_up",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 6,
        "spriteIndex": 2
      },
      {
        "fromFrame": 11,
        "spriteIndex": 3
      },
      {
        "fromFrame": 16,
        "spriteIndex": 4
      },
      {
        "fromFrame": 20,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": -16,
      "offsetY": -176,
      "width": 124,
      "height": 108
    },
    "id": "aaren_up_2",
    "name": "Geyser noir 2",
    "normalDir": "up",
    "gatlingStep": 2,
    "startup": 6,
    "active": 5,
    "recovery": 12,
    "damage": 52,
    "hitstun": 23,
    "blockstun": 13,
    "bimiVisual": {
      "form": "attack",
      "style": "fang_up",
      "reach": 126,
      "tipY": -172,
      "arc": "spin_up"
    }
  },
  "aaren_up_3": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 9,
    "knockdown": true,
    "pushbackHit": 6.2,
    "pushbackBlock": 6.2,
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 29,
    "spriteAnim": "attack_up",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 7,
        "spriteIndex": 2
      },
      {
        "fromFrame": 13,
        "spriteIndex": 3
      },
      {
        "fromFrame": 20,
        "spriteIndex": 4
      },
      {
        "fromFrame": 26,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": -20,
      "offsetY": -186,
      "width": 138,
      "height": 116
    },
    "id": "aaren_up_3",
    "name": "Geyser noir 3",
    "normalDir": "up",
    "gatlingStep": 3,
    "startup": 7,
    "active": 6,
    "recovery": 16,
    "damage": 72,
    "hitstun": 26,
    "blockstun": 15,
    "launchVy": -10.5,
    "bimiVisual": {
      "form": "attack",
      "style": "maw_up",
      "reach": 140,
      "tipY": -182,
      "arc": "spin_launch"
    }
  },
  "aaren_down_1": {
    "category": "normal",
    "hitLevel": "low",
    "chipDamage": 0,
    "hitstop": 6,
    "knockdown": false,
    "pushbackHit": 4,
    "pushbackBlock": 5,
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 22,
    "spriteAnim": "attack_low",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 6,
        "spriteIndex": 2
      },
      {
        "fromFrame": 10,
        "spriteIndex": 3
      },
      {
        "fromFrame": 15,
        "spriteIndex": 4
      },
      {
        "fromFrame": 19,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 28,
      "offsetY": -28,
      "width": 114,
      "height": 24
    },
    "id": "aaren_down_1",
    "name": "Flaque balayeuse 1",
    "normalDir": "down",
    "gatlingStep": 1,
    "startup": 6,
    "active": 4,
    "recovery": 12,
    "damage": 38,
    "hitstun": 19,
    "blockstun": 11,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "stealth",
      "style": "low_tendril",
      "reach": 122,
      "tipY": -18,
      "arc": "low_sweep"
    }
  },
  "aaren_down_2": {
    "category": "normal",
    "hitLevel": "low",
    "chipDamage": 0,
    "hitstop": 7,
    "knockdown": false,
    "pushbackHit": 4.5,
    "pushbackBlock": 5.8,
    "meterGainHit": 9,
    "meterGainBlock": 5,
    "meterGainWhiff": 2,
    "cancelable": true,
    "totalFrames": 25,
    "spriteAnim": "attack_low",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 7,
        "spriteIndex": 2
      },
      {
        "fromFrame": 11,
        "spriteIndex": 3
      },
      {
        "fromFrame": 17,
        "spriteIndex": 4
      },
      {
        "fromFrame": 22,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 30,
      "offsetY": -28,
      "width": 128,
      "height": 24
    },
    "id": "aaren_down_2",
    "name": "Flaque balayeuse 2",
    "normalDir": "down",
    "gatlingStep": 2,
    "startup": 7,
    "active": 4,
    "recovery": 14,
    "damage": 48,
    "hitstun": 21,
    "blockstun": 12,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "stealth",
      "style": "low_tendril",
      "reach": 138,
      "tipY": -16,
      "arc": "low_sweep"
    }
  },
  "aaren_down_3": {
    "category": "normal",
    "hitLevel": "low",
    "chipDamage": 0,
    "hitstop": 8,
    "knockdown": false,
    "pushbackHit": 5.5,
    "pushbackBlock": 6.5,
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 2,
    "cancelable": false,
    "totalFrames": 31,
    "spriteAnim": "attack_low",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 8,
        "spriteIndex": 2
      },
      {
        "fromFrame": 13,
        "spriteIndex": 3
      },
      {
        "fromFrame": 21,
        "spriteIndex": 4
      },
      {
        "fromFrame": 28,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 30,
      "offsetY": -32,
      "width": 146,
      "height": 30
    },
    "id": "aaren_down_3",
    "name": "Flaque balayeuse 3",
    "normalDir": "down",
    "gatlingStep": 3,
    "startup": 8,
    "active": 5,
    "recovery": 18,
    "damage": 66,
    "hitstun": 24,
    "blockstun": 14,
    "slowFrames": 90,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "stealth",
      "style": "embrace_snare",
      "reach": 156,
      "tipY": -22,
      "arc": "low_sweep"
    }
  },
  "aaren_jump_light": {
    "category": "air",
    "hitLevel": "high",
    "chipDamage": 0,
    "hitstop": 6,
    "knockdown": false,
    "pushbackHit": 4.8,
    "pushbackBlock": 4,
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": false,
    "totalFrames": 22,
    "spriteAnim": "attack_air",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 5,
        "spriteIndex": 2
      },
      {
        "fromFrame": 14,
        "spriteIndex": 3
      },
      {
        "fromFrame": 17,
        "spriteIndex": 4
      },
      {
        "fromFrame": 19,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 20,
      "offsetY": -58,
      "width": 70,
      "height": 36
    },
    "id": "aaren_jump_light",
    "name": "Griffe Aérienne",
    "startup": 5,
    "active": 9,
    "recovery": 8,
    "damage": 48,
    "hitstun": 16,
    "blockstun": 12,
    "bimiVisual": {
      "form": "attack",
      "style": "air_claw",
      "reach": 82,
      "tipY": -40,
      "arc": "air_circle"
    }
  },
  "aaren_jump_heavy": {
    "category": "air",
    "hitLevel": "high",
    "chipDamage": 0,
    "hitstop": 8,
    "knockdown": false,
    "pushbackHit": 6.5,
    "pushbackBlock": 5.5,
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 2,
    "cancelable": false,
    "totalFrames": 28,
    "spriteAnim": "attack_air",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 7,
        "spriteIndex": 2
      },
      {
        "fromFrame": 18,
        "spriteIndex": 3
      },
      {
        "fromFrame": 22,
        "spriteIndex": 4
      },
      {
        "fromFrame": 25,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 22,
      "offsetY": -56,
      "width": 96,
      "height": 46
    },
    "id": "aaren_jump_heavy",
    "name": "Morsure Piquée",
    "startup": 7,
    "active": 11,
    "recovery": 10,
    "damage": 76,
    "hitstun": 21,
    "blockstun": 15,
    "bimiVisual": {
      "form": "attack",
      "style": "air_maw",
      "reach": 108,
      "tipY": -32,
      "arc": "air_circle"
    }
  },
  "aaren_special_spit": {
    "category": "special",
    "hitLevel": "mid",
    "chipDamage": 6,
    "hitstop": 6,
    "knockdown": false,
    "pushbackHit": 6.5,
    "pushbackBlock": 5.5,
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 3,
    "cancelable": false,
    "totalFrames": 30,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 4,
        "spriteIndex": 1
      },
      {
        "fromFrame": 11,
        "spriteIndex": 2
      },
      {
        "fromFrame": 14,
        "spriteIndex": 3
      },
      {
        "fromFrame": 21,
        "spriteIndex": 4
      },
      {
        "fromFrame": 27,
        "spriteIndex": 5
      }
    ],
    "hitbox": null,
    "id": "aaren_special_spit",
    "name": "Crachat visqueux",
    "startup": 11,
    "active": 3,
    "recovery": 16,
    "damage": 54,
    "hitstun": 19,
    "blockstun": 12,
    "slowFrames": 75,
    "spawnsProjectile": {
      "kind": "aaren_spit",
      "speed": 11.5,
      "vy": -0.35,
      "gravity": 0.03,
      "vanishOnGround": true,
      "width": 30,
      "height": 26,
      "offsetX": 44,
      "offsetY": -96,
      "hits": 1,
      "lifetime": 110,
      "appliesSlow": 75
    },
    "bimiVisual": {
      "form": "attack",
      "style": "spit_orb",
      "reach": 78,
      "tipY": -98,
      "arc": "spit"
    }
  },
  "aaren_special_shield": {
    "category": "special",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 0,
    "knockdown": false,
    "pushbackHit": 0,
    "pushbackBlock": 0,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 4,
    "cancelable": false,
    "totalFrames": 54,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 1,
        "spriteIndex": 1
      },
      {
        "fromFrame": 2,
        "spriteIndex": 2
      },
      {
        "fromFrame": 42,
        "spriteIndex": 3
      },
      {
        "fromFrame": 47,
        "spriteIndex": 4
      },
      {
        "fromFrame": 51,
        "spriteIndex": 5
      }
    ],
    "hitbox": null,
    "id": "aaren_special_shield",
    "name": "Bouclier en arc de cercle",
    "startup": 2,
    "active": 40,
    "recovery": 12,
    "damage": 0,
    "hitstun": 0,
    "blockstun": 0,
    "aarenShield": {
      "duration": 40,
      "hp": 2,
      "advanceSpeed": 2
    },
    "bimiVisual": {
      "form": "defense",
      "style": "shield_dome",
      "reach": 72,
      "tipY": -88,
      "arc": "dome"
    }
  },
  "aaren_special_counter": {
    "category": "special",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 0,
    "knockdown": false,
    "pushbackHit": 0,
    "pushbackBlock": 0,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 4,
    "cancelable": false,
    "totalFrames": 39,
    "spriteAnim": "attack_light",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 1,
        "spriteIndex": 1
      },
      {
        "fromFrame": 3,
        "spriteIndex": 2
      },
      {
        "fromFrame": 21,
        "spriteIndex": 3
      },
      {
        "fromFrame": 29,
        "spriteIndex": 4
      },
      {
        "fromFrame": 36,
        "spriteIndex": 5
      }
    ],
    "hitbox": null,
    "id": "aaren_special_counter",
    "name": "Gueule gloutonne",
    "startup": 3,
    "active": 18,
    "recovery": 18,
    "damage": 0,
    "hitstun": 0,
    "blockstun": 0,
    "counterWindow": {
      "start": 3,
      "end": 21,
      "riposteMoveId": "aaren_counter_bite"
    },
    "bimiVisual": {
      "form": "defense",
      "style": "counter_stance",
      "reach": 66,
      "tipY": -92,
      "arc": "cross_guard"
    }
  },
  "aaren_counter_bite": {
    "category": "special",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 10,
    "knockdown": true,
    "pushbackHit": 14,
    "pushbackBlock": 0,
    "meterGainHit": 12,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": false,
    "totalFrames": 28,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 1,
        "spriteIndex": 1
      },
      {
        "fromFrame": 4,
        "spriteIndex": 2
      },
      {
        "fromFrame": 12,
        "spriteIndex": 3
      },
      {
        "fromFrame": 19,
        "spriteIndex": 4
      },
      {
        "fromFrame": 25,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 8,
      "offsetY": -124,
      "width": 140,
      "height": 80
    },
    "id": "aaren_counter_bite",
    "name": "Gueule gloutonne · Morsure",
    "startup": 4,
    "active": 8,
    "recovery": 16,
    "damage": 85,
    "hitstun": 26,
    "blockstun": 0,
    "launchVy": -9.5,
    "invulnFrames": 24,
    "unblockable": true,
    "swallowFrames": 20,
    "bimiVisual": {
      "form": "attack",
      "style": "giant_maw",
      "reach": 138,
      "tipY": -90,
      "arc": "bite"
    }
  },
  "aaren_special_trampoline": {
    "category": "special",
    "hitLevel": "mid",
    "chipDamage": 0,
    "hitstop": 0,
    "knockdown": false,
    "pushbackHit": 0,
    "pushbackBlock": 0,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 4,
    "cancelable": false,
    "totalFrames": 21,
    "spriteAnim": "attack_up",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 1,
        "spriteIndex": 1
      },
      {
        "fromFrame": 3,
        "spriteIndex": 2
      },
      {
        "fromFrame": 9,
        "spriteIndex": 3
      },
      {
        "fromFrame": 14,
        "spriteIndex": 4
      },
      {
        "fromFrame": 18,
        "spriteIndex": 5
      }
    ],
    "hitbox": null,
    "id": "aaren_special_trampoline",
    "name": "Trampoline visqueux",
    "groundedOnly": true,
    "startup": 3,
    "active": 6,
    "recovery": 12,
    "damage": 0,
    "hitstun": 0,
    "blockstun": 0,
    "invulnFrames": 4,
    "aarenTrampoline": {
      "vy": -22
    },
    "bimiVisual": {
      "form": "defense",
      "style": "trampoline",
      "reach": 84,
      "tipY": -12,
      "arc": "bounce"
    }
  },
  "aaren_super_koglog": {
    "category": "super",
    "hitLevel": "mid",
    "chipDamage": 12,
    "hitstop": 10,
    "knockdown": false,
    "pushbackHit": 8,
    "pushbackBlock": 7,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": false,
    "totalFrames": 30,
    "spriteAnim": "sing",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 3,
        "spriteIndex": 1
      },
      {
        "fromFrame": 8,
        "spriteIndex": 2
      },
      {
        "fromFrame": 16,
        "spriteIndex": 3
      },
      {
        "fromFrame": 22,
        "spriteIndex": 4
      },
      {
        "fromFrame": 27,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": -72,
      "offsetY": -145,
      "width": 150,
      "height": 130
    },
    "id": "aaren_super_koglog",
    "name": "Fusion de Koglog",
    "meterCost": 100,
    "startup": 8,
    "active": 8,
    "recovery": 14,
    "damage": 55,
    "hitstun": 24,
    "blockstun": 14,
    "invulnFrames": 18,
    "superFlashFrames": 24,
    "aarenKoglogInstall": {
      "duration": 270
    },
    "bimiVisual": {
      "form": "koglog",
      "style": "koglog_burst",
      "reach": 155,
      "tipY": -96,
      "arc": "ring"
    }
  },
  "aaren_koglog_neutral": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 6,
    "hitstop": 7,
    "knockdown": false,
    "pushbackHit": 7.5,
    "pushbackBlock": 6,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": true,
    "totalFrames": 18,
    "spriteAnim": "attack_light",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 1,
        "spriteIndex": 1
      },
      {
        "fromFrame": 4,
        "spriteIndex": 2
      },
      {
        "fromFrame": 9,
        "spriteIndex": 3
      },
      {
        "fromFrame": 13,
        "spriteIndex": 4
      },
      {
        "fromFrame": 15,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 28,
      "offsetY": -116,
      "width": 110,
      "height": 48
    },
    "id": "aaren_koglog_neutral",
    "name": "Koglog : Ravage Neutre",
    "normalDir": "neutral",
    "koglogMove": true,
    "startup": 4,
    "active": 5,
    "recovery": 9,
    "damage": 62,
    "hitstun": 22,
    "blockstun": 14,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "koglog",
      "style": "koglog_claw",
      "reach": 128,
      "tipY": -96,
      "arc": "cross"
    }
  },
  "aaren_koglog_side": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 8,
    "hitstop": 9,
    "knockdown": false,
    "pushbackHit": 12,
    "pushbackBlock": 8.5,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": true,
    "totalFrames": 24,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 6,
        "spriteIndex": 2
      },
      {
        "fromFrame": 12,
        "spriteIndex": 3
      },
      {
        "fromFrame": 17,
        "spriteIndex": 4
      },
      {
        "fromFrame": 21,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 30,
      "offsetY": -118,
      "width": 162,
      "height": 52
    },
    "id": "aaren_koglog_side",
    "name": "Koglog : Charge d'Ombre",
    "normalDir": "side",
    "koglogMove": true,
    "startup": 6,
    "active": 6,
    "recovery": 12,
    "damage": 78,
    "hitstun": 24,
    "blockstun": 15,
    "moveVelX": 7.5,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "koglog",
      "style": "koglog_lance",
      "reach": 182,
      "tipY": -94,
      "arc": "thrust"
    }
  },
  "aaren_koglog_up": {
    "category": "normal",
    "hitLevel": "mid",
    "chipDamage": 8,
    "hitstop": 9,
    "knockdown": true,
    "pushbackHit": 7,
    "pushbackBlock": 6.5,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": true,
    "totalFrames": 24,
    "spriteAnim": "attack_up",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 5,
        "spriteIndex": 2
      },
      {
        "fromFrame": 11,
        "spriteIndex": 3
      },
      {
        "fromFrame": 16,
        "spriteIndex": 4
      },
      {
        "fromFrame": 21,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": -18,
      "offsetY": -186,
      "width": 146,
      "height": 124
    },
    "id": "aaren_koglog_up",
    "name": "Koglog : Crocs du Vide",
    "normalDir": "up",
    "koglogMove": true,
    "startup": 5,
    "active": 6,
    "recovery": 13,
    "damage": 74,
    "hitstun": 26,
    "blockstun": 15,
    "launchVy": -12.5,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "koglog",
      "style": "koglog_maw_up",
      "reach": 150,
      "tipY": -178,
      "arc": "spin_launch"
    }
  },
  "aaren_koglog_down": {
    "category": "normal",
    "hitLevel": "low",
    "chipDamage": 7,
    "hitstop": 8,
    "knockdown": true,
    "pushbackHit": 7,
    "pushbackBlock": 6.5,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": false,
    "totalFrames": 26,
    "spriteAnim": "attack_low",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 2,
        "spriteIndex": 1
      },
      {
        "fromFrame": 6,
        "spriteIndex": 2
      },
      {
        "fromFrame": 12,
        "spriteIndex": 3
      },
      {
        "fromFrame": 18,
        "spriteIndex": 4
      },
      {
        "fromFrame": 23,
        "spriteIndex": 5
      }
    ],
    "hitbox": {
      "offsetX": 24,
      "offsetY": -36,
      "width": 168,
      "height": 34
    },
    "id": "aaren_koglog_down",
    "name": "Koglog : Onde Suppressive",
    "normalDir": "down",
    "koglogMove": true,
    "startup": 6,
    "active": 6,
    "recovery": 14,
    "damage": 68,
    "hitstun": 24,
    "blockstun": 14,
    "slowFrames": 90,
    "launchVy": -7.5,
    "bimiExtendHurtbox": true,
    "bimiVisual": {
      "form": "koglog",
      "style": "koglog_wave_low",
      "reach": 174,
      "tipY": -22,
      "arc": "low_sweep"
    }
  }
};
