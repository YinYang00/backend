// Regulile de validare pentru PUT /setari/penalizari: aceleasi limite ca
// verificarile CHECK din tabela setare_penalizare (migrarea 0011), ca o
// valoare gresita sa dea 400, nu 500.
import { body } from 'express-validator';

const MAX_TERMEN_ORE = 7 * 24;
const MAX_PRAG = 20;
const MAX_DURATA_ZILE = 90;

/**
 * Valideaza un camp intreg obligatoriu din corpul cererii.
 * @param {string} camp
 * @param {number} min
 * @param {number} max
 * @returns {import('express-validator').ValidationChain}
 */
function intreg(camp, min, max) {
  return body(camp)
    .isInt({ min, max })
    .withMessage(
      `Campul ${camp} trebuie sa fie un numar intreg intre ${min} si ${max}.`,
    )
    .toInt();
}

export const setariBodyRules = [
  intreg('termen_anulare_ore', 0, MAX_TERMEN_ORE),
  intreg('prag_penalizari', 1, MAX_PRAG),
  intreg('durata_restrictie_zile', 1, MAX_DURATA_ZILE),
];
