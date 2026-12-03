import type { MoveDef } from '../../core/types';
import type { CharacterMeta } from '../types';

export const SONYA_META: CharacterMeta = {
  "id": "sonya",
  "name": "SONYA",
  "title": "Aphrodite · Love Song",
  "subtitle": "Love Song · Whip Zoner",
  "archetype": "Whip Zoner",
  "maxHp": 900,
  "walkSpeed": 7.2,
  "backWalkSpeed": 5.8,
  "jumpVel": -18.8,
  "jumpForwardSpeed": 5.8,
  "jumpBackwardSpeed": 4.8,
  "gravity": 0.92,
  "hasNose": true,
  "color": "#f472b6",
  "accent": "#fbcfe8",
  "secondary": "#1e293b",
  "hairColor": "#f3d285",
  "skinColor": "#a97452",
  "modelUrl": "./assets/models/SonyaV2.opt.vrm",
  "portraitUrl": "./assets/sprites/sonya_idle.webp",
  "fxUrls": [
    "./assets/models/sonya_fx.glb"
  ],
  "moveMap": {
    "normal_neutral": [
      "sonya_neutral_1",
      "sonya_neutral_2",
      "sonya_neutral_3"
    ],
    "normal_side": [
      "sonya_side_1",
      "sonya_side_2",
      "sonya_side_3"
    ],
    "normal_up": [
      "sonya_up_1",
      "sonya_up_2",
      "sonya_up_3"
    ],
    "normal_down": [
      "sonya_down_1",
      "sonya_down_2",
      "sonya_down_3"
    ],
    "stand_light": "sonya_neutral_1",
    "stand_heavy": "sonya_side_1",
    "crouch_light": "sonya_down_1",
    "crouch_heavy": "sonya_down_1",
    "jump_light": "sonya_jump_light",
    "jump_heavy": "sonya_jump_heavy",
    "special_neutral": "sonya_special_lasso",
    "special_side": "sonya_special_vocal_wave",
    "special_down": "sonya_special_pink_cloud",
    "special_up": "sonya_special_spotlight",
    "super": "sonya_super_love_song"
  },
  "movesetSummary": [
    "900 PV · Rapide · Chaîne Gatling 3 coups sur 4 Normaux (Neutre / Côté / Z=Haut / S=Bas)",
    "Espace = Saut · Arrière / S+Arrière = Garde · Shift+Q/D = Roulade · Shift (Air) = Air Dodge",
    "Clic Droit / E : Heart Lasso (Neutre) · Vocal Wave 3 hits (Q/D) · Nuage Rose 5s (S) · Spotlight Grapple (Z)",
    "Molette / F (100%) : Love Song Finale (Stun 5s + 1er combo +25%) · Clavier / Souris / Manette"
  ]
};

