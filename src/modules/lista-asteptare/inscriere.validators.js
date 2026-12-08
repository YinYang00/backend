// Regulile de validare pentru rutele listei de asteptare.
import { param } from 'express-validator';

// Corpul de la POST are doar id_slot, ca la POST /rezervari.
export { rezervareBodyRules as inscriereBodyRules } from '../rezervari/rezervare.validators.js';

// Cel mai mare id pe care il poate avea o coloana SERIAL (INTEGER) din PostgreSQL.
const MAX_ID = 2147483647;

export const idInscriereParamRules = [
  param('id_inscriere')
    .isInt({ min: 1, max: MAX_ID })
    .withMessage('Id-ul inscrierii trebuie sa fie un numar pozitiv.')
    .toInt(),
];
