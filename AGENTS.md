# AGENTS.md

Jeu de combat 2D/3D dans le navigateur (« SF-PROTO 2D — Love Song ») : 5 personnages jouables
(Sonya/Aphrodite, Charlotte/Apollon, Yù/Artémis, Aaren X Bimi/Koglog, Ryu), 5 arènes, modes PvE / 2 joueurs local /
Entraînement / PvP en ligne (WebRTC rollback). Interface et commentaires en français.

## Stack & commandes

- JavaScript vanilla, **aucun bundler ni transpileur**. Canvas 2D + Three.js `0.187` et
  `@pixiv/three-vrm` `3.6` (VRM 1.0) chargés via `<script type="importmap">` depuis `node_modules`.
- Node 22 (serveur et tests uniquement : `node:test`, `http`, `fs`). Aucune CI : « c'est vert »
  signifie que `npm test` passe.
- `npm install` — obligatoire : `node_modules/` est ignoré par git mais sert le jeu.
- `npm start` → http://localhost:8080 (sert le jeu **et** le signaling WebRTC, zéro dépendance).
  Variantes : `npm run signal` (port 8787), `node tools/signaling_server.js --port=9000`.
- `npm test` — toutes les suites listées dans le script `test` de `package.json`.
  Une seule suite : `node --test tests/<fichier>.test.mjs`. Sous-ensemble 3D : `npm run test:3d`.
- Aucune étape de build : ouvrir le jeu via le serveur (ES modules + importmap ; `file://` ne
  fonctionne pas). `npm run optimize-assets` convertit jpg/png → webp et génère les `*.opt.vrm`
  (exige `ffmpeg`).

## Architecture

- `index.html` : shell UI complet, importmap, et **ordre de chargement** des 20 scripts avec
  cache-busting `?v=N`. Incrémenter le `?v=` du fichier touché (des tests le vérifient).
- Scripts classiques (namespace `window.SF`, ordre imposé par les `defer`) :
  `constants` → `moves_yu` → `moves_aaren` → `moves` → `characters` → `stages` → `engine` → `netcode` →
  `training` → `ai` → `input` → `audio` → `vfx2d` → `fighters2d` → `hud` → `renderer` → `main`
  (`main.js` démarre sur `DOMContentLoaded`).
- Modules ESM (Three.js) : `src/vrm_stage.mjs` (scène multi-VRM, acteurs, `MOVE_MOCAP_MAP`
  agrégé), `src/{sonya,charlotte,yu,aaren}_fx3d.mjs` (FX d'armes, masques et Bimi), `src/clips_kit.mjs`
  + `src/clips_{sonya,charlotte,yu,aaren}.mjs` (animation procédurale d'un clip par coup : 95 clips uniques).
- `src/vrm_stage.mjs` charge aussi la clé `charles` (`CharlesV1.opt.vrm`) pendant les 10 s du
  Super de Charlotte : ce n'est pas un personnage sélectionnable, il ne doit pas entrer dans
  `characters.js` ni dans `SUPPORTED_VRM_CHARS`.
- `style.css` : toute l'UI hors Canvas. `debug.html` : page de diagnostic standalone (charge un
  sous-ensemble de scripts, versions `?v=` propres — ne pas la prendre pour référence).
- `assets/` : VRM (`.vrm` complet + `.opt.vrm` allégé), GLB de FX, sprites (`*.png|webp` +
  `*_sheet.js`), arènes, motions de capture `ual_*.glb|gltf`. Les 5 VRM (`SonyaV2`,
  `CharlotteV1`, `CharlesV1`, `YUV1`, `Aaren`) ont chacun leur `.opt.vrm` généré par
  `npm run optimize-assets`, avec repli sur le `.vrm` complet.
- `tools/` : `signaling_server.js` (statique + signaling SSE), `optimize_assets.js`, scripts
  Blender Python de génération/rendu des FX et sprite sheets.

## Invariants à ne pas casser

- `SUPPORTED_VRM_CHARS = {'sonya','charlotte','yu','aaren'}` : ces quatre-là restent rendus en VRM 3D.
  `ryu` est volontairement un combattant 2D procédural. La sprite 2D n'est qu'un **repli** si
  WebGL/GLB est indisponible — ne jamais rétablir un rendu 2D par défaut.
- Chaque coup possède son clip dédié dans `clips_<perso>.mjs` ; aucun clip de combat partagé
  entre deux coups ou deux personnages (`tests/clips_3d.test.mjs`).
- `MOVE_MOCAP_MAP` doit rester exhaustif ; les props d'arme sont repositionnés **après**
  `mixer.update()` / `vrm.update()`. La mocap UAL est réservée aux états neutres (idle, marche,
  saut, hitstun, KO, victoire), jamais aux coups.
- Une URL VRM absente ne se voit qu'à l'exécution (repli sprite ou mannequin stylisé), pas au
  test : vérifier l'existence du fichier dans `assets/models/` avant de changer les chemins.

## Recette : ajouter un coup

1. Entrée dans le `MOVE_CLIP_MAP` du personnage (`src/clips_<perso>.mjs`) + sa recette de poses.
2. Entrée dans les moves du personnage (`src/moves.js`, `src/moves_yu.js` ou `src/moves_aaren.js`).
3. `npm test` — `tests/clips_3d.test.mjs` refuse un clip partagé ou manquant.

## Conventions

- Les règles d'animation détaillées (poses asymétriques Blender, anticipation/smear/follow-through,
  squash & stretch, after-images, hitstop, `spriteTimeline`) sont dans **`GEMINI.md`** : les
  respecter pour tout travail sur le rendu ou les clips.
- Toute nouvelle suite `tests/*.test.{js,mjs}` doit être ajoutée au script `test` de
  `package.json`. Plusieurs tests lisent les sources avec `fs.readFileSync` (pas d'import réel
  des modules Three) : les assertions portent souvent sur le texte du fichier.
- `tests/headless_debug.js` et `tests/sim_yu_combat.js` sont des harnais manuels
  (`node tests/<fichier>`), pas des suites : ne pas les brancher dans `npm test`.
- Ne pas ajouter de dépendance runtime ; garder `tools/signaling_server.js` sans dépendance.

## État courant (à vérifier avec `git status`)

Refactorisation en cours et non commitée : les clips de combat ont été extraits de
`vrm_stage.mjs` vers `clips_kit.mjs` + `clips_<perso>.mjs`. Ces 4 modules et
`tests/clips_3d.test.mjs` sont encore **non suivis par git** : les committer avant toute
opération de nettoyage (`git clean`, clone), sinon le jeu ne démarre plus.
