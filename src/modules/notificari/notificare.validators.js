// Regulile de validare pentru rutele notificarilor.
import { param, query } from 'express-validator';

// Cel mai mare id pe care il poate avea o coloana SERIAL (INTEGER) din PostgreSQL.
const MAX_ID = 2147483647;

export const idNotificareParamRules = [
  param('id_notificare')
    .isInt({ min: 1, max: MAX_ID })
    .withMessage('Id-ul notificarii trebuie sa fie un numar pozitiv.')
    .toInt(),
];

export const listaNotificariQueryRules = [
  query('citita')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('Parametrul citita trebuie sa fie true sau false.')
    .toBoolean(true),
];
