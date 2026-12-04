import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'assets_src'],
    passWithNoTests: true,
    environment: 'node',
    // Réutilise les workers entre fichiers au lieu d'en relancer un neuf par
    // fichier (~7 s gagnés par run sur 15 fichiers ; recommandation affichée
    // par Vitest lui-même en fin de run).
    isolate: false,
    // Les tests de clips/VRM rejouent ~95 clips et décodent de vrais assets
    // binaires : sous contention CPU (E2E en parallèle), ils dépassent le
    // timeout par défaut de 5 s. 15 s garde un garde-fou contre les hangs.
    testTimeout: 15000,
  },
});
