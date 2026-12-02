(function (root) {
  'use strict';

  /**
   * Roster des personnages jouables.
   * Chaque personnage definit ses stats, sa palette, son flag hasNose (pour la Brume Rose)
   * et le mapping vers ses coups dans MOVES.
   */
  const CHARACTERS = {
    sonya: {
      id: 'sonya',
      name: 'SONYA',
      subtitle: 'Love Song · Whip Zoner',
      archetype: 'Whip Zoner',
      maxHealth: 900,
      walkForwardSpeed: 7.2,
      walkBackwardSpeed: 5.8,
      jumpVelocity: -18.8,
      jumpForwardSpeed: 5.8,
      jumpBackwardSpeed: 4.8,
      hasNose: true,
      color: '#f472b6',
      accent: '#fbcfe8',
      secondary: '#1e293b',
      hairColor: '#f3d285',
      skinColor: '#a97452',
      moves: {
        // 4 Normaux Gatling (3 coups max par chaine libre)
        normal_neutral: ['sonya_neutral_1', 'sonya_neutral_2', 'sonya_neutral_3'],
        normal_side: ['sonya_side_1', 'sonya_side_2', 'sonya_side_3'],
        normal_up: ['sonya_up_1', 'sonya_up_2', 'sonya_up_3'],
        normal_down: ['sonya_down_1', 'sonya_down_2', 'sonya_down_3'],
        // Compatibilite touches classiques J/K et IA
        stand_light: 'sonya_neutral_1',
        stand_heavy: 'sonya_side_1',
        crouch_light: 'sonya_down_1',
        crouch_heavy: 'sonya_down_1',
        jump_light: 'sonya_jump_light',
        jump_heavy: 'sonya_jump_heavy',
        // 4 Speciaux directionnels
        special_neutral: 'sonya_special_lasso',
        special_side: 'sonya_special_vocal_wave',
        special_down: 'sonya_special_pink_cloud',
        special_up: 'sonya_special_spotlight',
        // Super Art (100% jauge)
        super: 'sonya_super_love_song',
      },
      summary: [
        '900 PV · Rapide · Chaîne Gatling 3 coups sur 4 Normaux (Neutre / Côté / Z=Haut / S=Bas)',
        'Espace = Saut · Arrière / S+Arrière = Garde · Shift+Q/D = Roulade · Shift (Air) = Air Dodge',
        'Clic Droit / E : Heart Lasso (Neutre) · Vocal Wave 3 hits (Q/D) · Nuage Rose 5s (S) · Spotlight Grapple (Z)',
        'Molette / F (100%) : Love Song Finale (Stun 5s + 1er combo +25%) · Clavier / Souris / Manette',
      ],
    },

    charlotte: {
      id: 'charlotte',
      name: 'CHARLOTTE',
      subtitle: 'Apollon · Twin-Blade Dancer',
      archetype: 'Twin-Blade Dancer',
      maxHealth: 940,
      walkForwardSpeed: 7.0,
      walkBackwardSpeed: 5.6,
      jumpVelocity: -18.6,
      jumpForwardSpeed: 5.8,
      jumpBackwardSpeed: 4.7,
      hasNose: true,
      color: '#60a5fa',
      accent: '#e0f2fe',
      secondary: '#18181b',
      hairColor: '#d6bfa9',
      skinColor: '#f5d5c6',
      moves: {
        // 4 Normaux Gatling (3 coups max par chaine libre)
        normal_neutral: ['charlotte_neutral_1', 'charlotte_neutral_2', 'charlotte_neutral_3'],
        normal_side: ['charlotte_side_1', 'charlotte_side_2', 'charlotte_side_3'],
        normal_up: ['charlotte_up_1', 'charlotte_up_2', 'charlotte_up_3'],
        normal_down: ['charlotte_down_1', 'charlotte_down_2', 'charlotte_down_3'],
        // Compatibilite touches classiques J/K et IA
        stand_light: 'charlotte_neutral_1',
        stand_heavy: 'charlotte_side_1',
        crouch_light: 'charlotte_down_1',
        crouch_heavy: 'charlotte_down_1',
        jump_light: 'charlotte_jump_light',
        jump_heavy: 'charlotte_jump_heavy',
        // 4 Speciaux directionnels
        special_neutral: 'charlotte_special_pierce',
        special_side: 'charlotte_special_boomerang',
        special_down: 'charlotte_special_counter',
        special_up: 'charlotte_special_sky_blade',
        // Super Art (100% jauge)
        super: 'charlotte_super_duo',
      },
      summary: [
        '940 PV · Agile · Chaîne Gatling 3 coups sur 4 Normaux (Slashs / Long Slashs / Pirouette Z / Glissade S)',
        'Espace = Saut · Arrière / S+Arrière = Garde · Shift+Q/D = Roulade · Shift (Air) = Air Dodge',
        'Clic Droit / E : Double Estoc Brise-Garde (Neutre) · Boomerang (Q/D) · Contre & Riposte (S) · Lame Céleste Sol/Air (Z)',
        'Molette / F (100%) : Invocation Charles (10s : tu contrôles Charles +20% vit / +25% dég / 0 PV perdus, protège Charlotte qui le buff !)',
      ],
    },

    ryu: {
      id: 'ryu',
      name: 'RYU-PROTO',
      subtitle: 'Shotokan · Équilibré',
      archetype: 'All-Rounder',
      maxHealth: 1000,
      walkForwardSpeed: 6.4,
      walkBackwardSpeed: 5.2,
      jumpVelocity: -18.2,
      jumpForwardSpeed: 5.4,
      jumpBackwardSpeed: 4.4,
      hasNose: true,
      color: '#38bdf8',
      accent: '#e0f2fe',
      secondary: '#0f172a',
      hairColor: '#1e293b',
      skinColor: '#e0f2fe',
      moves: {
        stand_light: 'stand_light',
        stand_heavy: 'stand_heavy',
        crouch_light: 'crouch_light',
        crouch_heavy: 'crouch_heavy',
        jump_light: 'jump_light',
        jump_heavy: 'jump_heavy',
        special_neutral: 'special_fireball',
        special_up: 'special_uppercut',
        special_down: 'special_kick',
        super: 'super_beam',
      },
      summary: [
        '1000 PV · Équilibré · Classique Street Fighter · Clavier / Souris / Manette',
        'Clic G (ou J/K) : Normaux · Arrière / S+Arrière = Garde · Shift+Q/D = Roulade · Shift (Air) = Air Dodge',
        'Clic Droit (ou E/L) : Hadouken · Z+Spécial : Shoryuken · S+Spécial : Tatsumaki · Molette / F : Super',
      ],
    },

    yu: {
      id: 'yu',
      name: 'YÙ',
      subtitle: 'Artémis · The Huntress',
      archetype: 'Archer Zoner',
      maxHealth: 880,
      walkForwardSpeed: 6.8,
      walkBackwardSpeed: 5.4,
      jumpVelocity: -18.5,
      jumpForwardSpeed: 5.6,
      jumpBackwardSpeed: 4.6,
      hasNose: true,
      color: '#34d399',
      accent: '#a7f3d0',
      secondary: '#064e3b',
      hairColor: '#3d2817',
      skinColor: '#d4a574',
      moves: {
        // 4 Normaux à chaîne libre (3 coups max, chacun avec son animation)
        normal_neutral: ['yu_neutral_1', 'yu_neutral_2', 'yu_neutral_3'], // flèche simple qui retombe
        normal_side: ['yu_side_1', 'yu_side_2', 'yu_side_3'], // corps à corps à l'arc puis bout portant
        normal_up: ['yu_up_1', 'yu_up_2', 'yu_up_3'], // pluie de flèches
        normal_down: ['yu_down'], // roue crantée des 4 masques (choix directionnel)
        // Compatibilite touches classiques J/K et IA
        stand_light: 'yu_neutral_1',
        stand_heavy: 'yu_side_1',
        crouch_light: 'yu_neutral_1',
        crouch_heavy: 'yu_side_1',
        jump_light: 'yu_jump_light',
        jump_heavy: 'yu_jump_heavy',
        // 4 Spéciaux par masque : le masque porté décide du coup exécuté
        special_neutral: {
          byMask: ['yu_bear_neutral', 'yu_wolf_neutral', 'yu_eagle_neutral', 'yu_fox_neutral'],
        },
        special_side: {
          byMask: ['yu_bear_side', 'yu_wolf_side', 'yu_eagle_side', 'yu_fox_side'],
        },
        special_down: {
          byMask: ['yu_bear_down', 'yu_wolf_down', 'yu_eagle_down', 'yu_fox_down'],
        },
        special_up: {
          byMask: ['yu_bear_up', 'yu_wolf_up', 'yu_eagle_up', 'yu_fox_up'],
        },
        // Super Art (100% jauge) — Pluie des 4 Masques, 4 vagues sur 4,5 s
        super: 'yu_super_four_masks',
      },
      summary: [
        '880 PV · Archère · Chaîne Gatling 3 coups sur 4 Normaux (Flèche / Arc au corps à corps / Pluie / Roue des masques)',
        'Normal Bas = roue crantée : choisis Ours (Haut), Loup (Droite), Aigle (Bas) ou Renard (Gauche). Un masque tient 5 s puis se brise pour le round',
        'Chaque masque change les 4 Spéciaux : Ours = flèche lourde rechargeable (dos) & impact brise-élan · Loup = double tir rapide & perce-bouclier',
        'Aigle = flèches guidées, volée chercheuse & cloche · Renard = mirage, feinte dans le dos, clone leurre & double fantomatique',
        'Molette / F (100%) : Pluie des 4 Masques — invincibilité au démarrage puis 4 vagues (Renard → Loup → Aigle → Ours)',
      ],
    },

    aaren: {
      id: 'aaren',
      name: 'AAREN',
      subtitle: 'Koglog · Shadow Symbiote',
      archetype: 'Symbiote Rushdown',
      maxHealth: 880,
      walkForwardSpeed: 6.9,
      walkBackwardSpeed: 5.5,
      jumpVelocity: -18.4,
      jumpForwardSpeed: 5.7,
      jumpBackwardSpeed: 4.6,
      hasNose: true,
      color: '#a855f7',
      accent: '#e9d5ff',
      secondary: '#1e1038',
      hairColor: '#a68c74',
      skinColor: '#dec8b2',
      moves: {
        // 4 Normaux Gatling (3 coups max par chaine libre)
        normal_neutral: ['aaren_neutral_1', 'aaren_neutral_2', 'aaren_neutral_3'],
        normal_side: ['aaren_side_1', 'aaren_side_2', 'aaren_side_3'],
        normal_up: ['aaren_up_1', 'aaren_up_2', 'aaren_up_3'],
        normal_down: ['aaren_down_1', 'aaren_down_2', 'aaren_down_3'],
        // Compatibilite touches classiques J/K et IA
        stand_light: 'aaren_neutral_1',
        stand_heavy: 'aaren_side_1',
        crouch_light: 'aaren_down_1',
        crouch_heavy: 'aaren_down_1',
        jump_light: 'aaren_jump_light',
        jump_heavy: 'aaren_jump_heavy',
        // Speciaux directionnels
        special_neutral: 'aaren_special_spit',
        special_side: 'aaren_special_shield',
        special_down: 'aaren_special_counter',
        special_up: 'aaren_special_trampoline',
        // Super Art (100% jauge) — Fusion de Koglog
        super: 'aaren_super_koglog',
        // Normaux transformes pendant Fusion de Koglog
        koglog_neutral: 'aaren_koglog_neutral',
        koglog_side: 'aaren_koglog_side',
        koglog_up: 'aaren_koglog_up',
        koglog_down: 'aaren_koglog_down',
      },
      summary: [
        '880 PV · Symbiote · Chaîne Gatling 3 coups sur 4 Normaux (Frappe tentaculaire / Masse d’encre allongée / Geyser noir / Flaque balayeuse)',
        'Passif : Bimi attaque en restant lié à Aaren — grande allonge + ralentissement, mais la hurtbox de Bimi reste vulnérable',
        'Clic Droit / E : Crachat visqueux ralentissant (Neutre) · Bouclier en arc de cercle 2 PV (Côté) · Gueule gloutonne (S) · Trampoline visqueux Sol (Z)',
        'Molette / F (100%) : FUSION DE KOGLOG (4,5s : +25% vitesse, normaux Koglog dévastateurs, 12f vulnérabilité en sortie)',
      ],
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CHARACTERS;
  } else {
    root.SF = root.SF || {};
    root.SF.CHARACTERS = CHARACTERS;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