export const SONYA_MOVES: Record<string, MoveDef> = {
  "sonya_neutral_1": {
    "id": "sonya_neutral_1",
    "name": "Mic Punch 1",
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
    "damage": 32,
    "chipDamage": 0,
    "hitstun": 17,
    "blockstun": 10,
    "hitstop": 5,
    "pushbackHit": 3.5,
    "pushbackBlock": 3.5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 6,
    "meterGainBlock": 3,
    "meterGainWhiff": 2,
    "cancelable": true,
    "hitbox": {
      "offsetX": 28,
      "offsetY": -104,
      "width": 64,
      "height": 26
    }
  },
  "sonya_neutral_2": {
    "id": "sonya_neutral_2",
    "name": "Mic Punch 2",
    "category": "normal",
    "normalDir": "neutral",
    "gatlingStep": 2,
    "startup": 5,
    "active": 3,
    "recovery": 10,
    "totalFrames": 18,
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
        "fromFrame": 13,
        "spriteIndex": 4
      }
    ],
    "damage": 42,
    "chipDamage": 0,
    "hitstun": 19,
    "blockstun": 11,
    "hitstop": 6,
    "pushbackHit": 4.5,
    "pushbackBlock": 4,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 7,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "hitbox": {
      "offsetX": 30,
      "offsetY": -104,
      "width": 74,
      "height": 28
    }
  },
  "sonya_neutral_3": {
    "id": "sonya_neutral_3",
    "name": "Mic Smash 3",
    "category": "normal",
    "normalDir": "neutral",
    "gatlingStep": 3,
    "startup": 7,
    "active": 4,
    "recovery": 15,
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
    "damage": 65,
    "chipDamage": 0,
    "hitstun": 22,
    "blockstun": 14,
    "hitstop": 8,
    "pushbackHit": 9.5,
    "pushbackBlock": 7,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 3,
    "cancelable": true,
    "hitbox": {
      "offsetX": 32,
      "offsetY": -106,
      "width": 86,
      "height": 32
    }
  },
  "sonya_side_1": {
    "id": "sonya_side_1",
    "name": "Mic Throw 1",
    "category": "normal",
    "normalDir": "side",
    "gatlingStep": 1,
    "startup": 7,
    "active": 4,
    "recovery": 13,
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
        "fromFrame": 20,
        "spriteIndex": 5
      }
    ],
    "damage": 46,
    "chipDamage": 0,
    "hitstun": 19,
    "blockstun": 12,
    "hitstop": 6,
    "pushbackHit": 5,
    "pushbackBlock": 5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "whipVisual": {
      "reach": 146,
      "tipY": -94,
      "arc": "throw",
      "micTip": true
    },
    "hitbox": {
      "offsetX": 32,
      "offsetY": -104,
      "width": 126,
      "height": 28
    }
  },
  "sonya_side_2": {
    "id": "sonya_side_2",
    "name": "Mic Throw 2",
    "category": "normal",
    "normalDir": "side",
    "gatlingStep": 2,
    "startup": 8,
    "active": 4,
    "recovery": 15,
    "totalFrames": 27,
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
    "pushbackHit": 6,
    "pushbackBlock": 6,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 3,
    "cancelable": true,
    "whipVisual": {
      "reach": 168,
      "tipY": -90,
      "arc": "throw",
      "micTip": true
    },
    "hitbox": {
      "offsetX": 34,
      "offsetY": -106,
      "width": 148,
      "height": 30
    }
  },
  "sonya_side_3": {
    "id": "sonya_side_3",
    "name": "Mic Throw 3",
    "category": "normal",
    "normalDir": "side",
    "gatlingStep": 3,
    "startup": 9,
    "active": 5,
    "recovery": 18,
    "totalFrames": 32,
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
    "damage": 80,
    "chipDamage": 0,
    "hitstun": 24,
    "blockstun": 15,
    "hitstop": 9,
    "pushbackHit": 10.5,
    "pushbackBlock": 8,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 12,
    "meterGainBlock": 7,
    "meterGainWhiff": 3,
    "cancelable": true,
    "whipVisual": {
      "reach": 192,
      "tipY": -92,
      "arc": "throw",
      "micTip": true
    },
    "hitbox": {
      "offsetX": 34,
      "offsetY": -108,
      "width": 172,
      "height": 32
    }
  },
  "sonya_up_1": {
    "id": "sonya_up_1",
    "name": "Arc Whip 1",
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
    "pushbackHit": 3.5,
    "pushbackBlock": 4,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "whipVisual": {
      "reach": 118,
      "tipY": -162,
      "arc": "semicircle"
    },
    "hitbox": {
      "offsetX": -14,
      "offsetY": -168,
      "width": 118,
      "height": 102
    }
  },
  "sonya_up_2": {
    "id": "sonya_up_2",
    "name": "Arc Whip 2",
    "category": "normal",
    "normalDir": "up",
    "gatlingStep": 2,
    "startup": 6,
    "active": 5,
    "recovery": 13,
    "totalFrames": 24,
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
        "fromFrame": 16,
        "spriteIndex": 4
      },
      {
        "fromFrame": 20,
        "spriteIndex": 5
      }
    ],
    "damage": 54,
    "chipDamage": 0,
    "hitstun": 23,
    "blockstun": 13,
    "hitstop": 7,
    "pushbackHit": 4,
    "pushbackBlock": 5,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 9,
    "meterGainBlock": 5,
    "meterGainWhiff": 2,
    "cancelable": true,
    "whipVisual": {
      "reach": 132,
      "tipY": -174,
      "arc": "semicircle"
    },
    "hitbox": {
      "offsetX": -18,
      "offsetY": -178,
      "width": 132,
      "height": 110
    }
  },
  "sonya_up_3": {
    "id": "sonya_up_3",
    "name": "Arc Whip 3",
    "category": "normal",
    "normalDir": "up",
    "gatlingStep": 3,
    "startup": 7,
    "active": 6,
    "recovery": 17,
    "totalFrames": 30,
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
        "fromFrame": 25,
        "spriteIndex": 5
      }
    ],
    "damage": 74,
    "chipDamage": 0,
    "hitstun": 26,
    "blockstun": 15,
    "hitstop": 9,
    "pushbackHit": 6.5,
    "pushbackBlock": 6.5,
    "knockdown": true,
    "launchVy": -10.5,
    "hitLevel": "mid",
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 3,
    "cancelable": true,
    "whipVisual": {
      "reach": 146,
      "tipY": -184,
      "arc": "semicircle"
    },
    "hitbox": {
      "offsetX": -22,
      "offsetY": -188,
      "width": 146,
      "height": 116
    }
  },
  "sonya_down_1": {
    "id": "sonya_down_1",
    "name": "Whip Trip 1",
    "category": "normal",
    "normalDir": "down",
    "gatlingStep": 1,
    "startup": 7,
    "active": 4,
    "recovery": 14,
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
        "fromFrame": 16,
        "spriteIndex": 4
      },
      {
        "fromFrame": 21,
        "spriteIndex": 5
      }
    ],
    "damage": 42,
    "chipDamage": 0,
    "hitstun": 19,
    "blockstun": 12,
    "hitstop": 6,
    "pushbackHit": 4.5,
    "pushbackBlock": 5.5,
    "knockdown": false,
    "tripKnockdownDelay": 12,
    "wrapTrip": true,
    "hitLevel": "low",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": true,
    "whipVisual": {
      "reach": 148,
      "tipY": -16,
      "arc": "low"
    },
    "hitbox": {
      "offsetX": 30,
      "offsetY": -28,
      "width": 130,
      "height": 24
    }
  },
  "sonya_down_2": {
    "id": "sonya_down_2",
    "name": "Whip Trip 2",
    "category": "normal",
    "normalDir": "down",
    "gatlingStep": 2,
    "startup": 7,
    "active": 4,
    "recovery": 16,
    "totalFrames": 27,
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
    "damage": 54,
    "chipDamage": 0,
    "hitstun": 21,
    "blockstun": 13,
    "hitstop": 7,
    "pushbackHit": 5,
    "pushbackBlock": 6.5,
    "knockdown": false,
    "tripKnockdownDelay": 10,
    "wrapTrip": true,
    "hitLevel": "low",
    "meterGainHit": 10,
    "meterGainBlock": 5,
    "meterGainWhiff": 3,
    "cancelable": true,
    "whipVisual": {
      "reach": 164,
      "tipY": -15,
      "arc": "low"
    },
    "hitbox": {
      "offsetX": 32,
      "offsetY": -28,
      "width": 144,
      "height": 24
    }
  },
  "sonya_down_3": {
    "id": "sonya_down_3",
    "name": "Whip Takedown 3",
    "category": "normal",
    "normalDir": "down",
    "gatlingStep": 3,
    "startup": 8,
    "active": 5,
    "recovery": 21,
    "totalFrames": 34,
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
        "fromFrame": 20,
        "spriteIndex": 4
      },
      {
        "fromFrame": 27,
        "spriteIndex": 5
      }
    ],
    "damage": 76,
    "chipDamage": 0,
    "hitstun": 25,
    "blockstun": 14,
    "hitstop": 9,
    "pushbackHit": 6.5,
    "pushbackBlock": 7.5,
    "knockdown": true,
    "launchVy": -6.5,
    "wrapTrip": true,
    "hitLevel": "low",
    "meterGainHit": 12,
    "meterGainBlock": 6,
    "meterGainWhiff": 3,
    "cancelable": false,
    "whipVisual": {
      "reach": 182,
      "tipY": -14,
      "arc": "low"
    },
    "hitbox": {
      "offsetX": 32,
      "offsetY": -28,
      "width": 162,
      "height": 26
    }
  },
  "sonya_jump_light": {
    "id": "sonya_jump_light",
    "name": "Mic Strike",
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
    "damage": 50,
    "chipDamage": 0,
    "hitstun": 16,
    "blockstun": 12,
    "hitstop": 6,
    "pushbackHit": 5,
    "pushbackBlock": 4,
    "knockdown": false,
    "hitLevel": "high",
    "meterGainHit": 8,
    "meterGainBlock": 4,
    "meterGainWhiff": 2,
    "cancelable": false,
    "hitbox": {
      "offsetX": 22,
      "offsetY": -56,
      "width": 62,
      "height": 34
    }
  },
  "sonya_jump_heavy": {
    "id": "sonya_jump_heavy",
    "name": "Aerial Whip",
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
    "damage": 80,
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
    "whipVisual": {
      "reach": 126,
      "tipY": -22,
      "arc": "air"
    },
    "hitbox": {
      "offsetX": 24,
      "offsetY": -54,
      "width": 108,
      "height": 46
    }
  },
  "sonya_special_lasso": {
    "id": "sonya_special_lasso",
    "name": "Heart Lasso",
    "category": "special",
    "startup": 10,
    "active": 5,
    "recovery": 20,
    "totalFrames": 35,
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
        "fromFrame": 15,
        "spriteIndex": 3
      },
      {
        "fromFrame": 22,
        "spriteIndex": 4
      },
      {
        "fromFrame": 29,
        "spriteIndex": 5
      }
    ],
    "damage": 60,
    "chipDamage": 8,
    "hitstun": 28,
    "blockstun": 12,
    "hitstop": 8,
    "pushbackHit": 0,
    "pushbackBlock": 7,
    "pullTarget": true,
    "pullDistance": 84,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 12,
    "meterGainBlock": 5,
    "meterGainWhiff": 5,
    "cancelable": false,
    "whipVisual": {
      "reach": 206,
      "tipY": -88,
      "arc": "lasso"
    },
    "hitbox": {
      "offsetX": 34,
      "offsetY": -102,
      "width": 180,
      "height": 34
    }
  },
  "sonya_special_vocal_wave": {
    "id": "sonya_special_vocal_wave",
    "name": "Vocal Wave",
    "category": "special",
    "startup": 8,
    "active": 12,
    "recovery": 18,
    "totalFrames": 38,
    "spriteAnim": "sing",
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
        "fromFrame": 14,
        "spriteIndex": 3
      },
      {
        "fromFrame": 22,
        "spriteIndex": 4
      },
      {
        "fromFrame": 30,
        "spriteIndex": 5
      }
    ],
    "damage": 28,
    "chipDamage": 5,
    "multiHit": 3,
    "multiHitInterval": 4,
    "hitstun": 28,
    "blockstun": 10,
    "hitstop": 4,
    "pushbackHit": 2.2,
    "pushbackBlock": 3.2,
    "knockdown": false,
    "hitLevel": "mid",
    "meterGainHit": 5,
    "meterGainBlock": 3,
    "meterGainWhiff": 5,
    "cancelable": false,
    "vocalWaveVisual": {
      "range": 182,
      "height": 94
    },
    "hitbox": {
      "offsetX": 26,
      "offsetY": -124,
      "width": 180,
      "height": 94
    }
  },
  "sonya_special_pink_cloud": {
    "id": "sonya_special_pink_cloud",
    "name": "Pink Mist Cloud",
    "category": "special",
    "startup": 12,
    "active": 2,
    "recovery": 10,
    "totalFrames": 24,
    "spriteAnim": "sing",
    "spriteTimeline": [
      {
        "fromFrame": 0,
        "spriteIndex": 0
      },
      {
        "fromFrame": 5,
        "spriteIndex": 1
      },
      {
        "fromFrame": 12,
        "spriteIndex": 2
      },
      {
        "fromFrame": 15,
        "spriteIndex": 3
      },
      {
        "fromFrame": 19,
        "spriteIndex": 4
      },
      {
        "fromFrame": 22,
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
    "meterGainWhiff": 5,
    "cancelable": false,
    "spawnsPinkCloud": {
      "duration": 300,
      "radiusX": 118,
      "height": 154
    },
    "hitbox": null
  },
  "sonya_special_spotlight": {
    "id": "sonya_special_spotlight",
    "name": "Spotlight Grapple",
    "category": "special",
    "usableInAir": true,
    "startup": 6,
    "active": 14,
    "recovery": 16,
    "totalFrames": 36,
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
        "fromFrame": 13,
        "spriteIndex": 3
      },
      {
        "fromFrame": 21,
        "spriteIndex": 4
      },
      {
        "fromFrame": 29,
        "spriteIndex": 5
      }
    ],
    "damage": 25,
    "chipDamage": 4,
    "hitstun": 16,
    "blockstun": 10,
    "hitstop": 5,
    "pushbackHit": 7,
    "pushbackBlock": 6,
    "knockdown": false,
    "hitLevel": "mid",
    "invulnFrames": 10,
    "takeoffFrame": 6,
    "spotlightGrapple": {
      "anchorOffsetY": -228,
      "launchSpeedX": 8.8,
      "launchSpeedY": -16.8
    },
    "meterGainHit": 6,
    "meterGainBlock": 3,
    "meterGainWhiff": 5,
    "cancelable": false,
    "hitbox": {
      "offsetX": -12,
      "offsetY": -146,
      "width": 64,
      "height": 88
    }
  },
  "sonya_super_love_song": {
    "id": "sonya_super_love_song",
    "name": "LOVE SONG FINALE",
    "category": "super",
    "meterCost": 100,
    "startup": 10,
    "active": 8,
    "recovery": 24,
    "totalFrames": 42,
    "spriteAnim": "sing",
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
        "fromFrame": 18,
        "spriteIndex": 3
      },
      {
        "fromFrame": 26,
        "spriteIndex": 4
      },
      {
        "fromFrame": 35,
        "spriteIndex": 5
      }
    ],
    "damage": 45,
    "chipDamage": 18,
    "hitstun": 300,
    "blockstun": 16,
    "hitstop": 12,
    "pushbackHit": 4,
    "pushbackBlock": 9,
    "knockdown": false,
    "hitLevel": "mid",
    "invulnFrames": 14,
    "superFlashFrames": 24,
    "charmStunFrames": 300,
    "loveSongSuperWave": true,
    "meterGainHit": 0,
    "meterGainBlock": 0,
    "meterGainWhiff": 0,
    "cancelable": false,
    "hitbox": {
      "offsetX": 24,
      "offsetY": -148,
      "width": 260,
      "height": 132
    }
  }
};
