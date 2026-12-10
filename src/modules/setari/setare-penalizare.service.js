// Setarile politicii de anulare si penalizari (YT-95). Serviciul nu cunoaste
// req/res: primeste date simple.
import {
  CAMPURI_SETARE,
  ID_SETARE,
  SetarePenalizare,
} from './setare-penalizare.model.js';

/**
 * Setarile asa cum intra si ies din API.
 * @typedef {{termen_anulare_ore: number, prag_penalizari: number,
 *   durata_restrictie_zile: number}} SetariPenalizare
 */

/**
 * Pastreaza doar campurile publice ale setarilor.
 * @param {SetarePenalizare} setare
 * @returns {SetariPenalizare}
 */
function toSetariPublice(setare) {
  return Object.fromEntries(CAMPURI_SETARE.map((camp) => [camp, setare[camp]]));
}

/**
 * Setarile curente; cat timp administratorul nu le-a schimbat, valorile
 * implicite.
 * @param {import('sequelize').Transaction} [transaction]
 * @returns {Promise<SetariPenalizare>}
 */
export async function findSetariPenalizare(transaction) {
  const setare =
    (await SetarePenalizare.findByPk(ID_SETARE, { transaction })) ??
    SetarePenalizare.build();
  return toSetariPublice(setare);
}

/**
 * Inlocuieste setarile cu cele primite.
 * @param {SetariPenalizare} setari
 * @returns {Promise<SetariPenalizare>} Setarile salvate.
 */
export async function replaceSetariPenalizare(setari) {
  const [setare] = await SetarePenalizare.upsert({
    id_setare: ID_SETARE,
    ...setari,
  });
  return toSetariPublice(setare);
}
