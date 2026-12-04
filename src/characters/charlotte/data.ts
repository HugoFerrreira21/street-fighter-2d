import type { MoveDef } from '../../core/types';
import type { CharacterMeta } from '../types';

export const CHARLOTTE_META: CharacterMeta = {
  "id": "charlotte",
  "name": "CHARLOTTE",
  "title": "Apollon · Twin-Blade Dancer",
  "subtitle": "Apollon · Twin-Blade Dancer",
  "archetype": "Twin-Blade Dancer",
  "maxHp": 940,
  "walkSpeed": 7,
  "backWalkSpeed": 5.6,
  "jumpVel": -18.6,
  "jumpForwardSpeed": 5.8,
  "jumpBackwardSpeed": 4.7,
  "gravity": 0.92,
  "hasNose": true,
  "color": "#60a5fa",
  "accent": "#e0f2fe",
  "secondary": "#18181b",
  "hairColor": "#d6bfa9",
  "skinColor": "#f5d5c6",
  "modelUrl": "./assets/models/CharlotteV1.opt.vrm",
  "companionModelUrl": "./assets/models/CharlesV1.opt.vrm",
  "portraitUrl": "./assets/sprites/charlotte_idle.webp",
  "fxUrls": [
    "./assets/models/charlotte_fx.glb"
  ],
  "moveMap": {
    "normal_neutral": [
      "charlotte_neutral_1",
      "charlotte_neutral_2",
      "charlotte_neutral_3"
    ],
    "normal_side": [
      "charlotte_side_1",
      "charlotte_side_2",
      "charlotte_side_3"
    ],
    "normal_up": [
      "charlotte_up_1",
      "charlotte_up_2",
      "charlotte_up_3"
    ],
    "normal_down": [
      "charlotte_down_1",
      "charlotte_down_2",
      "charlotte_down_3"
    ],
    "stand_light": "charlotte_neutral_1",
    "stand_heavy": "charlotte_side_1",
    "crouch_light": "charlotte_down_1",
    "crouch_heavy": "charlotte_down_1",
    "jump_light": "charlotte_jump_light",
    "jump_heavy": "charlotte_jump_heavy",
    "special_neutral": "charlotte_special_pierce",
    "special_side": "charlotte_special_boomerang",
    "special_down": "charlotte_special_counter",
    "special_up": "charlotte_special_sky_blade",
    "super": "charlotte_super_duo"
  },
  "movesetSummary": [
    "940 PV · Agile · Chaîne Gatling 3 coups sur 4 Normaux (Slashs / Long Slashs / Pirouette Z / Glissade S)",
    "Espace = Saut · Arrière / S+Arrière = Garde · Shift+Q/D = Roulade · Shift (Air) = Air Dodge",
    "Clic Droit / E : Double Estoc Brise-Garde (Neutre) · Boomerang (Q/D) · Contre & Riposte (S) · Lame Céleste Sol/Air (Z)",
    "Molette / F (100%) : Invocation Charles (10s : tu contrôles Charles +20% vit / +25% dég / 0 PV perdus, protège Charlotte qui le buff !)"
  ]
};

