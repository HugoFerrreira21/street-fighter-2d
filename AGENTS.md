# AGENTS.md

Jeu de combat 3D dans le navigateur (« SF-PROTO 3D ») : 4 personnages jouables
(Sonya/Aphrodite, Charlotte/Apollon, Yù/Artémis, Aaren X Bimi/Koglog), 3 arènes 3D Blender, modes
PvE / 2 joueurs local / Entraînement / PvP en ligne (WebRTC rollback, désactivé en démo).
Interface et commentaires en français. Rendu **WebGL2 obligatoire** (pas de repli 2D).

## Stack & commandes

- **Vite + TypeScript strict + Vitest**. Three.js `0.187` et `@pixiv/three-vrm` `3.6` (VRM 1.0).
- `npm install` — obligatoire (`node_modules/` est ignoré par git).
- `npm run dev` → serveur Vite sur http://localhost:5173.
- `npm run build` → `tsc --noEmit && vite build` → `dist/` prêt pour itch.io / Cloudflare Pages.
- `npm run preview` → sert le build `dist/` localement.
- `npm test` → Vitest (`vitest run`), 15 fichiers `.test.ts`. Aucune CI.
- E2E headless (Playwright, sert `dist/`) : `E2E_GPU=1 node tests/e2e/run_e2e.mjs --tier=all`
  (`--filter=<id>`, `--timeout=<ms>`). `E2E_GPU=1` rend via le vrai GPU (D3D11) au lieu de
  SwiftShader — indispensable, ~49 fps en combat contre 0,3 fps en SwiftShader.
  Hook de debug exposé par l'app : `window.__sfGame` (orchestrateur, `fightEngine`, `debugStep(n)`).
- E2E parallèle (recommandé, ~2-2,5× plus rapide) : `E2E_GPU=1 npm run e2e:parallel -- --workers=3`
  (`--report=<json>`, `--deadline-min=<m>`). `tests/e2e/run_parallel.mjs` lance N shards round-robin
  de `run_e2e.mjs` (`--shard=i/N`), chacun avec son serveur éphémère + Chromium ; logs préfixés
  `[W<i>]`, rapports fusionnés par le driver, exit != 0 dès qu'un test échoue. Un shard vide
  n'est pas un échec. 3 workers = compromis optimal sur GPU intégré (rendu D3D11 partagé).
- `npm start` / `npm run signal` → serveur statique + signaling WebRTC zéro dépendance
  (`tools/signaling_server.js`, port 8080/8787).
- `npm run optimize-assets` → `tools/optimize_assets.mjs` : recompression Meshopt + WebP des
  VRM/FX/stages (préserve les extensions `VRMC_*`, jamais de Draco).

## Architecture

