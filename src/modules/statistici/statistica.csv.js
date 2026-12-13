// Scrierea ocuparii ca CSV (RFC 4180): randuri terminate in CRLF, campurile cu
// virgula, ghilimele sau rand nou intre ghilimele.

const COLOANE_OCUPARE = [
  'id_facilitate',
  'denumire',
  'ore_rezervate',
  'ore_disponibile',
  'rata_ocupare',
];
const CRLF = '\r\n';
// Un text care incepe asa e citit de Excel ca formula; un apostrof in fata
// il pastreaza text (OWASP, „CSV Injection”).
const INCEPUT_FORMULA = /^[=+\-@\t\r]/;
const DE_CITAT = /[",\r\n]/;

/**
 * Scrie o valoare ca un camp CSV.
 * @param {string | number} valoare
 * @returns {string}
 */
function toCamp(valoare) {
  if (typeof valoare === 'number') {
    return String(valoare);
  }
  const text = INCEPUT_FORMULA.test(valoare) ? `'${valoare}` : valoare;
  return DE_CITAT.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * Scrie ocuparea facilitatilor ca CSV, cu un rand de antet.
 * @param {Array<Record<string, string | number>>} ocupare Randurile
 *   intoarse de `findOcupare`.
 * @returns {string}
 */
export function toCsvOcupare(ocupare) {
  const randuri = ocupare.map((rand) =>
    COLOANE_OCUPARE.map((coloana) => toCamp(rand[coloana])).join(','),
  );
  return [COLOANE_OCUPARE.join(','), ...randuri].join(CRLF) + CRLF;
}
