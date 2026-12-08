// Verifica faptul ca numele branch-ului contine cheia si titlul tichetului
// Jira, de exemplu: YT-32-crud-facilitati-backend, sau ca este branch-ul unei
// versiuni (mvp, v1.0).
// Primeste unul sau mai multe nume ca argumente: hook-ul pre-push trimite
// branch-urile pe care se face push, iar workflow-ul GitHub Actions branch-ul
// PR-ului. Fara argumente (`npm run check:branch`) verifica branch-ul curent.
import { execSync } from 'node:child_process';

const BRANCH_PATTERN = /^YT-\d+(-[a-z0-9]+)+$/;
// Branch-urile versiunilor livrate (Laboratorul 11): mvp, v1.0, v2.1 etc.
const VERSIUNE_PATTERN = /^(mvp|v\d+\.\d+)$/;
const PROTECTED_BRANCHES = ['main', 'master'];

// Un argument gol (de exemplu "$BRANCH" nesetat in CI) se ignora, ca inainte.
const argumente = process.argv.slice(2).filter(Boolean);
const branchuri =
  argumente.length > 0
    ? argumente
    : [
        process.env.GITHUB_HEAD_REF ||
          execSync('git rev-parse --abbrev-ref HEAD').toString().trim(),
      ];

for (const branch of branchuri) {
  if (PROTECTED_BRANCHES.includes(branch)) {
    console.error(
      `Nu se lucreaza direct pe "${branch}". ` +
        'Creeaza un branch pentru tichet: git checkout -b YT-<nr>-<titlu>',
    );
    process.exit(1);
  }

  if (!BRANCH_PATTERN.test(branch) && !VERSIUNE_PATTERN.test(branch)) {
    console.error(
      `Numele branch-ului "${branch}" nu respecta conventia.\n` +
        'Format: YT-<numar tichet>-<titlu-tichet-cu-cratime>, litere mici, ' +
        'fara diacritice. Exemplu: YT-32-crud-facilitati-backend. ' +
        'Branch-urile de versiune: mvp, v<major>.<minor>.',
    );
    process.exit(1);
  }

  console.info(`Branch valid: ${branch}`);
}
