import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(
  new URL('../scripts/check-branch-name.js', import.meta.url),
);

/**
 * Ruleaza scriptul ca proces separat, cum il ruleaza hook-ul si CI-ul.
 * @param {...string} branchuri
 * @returns {import('node:child_process').SpawnSyncReturns<string>}
 */
function checkBranch(...branchuri) {
  return spawnSync('node', [SCRIPT, ...branchuri], { encoding: 'utf8' });
}

describe('scripts/check-branch-name.js', () => {
  it('accepta branch-ul de versiune mvp', () => {
    const rezultat = checkBranch('mvp');

    expect(rezultat.status).toBe(0);
  });

  it('accepta branch-ul unui tichet si branch-ul versiunii v1.0', () => {
    const rezultat = checkBranch('YT-32-crud-facilitati-backend', 'v1.0');

    expect(rezultat.status).toBe(0);
  });

  it('respinge push-ul pe main', () => {
    const rezultat = checkBranch('mvp', 'main');

    expect(rezultat.status).toBe(1);
    expect(rezultat.stderr).toContain('Nu se lucreaza direct pe "main"');
  });

  it.each(['v1', 'v1.0.1', 'MVP', 'mvp-2'])(
    'respinge numele de versiune %s, care nu are forma mvp sau v<major>.<minor>',
    (branch) => {
      expect(checkBranch(branch).status).toBe(1);
    },
  );

  it('respinge un push cu mai multe branch-uri daca unul are nume gresit', () => {
    const rezultat = checkBranch('YT-106-branch-uri-de-versiune', 'test');

    expect(rezultat.status).toBe(1);
    expect(rezultat.stderr).toContain('"test" nu respecta conventia');
  });
});
