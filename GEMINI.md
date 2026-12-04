# Règles d’animation et de rendu 3D

Ces consignes couvrent les animations de combat TypeScript, les acteurs VRM et les assets créés dans Blender.

- **Rendu runtime** : les combattants sont rendus en VRM 3D avec WebGL2. Ne pas ajouter de rendu de combat Canvas 2D ni de repli sur spritesheet. Si WebGL2 est indisponible, l’application affiche `#webgl-error-overlay`.
- **Clips de combat** : chaque personnage possède ses clips dans `src/characters/<perso>/clips.ts`. Chaque coup a un clip dédié, référencé dans `MOVE_CLIP_MAP`; ne partage pas un clip de combat entre des coups ou des personnages. Les poses couvrent le repos, l’anticipation, l’impact et le suivi du mouvement, en accord avec les frames de `data.ts`.
- **Mocap** : `MOVE_MOCAP_MAP` doit couvrir tous les coups. La bibliothèque `ual_combat.glb` sert aux états neutres (repos, déplacements, saut, hitstun, KO et victoire), jamais aux attaques.
- **Armes et accessoires** : repositionne les armes et compagnons après `mixer.update()` et `vrm.update()` afin qu’ils restent alignés sur les os pendant toute l’animation.
- **Principes de pose** : privilégie une ligne d’action asymétrique, une anticipation lisible, un accent d’impact et un follow-through avec retombée. Utilise l’interpolation adaptée au mouvement dans les clips; ne force pas l’interpolation constante sur les animations runtime.
- **Assets Blender** : garde les scripts de génération dans `tools/`, les sources dans `assets_src/` et les assets runtime dans `public/assets/`. Le pipeline d’optimisation conserve les extensions `VRMC_*` et n’utilise pas Draco.

Pour ajouter un coup, complète le clip dédié dans `src/characters/<perso>/clips.ts`, son entrée dans `MOVE_CLIP_MAP`, puis le `MoveDef` dans `data.ts`. Lance `npm test` pour vérifier l’exhaustivité des clips.