```
index.html                  → un seul <script type="module" src="/src/main.ts">
src/
├── main.ts                 → bootstrap UI (sélection perso/arène, navigation écrans, settings)
├── core/                   → moteur de jeu TypeScript (logique pure, déterministe 60 FPS)
│   ├── constants.ts        → 88 constantes (physique, règles, mécaniques par perso)
│   ├── types.ts            → tous les types (InputState, HitboxRect, MoveDef, FighterRuntimeState…)
│   ├── engine.ts           → simulation combat (hitboxes, projectiles, phases, snapshots rollback)
│   ├── netcode.ts          → rollback WebRTC (encode binaire inputs, RollbackSession)
│   ├── ai.ts               → IA tactique (3 niveaux)
│   ├── input.ts            → clavier/souris/manette + buffer d'inputs
│   ├── audio.ts            → Web Audio (SFX procéduraux + BGM)
│   └── training.ts         → mode entraînement (mannequin configurable)
├── characters/             → architecture plugin par personnage
│   ├── types.ts            → contrat CharacterPlugin<TExtraState>
│   ├── registry.ts         → registre central (CHARACTER_PLUGINS, ALL_MOVES, ALL_MOVE_CLIP_MAP)
│   ├── clips_kit.ts        → construction procédurale de clips d'animation
│   ├── fx3d_kit.ts         → kit FX 3D partagé
│   └── {sonya,charlotte,yu,aaren}/
│       ├── data.ts         → métadonnées + MoveDef (frame data pure)
│       ├── logic.ts        → hooks de gameplay spécifiques au perso
│       ├── clips.ts        → clips d'animation dédiés (un clip par coup, 95 au total)
│       ├── fx3d.ts        → gestionnaire FX 3D (armes, masques, compagnon Bimi)
│       └── index.ts        → assemblage du plugin
├── render/                 → moteur de rendu 3D « Vitrine Anime » HD
│   ├── quality.ts          → presets Bas/Moyen/Haut (DPR, ombres, bloom, particules)
│   ├── camera_director.ts  → camera 2.5D (FOV 18°, PIXELS_PER_METER=114) + cinématique Super
│   ├── post_fx.ts          → EffectComposer + UnrealBloomPass (threshold 0.88) + OutputPass
│   ├── stage3d_manager.ts  → chargement GLB arène (cache, ombres, FogExp2, spots)
│   ├── vrm_stage.ts        → chargement des assets et gestion de la scène MultiVRMStage
│   ├── vrm_stage_actors.ts → combattants VRM, compagnon de Charlotte et clones de Yù
│   ├── vrm_stage_animation.ts → cartes mocap, retargeting UAL et accessoires procéduraux
│   ├── vrm_stage_types.ts  → types partagés entre les acteurs et la scène
│   ├── hud_overlay.ts      → HUD 2D sur canvas overlay (barres, roue masques Yù, debug)
│   └── index.ts
└── stages/
    └── stages.data.ts      → 3 arènes (métadonnées, lighting 3D, modèle GLB, vignette WebP)
public/assets/              → assets runtime optimisés (VRM .opt.vrm, GLB stages/FX, WebP sprites)
assets_src/                 → sources brutes (VRM non optimisés, GLB _raw, JPG, sprites PNG)
tools/
├── signaling_server.js     → serveur statique + signaling SSE WebRTC (zéro dépendance)
├── optimize_assets.mjs     → pipeline gltf-transform (meshopt + WebP, préserve VRMC_*)
├── stages/                 → scripts Blender 5.3 de génération des 3 arènes
└── *.py                    → scripts Blender FX/personnages/sprites
tests/                      → 15 fichiers .test.ts (Vitest) + e2e/ (Playwright)
```

## Invariants à ne pas casser

- `DEMO_CONFIG.roster = ['sonya','charlotte','yu','aaren']` : 4 persos, **pas de Ryu** (supprimé en M1).
  `DEMO_CONFIG.onlineEnabled = false` : le bouton « En ligne » est masqué en démo.
- `SUPPORTED_VRM_CHARS = {'sonya','charlotte','yu','aaren'}` : rendus en VRM 3D temps réel.
  **Aucun repli 2D** : si WebGL2 est indisponible, afficher `#webgl-error-overlay`.
- Chaque coup possède son clip dédié dans `clips.ts` du perso ; aucun clip partagé
  (`tests/clips_3d.test.ts` le vérifie).
- `MOVE_MOCAP_MAP` exhaustif ; props d'arme repositionnés **après** `mixer.update()` / `vrm.update()`.
  La mocap UAL (`ual_combat.glb`) est réservée aux états neutres (idle, marche, saut, hitstun, KO, victoire).
- `PIXELS_PER_METER = 114` : toute conversion monde 3D ↔ HUD 2D passe par cette constante
  (`CameraDirector.worldToHudScreen`).
- Charles (`CharlesV1.opt.vrm`) n'est pas sélectionnable : PNJ invoqué par le Super de Charlotte (10 s).

## Recette : ajouter un coup

1. Entrée dans le `MOVE_CLIP_MAP` du perso (`src/characters/<perso>/clips.ts`) + recette de poses.
2. Entrée dans les moves du perso (`src/characters/<perso>/data.ts`).
3. `npm test` — `tests/clips_3d.test.ts` refuse un clip partagé ou manquant.

## Conventions

- Les règles d'animation (poses asymétriques, anticipation/smear/follow-through, squash & stretch,
  after-images, hitstop) sont dans **`GEMINI.md`** : les respecter pour tout travail sur le rendu.
- TypeScript **strict** (`noUnusedLocals`, `noUnusedParameters`) : `npm run build` fait `tsc --noEmit`.
- `tests/` est exclu du `tsconfig.json` (build) mais inclus dans `vitest.config.ts`.
- Ne pas ajouter de dépendance runtime ; `tools/signaling_server.js` reste zéro dépendance.
- Les assets runtime vont dans `public/assets/` ; les sources brutes dans `assets_src/` (hors `public/`).
