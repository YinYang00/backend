// Regulile de validare pentru sloturi. Data si orele sunt in ora Romaniei, ca
// in paginile tichetelor YT-44 si YT-46.
import { body, param, query } from 'express-validator';

import { env } from '../../config/env.js';
import {
  addZile,
  countZile,
  getAziRomania,
  isZiCalendar,
} from '../../utils/ora-romania.js';

const FORMAT_DATA = /^\d{4}-\d{2}-\d{2}$/;
const FORMAT_ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const MINUTE_PE_ORA = 60;
const MAX_ZILE_INTERVAL = 31;

/**
 * Minutele trecute de la miezul noptii pana la o ora `HH:MM`.
 * @param {string} ora
 * @returns {number}
 */
function toMinute(ora) {
  const [ore, minute] = ora.split(':').map(Number);
  return ore * MINUTE_PE_ORA + minute;
}

/**
 * Adauga regulile pentru o data obligatorie `YYYY-MM-DD` care exista in
 * calendar.
 * @param {import('express-validator').ValidationChain} camp
 * @param {string} nume Numele campului, pentru mesaj.
 * @returns {import('express-validator').ValidationChain}
 */
function requiredData(camp, nume) {
  const mesaj = `Campul ${nume} trebuie sa fie o data YYYY-MM-DD.`;
  return camp
    .isString()
    .withMessage(mesaj)
    .matches(FORMAT_DATA)
    .withMessage(mesaj)
    .isISO8601({ strict: true })
    .withMessage(mesaj);
}

/**
 * Valideaza o ora obligatorie in formatul `HH:MM`.
 * @param {string} camp
 * @returns {import('express-validator').ValidationChain}
 */
function requiredOra(camp) {
  const mesaj = `Campul ${camp} trebuie sa fie o ora HH:MM.`;
  return body(camp)
    .isString()
    .withMessage(mesaj)
    .matches(FORMAT_ORA)
    .withMessage(mesaj);
}

/**
 * Cate minute are programul zilei, de la ora de inceput la cea de sfarsit,
 * sau undefined daca una dintre ore lipseste ori e gresita (atunci regula
 * orei respective raporteaza eroarea).
 * @param {object} corp Corpul cererii.
 * @param {unknown} corp.ora_inceput
 * @param {unknown} corp.ora_sfarsit
 * @returns {number | undefined}
 */
function getMinuteProgram({ ora_inceput: inceput, ora_sfarsit: sfarsit }) {
  if (!FORMAT_ORA.test(inceput) || !FORMAT_ORA.test(sfarsit)) {
    return undefined;
  }
  return toMinute(sfarsit) - toMinute(inceput);
}

export const generareBodyRules = [
  requiredData(body('data'), 'data')
    // Comparatia de siruri e corecta pentru formatul YYYY-MM-DD.
    .custom((data) => data >= getAziRomania())
    .withMessage('Nu se pot genera sloturi pentru o zi din trecut.'),
  requiredOra('ora_inceput'),
  requiredOra('ora_sfarsit')
    .custom((_sfarsit, { req }) => {
      const minute = getMinuteProgram(req.body);
      return minute === undefined || minute > 0;
    })
    .withMessage('Ora de sfarsit trebuie sa fie dupa ora de inceput.'),
  body('durata_minute')
    .isInt({ min: 1 })
    .withMessage('Durata trebuie sa fie un numar intreg pozitiv de minute.')
    .toInt()
    .custom((durata, { req }) => {
      const minute = getMinuteProgram(req.body);
      return minute === undefined || durata <= minute;
    })
    .withMessage('Durata nu poate fi mai mare decat programul zilei.'),
];

/**
 * `de_la` din cerere, daca e o zi care exista in calendar, altfel undefined
 * (atunci regula lui `de_la` raporteaza eroarea).
 * @param {import('express').Request} req
 * @returns {string | undefined}
 */
function getDeLaValid(req) {
  const deLa = req.query.de_la;
  return isZiCalendar(deLa) ? deLa : undefined;
}

/**
 * Daca cererea de listare cere un interval de zile (YT-99) in loc de o zi.
 * @param {unknown} _valoare
 * @param {{req: import('express').Request}} context
 * @returns {boolean}
 */
function isInterval(_valoare, { req }) {
  return req.query.de_la !== undefined || req.query.pana_la !== undefined;
}

// Listarea primeste fie o zi (`data`), fie un interval (`de_la`, `pana_la`).
export const listareQueryRules = [
  requiredData(
    query('data').if((valoare, context) => !isInterval(valoare, context)),
    'data',
  ),
  query('data')
    .if(isInterval)
    .not()
    .exists()
    .withMessage('Trimite fie data, fie de_la si pana_la.'),
  requiredData(query('de_la').if(isInterval), 'de_la'),
  requiredData(query('pana_la').if(isInterval), 'pana_la')
    .bail()
    .custom((panaLa, { req }) => {
      const deLa = getDeLaValid(req);
      return deLa === undefined || panaLa >= deLa;
    })
    .withMessage('Campul pana_la nu poate fi inainte de de_la.')
    .bail()
    .custom((panaLa, { req }) => {
      const deLa = getDeLaValid(req);
      return deLa === undefined || countZile(deLa, panaLa) <= MAX_ZILE_INTERVAL;
    })
    .withMessage(`Intervalul poate avea cel mult ${MAX_ZILE_INTERVAL} de zile.`)
    .bail()
    // Fereastra de rezervare din PRD: sloturile se vad doar cu cateva zile
    // inainte, numarate de la ziua de azi din Romania.
    .custom(
      (panaLa) =>
        panaLa <= addZile(getAziRomania(), env.fereastraRezervareZile),
    )
    .withMessage(
      `Sloturile se pot vedea cel mult ${env.fereastraRezervareZile} zile inainte.`,
    ),
];

// Cel mai mare id pe care il poate avea o coloana SERIAL (INTEGER) din PostgreSQL.
const MAX_ID = 2147483647;

export const idSlotParamRules = [
  param('id_slot')
    .isInt({ min: 1, max: MAX_ID })
    .withMessage('Id-ul slotului trebuie sa fie un numar pozitiv.')
    .toInt(),
];

// Ocupat nu se seteaza: se calculeaza din rezervarile active (ADR 0003).
export const stareBodyRules = [
  // isString inainte de isIn: altfel isIn accepta si o lista ['Mentenanta'].
  body('stare')
    .isString()
    .bail()
    .isIn(['Mentenanta', 'Liber'])
    .withMessage('Campul stare trebuie sa fie Mentenanta sau Liber.'),
];
