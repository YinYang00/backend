// Regulile de validare pentru rutele de facilitati, aceleasi limite ca in
// tabela facilitate din PostgreSQL.
import { body, param } from 'express-validator';

const MAX_DENUMIRE = 100;
const MAX_TIP = 50;
const MAX_LOCATIE = 150;
// Cea mai mare valoare a unei coloane INTEGER (si SERIAL) din PostgreSQL.
const MAX_INTEGER = 2147483647;

/**
 * Valideaza un camp text obligatoriu cu lungime maxima.
 * @param {string} camp
 * @param {number} max
 * @returns {import('express-validator').ValidationChain}
 */
function requiredText(camp, max) {
  return body(camp)
    .isString()
    .withMessage(`Campul ${camp} este obligatoriu.`)
    .trim()
    .notEmpty()
    .withMessage(`Campul ${camp} este obligatoriu.`)
    .isLength({ max })
    .withMessage(`Campul ${camp} are maximum ${max} caractere.`);
}

export const idParamRules = [
  param('id_facilitate')
    .isInt({ min: 1, max: MAX_INTEGER })
    .withMessage('Id-ul facilitatii trebuie sa fie un numar pozitiv.')
    .toInt(),
];

export const facilitateBodyRules = [
  requiredText('denumire', MAX_DENUMIRE),
  requiredText('tip', MAX_TIP),
  // Coloana e INTEGER: o valoare mai mare ar ajunge la PostgreSQL si ar da 500.
  body('capacitate_maxima')
    .isInt({ min: 1, max: MAX_INTEGER })
    .withMessage(
      'Capacitatea maxima trebuie sa fie un numar intreg intre 1 si ' +
        `${MAX_INTEGER}.`,
    )
    .toInt(),
  requiredText('locatie', MAX_LOCATIE),
];