export const CHARLOTTE_MOVES: Record<string, MoveDef> = {
  "charlotte_neutral_1": {
    "id": "charlotte_neutral_1",
    "name": "Twin Slash 1",
    "category": "normal",
    "normalDir": "neutral",
    "gatlingStep": 1,
    "startup": 4,
    "active": 3,
    "recovery": 8,
    "totalFrames": 15,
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
        "fromFrame": 4,
        "spriteIndex": 2
      },
      {
        "fromFrame": 7,
        "spriteIndex": 3
      },
      {
        "fromFrame": 11,
        "spriteIndex": 4
      }
    ],
    "damage": 30,
    "chipDamage": 0,
    "hitstun": 17,
    "blockstun": 10,
    "hitstop": 5,
    "pushbackHit": 3.2,
    "pushbackBlock": 3.2,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 6,
    "meterGainBlock": 3,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "slash_short",
      "reach": 82,
      "tipY": -96,
      "arc": "diag_down"
    },
    "hitbox": {
      "offsetX": 28,
      "offsetY": -106,
      "width": 74,
      "height": 28
    }
  },
  "charlotte_neutral_2": {
    "id": "charlotte_neutral_2",
    "name": "Twin Slash 2",
    "category": "normal",
    "normalDir": "neutral",
    "gatlingStep": 2,
    "startup": 5,
    "active": 3,
    "recovery": 9,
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
      }
    ],
    "damage": 40,
    "chipDamage": 0,
    "hitstun": 19,
    "blockstun": 11,
    "hitstop": 6,
    "pushbackHit": 4,
    "pushbackBlock": 3.8,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 7,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "slash_short",
      "reach": 94,
      "tipY": -98,
      "arc": "diag_up"
    },
    "hitbox": {
      "offsetX": 30,
      "offsetY": -108,
      "width": 84,
      "height": 30
    }
  },
  "charlotte_neutral_3": {
    "id": "charlotte_neutral_3",
    "name": "Twin Cross 3",
    "category": "normal",
    "normalDir": "neutral",
    "gatlingStep": 3,
    "startup": 6,
    "active": 4,
    "recovery": 14,
    "totalFrames": 24,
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
        "fromFrame": 20,
        "spriteIndex": 5
      }
    ],
    "damage": 60,
    "chipDamage": 0,
    "hitstun": 22,
    "blockstun": 13,
    "hitstop": 8,
    "pushbackHit": 8.5,
    "pushbackBlock": 6.5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 3,
    "cancelable": true,
    "bladeVisual": {
      "style": "slash_cross",
      "reach": 108,
      "tipY": -96,
      "arc": "cross"
    },
    "hitbox": {
      "offsetX": 30,
      "offsetY": -110,
      "width": 96,
      "height": 36
    }
  },
  "charlotte_side_1": {
    "id": "charlotte_side_1",
    "name": "Crescent Sweep 1",
    "category": "normal",
    "normalDir": "side",
    "gatlingStep": 1,
    "startup": 7,
    "active": 4,
    "recovery": 12,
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
        "fromFrame": 15,
        "spriteIndex": 4
      },
      {
        "fromFrame": 19,
        "spriteIndex": 5
      }
    ],
    "damage": 46,
    "chipDamage": 0,
    "hitstun": 19,
    "blockstun": 12,
    "hitstop": 6,
    "pushbackHit": 4.8,
    "pushbackBlock": 4.8,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "slash_wide",
      "reach": 136,
      "tipY": -92,
      "arc": "horizontal"
    },
    "hitbox": {
      "offsetX": 32,
      "offsetY": -106,
      "width": 118,
      "height": 30
    }
  },
  "charlotte_side_2": {
    "id": "charlotte_side_2",
    "name": "Crescent Sweep 2",
    "category": "normal",
    "normalDir": "side",
    "gatlingStep": 2,
    "startup": 8,
    "active": 4,
    "recovery": 14,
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
        "fromFrame": 17,
        "spriteIndex": 4
      },
      {
        "fromFrame": 22,
        "spriteIndex": 5
      }
    ],
    "damage": 58,
    "chipDamage": 0,
    "hitstun": 21,
    "blockstun": 13,
    "hitstop": 7,
    "pushbackHit": 5.8,
    "pushbackBlock": 5.5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 3,
    "cancelable": true,
    "bladeVisual": {
      "style": "slash_wide",
      "reach": 158,
      "tipY": -94,
      "arc": "horizontal_rev"
    },
    "hitbox": {
      "offsetX": 34,
      "offsetY": -108,
      "width": 138,
      "height": 32
    }
  },
  "charlotte_side_3": {
    "id": "charlotte_side_3",
    "name": "Apollon Cleave 3",
    "category": "normal",
    "normalDir": "side",
    "gatlingStep": 3,
    "startup": 9,
    "active": 5,
    "recovery": 17,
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
        "fromFrame": 20,
        "spriteIndex": 4
      },
      {
        "fromFrame": 26,
        "spriteIndex": 5
      }
    ],
    "damage": 78,
    "chipDamage": 0,
    "hitstun": 24,
    "blockstun": 15,
    "hitstop": 9,
    "pushbackHit": 10,
    "pushbackBlock": 7.5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 12,
    "meterGainBlock": 7,
    "meterGainWhiff": 3,
    "cancelable": true,
    "bladeVisual": {
      "style": "slash_heavy",
      "reach": 178,
      "tipY": -96,
      "arc": "cleave"
    },
    "hitbox": {
      "offsetX": 34,
      "offsetY": -112,
      "width": 156,
      "height": 36
    }
  },
  "charlotte_up_1": {
    "id": "charlotte_up_1",
    "name": "Pirouette Rise 1",
    "category": "normal",
    "normalDir": "up",
    "gatlingStep": 1,
    "startup": 5,
    "active": 5,
    "recovery": 11,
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
    "damage": 42,
    "chipDamage": 0,
    "hitstun": 21,
    "blockstun": 12,
    "hitstop": 6,
    "pushbackHit": 3.2,
    "pushbackBlock": 3.8,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "pirouette",
      "reach": 114,
      "tipY": -160,
      "arc": "spin_up"
    },
    "hitbox": {
      "offsetX": -12,
      "offsetY": -168,
      "width": 112,
      "height": 102
    }
  },
  "charlotte_up_2": {
    "id": "charlotte_up_2",
    "name": "Pirouette Rise 2",
    "category": "normal",
    "normalDir": "up",
    "gatlingStep": 2,
    "startup": 6,
    "active": 5,
    "recovery": 12,
    "totalFrames": 23,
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
        "fromFrame": 6,
        "spriteIndex": 2
      },
      {
        "fromFrame": 11,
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
    "damage": 52,
    "chipDamage": 0,
    "hitstun": 23,
    "blockstun": 13,
    "hitstop": 7,
    "pushbackHit": 3.8,
    "pushbackBlock": 4.5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 9,
    "meterGainBlock": 5,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "pirouette",
      "reach": 128,
      "tipY": -172,
      "arc": "spin_up"
    },
    "hitbox": {
      "offsetX": -16,
      "offsetY": -176,
      "width": 124,
      "height": 108
    }
  },
  "charlotte_up_3": {
    "id": "charlotte_up_3",
    "name": "Pirouette Finale 3",
    "category": "normal",
    "normalDir": "up",
    "gatlingStep": 3,
    "startup": 7,
    "active": 6,
    "recovery": 16,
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
        "fromFrame": 19,
        "spriteIndex": 4
      },
      {
        "fromFrame": 24,
        "spriteIndex": 5
      }
    ],
    "damage": 72,
    "chipDamage": 0,
    "hitstun": 26,
    "blockstun": 15,
    "hitstop": 9,
    "pushbackHit": 6.2,
    "pushbackBlock": 6.2,
    "knockdown": true,
    "launchVy": -10.8,
    "hitLevel": "mid",
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 3,
    "cancelable": true,
    "bladeVisual": {
      "style": "pirouette_heavy",
      "reach": 142,
      "tipY": -184,
      "arc": "spin_launch"
    },
    "hitbox": {
      "offsetX": -20,
      "offsetY": -186,
      "width": 138,
      "height": 116
    }
  },
  "charlotte_down_1": {
    "id": "charlotte_down_1",
    "name": "Slide Sweep 1",
    "category": "normal",
    "normalDir": "down",
    "gatlingStep": 1,
    "startup": 6,
    "active": 4,
    "recovery": 13,
    "totalFrames": 23,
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
    "damage": 40,
    "chipDamage": 0,
    "hitstun": 19,
    "blockstun": 11,
    "hitstop": 6,
    "pushbackHit": 4,
    "pushbackBlock": 5,
    "knockdown": false,
    "tripKnockdownDelay": 12,
    "moveVelX": 4.6,
    "hitLevel": "low",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "slide_low",
      "reach": 126,
      "tipY": -18,
      "arc": "low_sweep"
    },
    "hitbox": {
      "offsetX": 28,
      "offsetY": -28,
      "width": 116,
      "height": 24
    }
  },
  "charlotte_down_2": {
    "id": "charlotte_down_2",
    "name": "Slide Sweep 2",
    "category": "normal",
    "normalDir": "down",
    "gatlingStep": 2,
    "startup": 7,
    "active": 4,
    "recovery": 15,
    "totalFrames": 26,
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
        "fromFrame": 16,
        "spriteIndex": 4
      },
      {
        "fromFrame": 21,
        "spriteIndex": 5
      }
    ],
    "damage": 50,
    "chipDamage": 0,
    "hitstun": 21,
    "blockstun": 12,
    "hitstop": 7,
    "pushbackHit": 4.5,
    "pushbackBlock": 6,
    "knockdown": false,
    "tripKnockdownDelay": 10,
    "moveVelX": 5,
    "hitLevel": "low",
    "meterGainHit": 9,
    "meterGainBlock": 5,
    "meterGainWhiff": 2,
    "cancelable": true,
    "bladeVisual": {
      "style": "slide_low",
      "reach": 140,
      "tipY": -16,
      "arc": "low_sweep"
    },
    "hitbox": {
      "offsetX": 30,
      "offsetY": -28,
      "width": 130,
      "height": 24
    }
  },
  "charlotte_down_3": {
    "id": "charlotte_down_3",
    "name": "Slide Finale 3",
    "category": "normal",
    "normalDir": "down",
    "gatlingStep": 3,
    "startup": 8,
    "active": 5,
    "recovery": 20,
    "totalFrames": 33,
    "spriteAnim": "attack_low",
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
        "fromFrame": 8,
        "spriteIndex": 2
      },
      {
        "fromFrame": 13,
        "spriteIndex": 3
      },
      {
        "fromFrame": 19,
        "spriteIndex": 4
      },
      {
        "fromFrame": 26,
        "spriteIndex": 5
      }
    ],
    "damage": 74,
    "chipDamage": 0,
    "hitstun": 25,
    "blockstun": 14,
    "hitstop": 9,
    "pushbackHit": 6,
    "pushbackBlock": 7,
    "knockdown": true,
    "launchVy": -6.8,
    "moveVelX": 5.8,
    "hitLevel": "low",
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 3,
    "cancelable": false,
    "bladeVisual": {
      "style": "slide_heavy",
      "reach": 156,
      "tipY": -15,
      "arc": "low_sweep"
    },
    "hitbox": {
      "offsetX": 32,
      "offsetY": -28,
      "width": 148,
      "height": 26
    }
  },
  "charlotte_jump_light": {
    "id": "charlotte_jump_light",
    "name": "Air Blade Flick",
    "category": "air",
    "startup": 5,
    "active": 10,
    "recovery": 8,
    "totalFrames": 23,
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
        "fromFrame": 12,
        "spriteIndex": 3
      },
      {
        "fromFrame": 18,
        "spriteIndex": 4
      }
    ],
    "damage": 48,
    "chipDamage": 0,
    "hitstun": 16,
    "blockstun": 12,
    "hitstop": 6,
    "pushbackHit": 4.8,
    "pushbackBlock": 4,
    "knockdown": false,
    "hitLevel": "high",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": false,
    "bladeVisual": {
      "style": "air_slash",
      "reach": 88,
      "tipY": -36,
      "arc": "air_circle"
    },
    "hitbox": {
      "offsetX": 20,
      "offsetY": -58,
      "width": 72,
      "height": 38
    }
  },
  "charlotte_jump_heavy": {
    "id": "charlotte_jump_heavy",
    "name": "Air Crescent",
    "category": "air",
    "startup": 7,
    "active": 11,
    "recovery": 10,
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
        "fromFrame": 15,
        "spriteIndex": 3
      },
      {
        "fromFrame": 22,
        "spriteIndex": 4
      }
    ],
    "damage": 78,
    "chipDamage": 0,
    "hitstun": 21,
    "blockstun": 15,
    "hitstop": 8,
    "pushbackHit": 6.5,
    "pushbackBlock": 5.5,
    "knockdown": false,
    "hitLevel": "high",
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 3,
    "cancelable": false,
    "bladeVisual": {
      "style": "air_crescent",
      "reach": 118,
      "tipY": -28,
      "arc": "air_circle"
    },
    "hitbox": {
      "offsetX": 22,
      "offsetY": -56,
      "width": 104,
      "height": 48
    }
  },
  "charlotte_special_pierce": {
    "id": "charlotte_special_pierce",
    "name": "Double Estoc Lourd",
    "category": "special",
    "startup": 18,
    "active": 5,
    "recovery": 22,
    "totalFrames": 45,
    "spriteAnim": "attack_heavy",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 8,
        "spriteIndex": 1
      },
      {
        "fromFrame": 18,
        "spriteIndex": 2
      },
      {
        "fromFrame": 23,
        "spriteIndex": 3
      },
      {
        "fromFrame": 30,
        "spriteIndex": 4
      },
      {
        "fromFrame": 38,
        "spriteIndex": 5
      }
    ],
    "damage": 110,
    "chipDamage": 0,
    "hitstun": 28,
    "blockstun": 0,
    "hitstop": 12,
    "pushbackHit": 11.5,
    "pushbackBlock": 0,
    "knockdown": true,
    "launchVy": -8.8,
    "unblockable": true,
    "requiresBothBlades": true,
    "moveVelX": 5.5,
    "hitLevel": "mid",
    "meterGainHit": 14,
    "meterGainBlock": 0,
    "meterGainWhiff": 5,
    "cancelable": false,
    "bladeVisual": {
      "style": "pierce_lance",
      "reach": 184,
      "tipY": -92,
      "arc": "thrust",
      "combined": true
    },
    "hitbox": {
      "offsetX": 30,
      "offsetY": -112,
      "width": 158,
      "height": 38
    }
  },
  "charlotte_special_boomerang": {
    "id": "charlotte_special_boomerang",
    "name": "Lancer Boomerang",
    "category": "special",
    "startup": 10,
    "active": 4,
    "recovery": 16,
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
        "fromFrame": 10,
        "spriteIndex": 2
      },
      {
        "fromFrame": 14,
        "spriteIndex": 3
      },
      {
        "fromFrame": 20,
        "spriteIndex": 4
      },
      {
        "fromFrame": 25,
        "spriteIndex": 5
      }
    ],
    "damage": 48,
    "chipDamage": 8,
    "hitstun": 20,
    "blockstun": 13,
    "hitstop": 6,
    "pushbackHit": 5.5,
    "pushbackBlock": 5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 5,
    "cancelable": false,
    "bladeVisual": {
      "style": "throw_boomerang",
      "reach": 80,
      "tipY": -86,
      "arc": "throw"
    },
    "spawnsProjectile": {
      "kind": "blade_boomerang",
      "speed": 12.5,
      "returnSpeed": 13.5,
      "maxDist": 340,
      "width": 54,
      "height": 28,
      "offsetX": 48,
      "offsetY": -86,
      "hits": 2,
      "isSuper": false
    },
    "hitbox": null
  },
  "charlotte_special_counter": {
    "id": "charlotte_special_counter",
    "name": "Posture de Contre",
    "category": "special",
    "startup": 3,
    "active": 18,
    "recovery": 18,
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
        "fromFrame": 12,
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
        "fromFrame": 34,
        "spriteIndex": 5
      }
    ],
    "damage": 0,
    "chipDamage": 0,
    "hitstun": 0,
    "blockstun": 0,
    "hitstop": 0,
    "pushbackHit": 0,
    "pushbackBlock": 0,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 4,
    "cancelable": false,
    "counterWindow": {
      "start": 3,
      "end": 21,
      "riposteMoveId": "charlotte_counter_riposte"
    },
    "bladeVisual": {
      "style": "counter_stance",
      "reach": 66,
      "tipY": -94,
      "arc": "cross_guard"
    },
    "hitbox": null
  },
  "charlotte_counter_riposte": {
    "id": "charlotte_counter_riposte",
    "name": "Double Slash Riposte",
    "category": "special",
    "startup": 4,
    "active": 7,
    "recovery": 14,
    "totalFrames": 25,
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
        "fromFrame": 4,
        "spriteIndex": 2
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
        "fromFrame": 21,
        "spriteIndex": 5
      }
    ],
    "damage": 58,
    "chipDamage": 0,
    "hitstun": 26,
    "blockstun": 14,
    "hitstop": 9,
    "multiHit": 2,
    "multiHitInterval": 3,
    "pushbackHit": 8.5,
    "pushbackBlock": 6.5,
    "knockdown": true,
    "launchVy": -9.2,
    "invulnFrames": 14,
    "unblockable": true,
    "hitLevel": "mid",
    "meterGainHit": 10,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": false,
    "bladeVisual": {
      "style": "counter_riposte",
      "reach": 152,
      "tipY": -96,
      "arc": "double_cross"
    },
    "hitbox": {
      "offsetX": 12,
      "offsetY": -120,
      "width": 132,
      "height": 68
    }
  },
  "charlotte_special_sky_blade": {
    "id": "charlotte_special_sky_blade",
    "name": "Lame Céleste",
    "category": "special",
    "usableInAir": true,
    "startup": 8,
    "active": 4,
    "recovery": 16,
    "totalFrames": 28,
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
    "damage": 72,
    "chipDamage": 10,
    "hitstun": 22,
    "blockstun": 14,
    "hitstop": 7,
    "pushbackHit": 6.5,
    "pushbackBlock": 5.5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 5,
    "cancelable": false,
    "bladeVisual": {
      "style": "sky_blade",
      "reach": 88,
      "tipY": -140,
      "arc": "throw_up"
    },
    "spawnsProjectile": {
      "kind": "blade_homing",
      "riseSpeedY": -13.5,
      "riseFrames": 14,
      "pauseFrames": 5,
      "diveSpeed": 15.5,
      "width": 46,
      "height": 46,
      "offsetX": 14,
      "offsetY": -128,
      "hits": 1,
      "isSuper": false
    },
    "hitbox": null
  },
  "charlotte_super_duo": {
    "id": "charlotte_super_duo",
    "name": "SYNC DUO : CHARLES",
    "category": "super",
    "meterCost": 100,
    "startup": 8,
    "active": 6,
    "recovery": 12,
    "totalFrames": 26,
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
        "fromFrame": 14,
        "spriteIndex": 3
      },
      {
        "fromFrame": 19,
        "spriteIndex": 4
      },
      {
        "fromFrame": 23,
        "spriteIndex": 5
      }
    ],
    "damage": 40,
    "chipDamage": 10,
    "hitstun": 22,
    "blockstun": 14,
    "hitstop": 10,
    "pushbackHit": 6,
    "pushbackBlock": 6,
    "knockdown": false,
    "hitLevel": "mid",
    "invulnFrames": 16,
    "superFlashFrames": 24,
    "spawnsDouble": {
      "duration": 600
    },
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": false,
    "bladeVisual": {
      "style": "duo_burst",
      "reach": 150,
      "tipY": -96,
      "arc": "ring"
    },
    "hitbox": {
      "offsetX": -72,
      "offsetY": -140,
      "width": 144,
      "height": 126
    }
  }
};
