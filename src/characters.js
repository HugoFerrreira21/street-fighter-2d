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
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CHARACTERS;
  } else {
    root.SF = root.SF || {};
    root.SF.CHARACTERS = CHARACTERS;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
