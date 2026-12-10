import { Slot } from '../../src/modules/sloturi/slot.model.js';

const ORA_MS = 60 * 60 * 1000;

/**
 * Creeaza direct in baza un slot de o ora al unei facilitati.
 * @param {number} idFacilitate
 * @param {string} inceput Ora de inceput, ISO 8601 cu offset.
 * @param {string} [stare]
 * @returns {Promise<Slot>}
 */
export function createSlotDirect(idFacilitate, inceput, stare) {
  const oraInceput = new Date(inceput);
  return Slot.create({
    id_facilitate: idFacilitate,
    ora_inceput: oraInceput,
    ora_sfarsit: new Date(oraInceput.getTime() + ORA_MS),
    ...(stare && { stare }),
  });
}
