// Conexiunile deschise la GET /evenimente si trimiterea evenimentelor catre
// ele. Serviciul nu cunoaste res: fiecare conexiune e o functie care scrie.
// shortcut: lista e in memorie, deci merge cu un singur proces de server; cu
// mai multe instante evenimentele trebuie trimise printr-un canal comun.
import { toIsoRomania } from '../../utils/ora-romania.js';
import { findSlotPublic } from '../sloturi/slot.service.js';

/** @type {Set<(text: string) => void>} */
const conexiuni = new Set();

/**
 * Adauga o conexiune la lista celor care primesc evenimente.
 * @param {(text: string) => void} write scrie textul pe conexiune
 * @returns {() => void} scoate conexiunea din lista, cand se inchide
 */
export function addConexiune(write) {
  conexiuni.add(write);
  return () => conexiuni.delete(write);
}

/**
 * Scrie evenimentul pe toate conexiunile deschise.
 * @param {string} nume numele evenimentului SSE
 * @param {object} date datele lui, trimise ca JSON
 * @returns {void}
 */
function sendEveniment(nume, date) {
  const text = `event: ${nume}\ndata: ${JSON.stringify(date)}\n\n`;
  for (const write of conexiuni) {
    write(text);
  }
}

/**
 * Trimite tuturor conexiunilor starea slotului, citita dupa ce tranzactia
 * care l-a schimbat s-a incheiat. Nu arunca: schimbarea e deja salvata, deci
 * o eroare aici doar se scrie in log.
 * @param {number} idSlot
 * @returns {Promise<void>}
 */
export async function publishSlotActualizat(idSlot) {
  try {
    const slot = await findSlotPublic(idSlot);
    if (!slot) {
      return;
    }
    sendEveniment('slot-actualizat', {
      id_slot: slot.id_slot,
      id_facilitate: slot.id_facilitate,
      stare: slot.stare,
      locuri_libere: slot.locuri_libere,
    });
  } catch (err) {
    console.error('Evenimentul slot-actualizat nu a putut fi trimis:', err);
  }
}

/**
 * Anunta ofertele noi pentru locuri eliberate, cu evenimentul oferta-noua.
 * Evenimentul nu spune cui i s-a facut oferta: fluxul e public, iar interfata
 * compara id_inscriere cu inscrierile utilizatorului (YT-87). Starea slotului
 * o anunta apelantul, cu publishSlotActualizat.
 * @param {import('../lista-asteptare/oferta.service.js').OfertaNoua[]} oferte
 * @returns {void}
 */
export function publishOferte(oferte) {
  for (const oferta of oferte) {
    sendEveniment('oferta-noua', {
      id_inscriere: oferta.id_inscriere,
      id_slot: oferta.id_slot,
      expirare_oferta: toIsoRomania(oferta.expirare_oferta),
    });
  }
}

/**
 * Anunta ca pozitiile de pe lista de asteptare a slotului s-au schimbat, cu
 * evenimentul lista-actualizata. Evenimentul nu spune cine s-a mutat: fluxul
 * e public, iar interfata reincarca GET /lista-asteptare daca are o inscriere
 * pe slot (YT-109).
 * @param {number} idSlot
 * @returns {void}
 */
export function publishListaActualizata(idSlot) {
  sendEveniment('lista-actualizata', { id_slot: idSlot });
}

/**
 * Anunta o notificare noua, cu evenimentul notificare-noua. Evenimentul nu
 * spune cui e notificarea si nici ce contine: fluxul e public, iar interfata
 * reincarca GET /notificari, care intoarce doar notificarile proprii (YT-89).
 * @param {number} idNotificare
 * @returns {void}
 */
export function publishNotificareNoua(idNotificare) {
  sendEveniment('notificare-noua', { id_notificare: idNotificare });
}
