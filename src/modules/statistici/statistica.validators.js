// Regulile de validare pentru perioada statisticilor: doua zile `YYYY-MM-DD`
// din calendar, ora Romaniei, cu ambele capete incluse (ca la YT-99).
import { query } from 'express-validator';

import { countZile, isZiCalendar } from '../../utils/ora-romania.js';

const MAX_ZILE_PERIOADA = 366;

/**
 * Valideaza o zi obligatorie din query.
 * @param {string} camp
 * @returns {import('express-validator').ValidationChain}
 */
function requiredZi(camp) {
  return query(camp)
    .custom(isZiCalendar)
    .withMessage(`Campul ${camp} trebuie sa fie o data YYYY-MM-DD.`);
}

/**
 * `de_la` din cerere, daca e o zi din calendar, altfel undefined (atunci
 * regula lui `de_la` raporteaza eroarea).
 * @param {import('express').Request} req
 * @returns {string | undefined}
 */
function getDeLaValid(req) {
  const deLa = req.query.de_la;
  return isZiCalendar(deLa) ? deLa : undefined;
}

export const perioadaQueryRules = [
  requiredZi('de_la'),
  requiredZi('pana_la')
    .bail()
    .custom((panaLa, { req }) => {
      const deLa = getDeLaValid(req);
      return deLa === undefined || panaLa >= deLa;
    })
    .withMessage('Campul pana_la nu poate fi inainte de de_la.')
    .bail()
    .custom((panaLa, { req }) => {
      const deLa = getDeLaValid(req);
      return deLa === undefined || countZile(deLa, panaLa) <= MAX_ZILE_PERIOADA;
    })
    .withMessage(`Perioada poate avea cel mult ${MAX_ZILE_PERIOADA} de zile.`),
];

const LIMITA_IMPLICITA = 10;
const MAX_LIMITA = 100;

export const utilizatoriQueryRules = [
  ...perioadaQueryRules,
  query('limita')
    .default(String(LIMITA_IMPLICITA))
    .isInt({ min: 1, max: MAX_LIMITA })
    .withMessage(
      `Campul limita trebuie sa fie un numar intreg intre 1 si ${MAX_LIMITA}.`,
    )
    .toInt(),
];
