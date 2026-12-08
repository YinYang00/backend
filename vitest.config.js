import os from 'node:os';
import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Testele folosesc aceeasi baza de date, deci ruleaza pe rand.
    fileParallelism: false,
    // Migrarile ruleaza o data, inainte de toate testele; tabelele se golesc
    // inaintea fiecarui test.
    globalSetup: ['tests/setup/global-setup.js'],
    setupFiles: ['tests/setup/goleste-tabele.js'],
    // Imaginile incarcate in teste ajung intr-un director temporar, nu in
    // uploads/ din proiect.
    env: {
      UPLOADS_DIR: path.join(os.tmpdir(), 'campus-sports-booking-uploads-test'),
    },
  },
});
