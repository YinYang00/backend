// Ofertele pentru locurile eliberate (ADR 0005). O oferta este o inscriere de
// pe lista de asteptare cu expirare_oferta completat; tine un loc din slot pana
// e acceptata, retrasa sau procesata dupa termen (expireOferte). Functiile primesc slotul deja blocat (SELECT ... FOR UPDATE)
// si tranzactia apelantului, deci nu importa serviciile care blocheaza
// sloturi.
import { Op } from 'sequelize';

import { env } from '../../config/env.js';
import { notifyOferta } from '../notificari/notificare.service.js';
import { Rezervare, STARI_ACTIVE } from '../rezervari/rezervare.model.js';

import { Inscriere } from './inscriere.model.js';

const MINUT_MS = 60 * 1000;
const STARE_MENTENANTA = 'Mentenanta';

/**
 * O oferta noua, asa cum se anunta pe fluxul de evenimente.
 * @typedef {{id_inscriere: number, id_slot: number,
 *   expirare_oferta: Date}} OfertaNoua
 */

/**
 * Cate locuri ale slotului tin ofertele, fara oferta exclusa. O oferta cu
 * termenul trecut tine locul pana o proceseaza expireOferte, in tranzactia
 * ei: altfel un loc ajuns intre expirare si procesare ar putea fi luat de
 * altcineva decat urmatorul de pe lista.
 * @param {number} idSlot
 * @param {import('sequelize').Transaction} transaction
 * @param {number} [idInscriereExclusa] oferta care se accepta acum
 * @returns {Promise<number>}
 */
export function countLocuriOferite(idSlot, transaction, idInscriereExclusa) {
  return Inscriere.count({
    where: {
      id_slot: idSlot,
      expirare_oferta: { [Op.ne]: null },
      ...(idInscriereExclusa && {
        id_inscriere: { [Op.ne]: idInscriereExclusa },
      }),
    },
    transaction,
  });
}

/**
 * Termenul unei oferte facute acum: peste OFERTA_MINUTE, dar cel tarziu la
 * sfarsitul slotului, pentru ofertele facute in timpul lui (YT-93).
 * @param {{ora_sfarsit: Date}} slot
 * @param {Date} acum
 * @returns {Date}
 */
function getExpirareOferta(slot, acum) {
  return new Date(
    Math.min(
      acum.getTime() + env.ofertaMinute * MINUT_MS,
      slot.ora_sfarsit.getTime(),
    ),
  );
}

/**
 * Da oferte primilor de pe lista slotului care inca nu au oferta, cate una
 * pentru fiecare loc liber (capacitatea minus rezervarile active si
 * ofertele). Fiecare primeste notificarea LocEliberat, in aceeasi
 * tranzactie. Un slot inceput primeste oferte pana la sfarsitul lui, pentru
 * locurile eliberate de neprezentari (YT-93), iar termenul ofertei nu trece
 * de sfarsitul slotului. Un slot in mentenanta sau terminat nu primeste
 * oferte.
 * @param {import('../rezervari/rezervare.service.js').SlotBlocat} slot
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<OfertaNoua[]>}
 */
export async function createOferte(slot, transaction) {
  const acum = new Date();
  if (slot.stare === STARE_MENTENANTA || slot.ora_sfarsit <= acum) {
    return [];
  }
  const rezervariActive = await Rezervare.count({
    where: {
      id_slot: slot.id_slot,
      stare_rezervare: { [Op.in]: STARI_ACTIVE },
    },
    transaction,
  });
  const locuriOferite = await countLocuriOferite(slot.id_slot, transaction);
  const locuriLibere = slot.capacitate_maxima - rezervariActive - locuriOferite;
  if (locuriLibere <= 0) {
    return [];
  }
  const inscrieri = await Inscriere.findAll({
    where: { id_slot: slot.id_slot, expirare_oferta: null },
    order: [['pozitie', 'ASC']],
    limit: locuriLibere,
    transaction,
  });
  const expirare = getExpirareOferta(slot, acum);
  await Inscriere.update(
    { expirare_oferta: expirare },
    {
      where: { id_inscriere: inscrieri.map((rand) => rand.id_inscriere) },
      transaction,
    },
  );
  for (const rand of inscrieri) {
    await notifyOferta(rand.id_utilizator, slot, expirare, transaction);
  }
  return inscrieri.map((rand) => ({
    id_inscriere: rand.id_inscriere,
    id_slot: slot.id_slot,
    expirare_oferta: expirare,
  }));
}

/**
 * Sterge inscrierea, iar cei din spatele ei urca un loc pe lista.
 * @param {{id_inscriere: number, id_slot: number, pozitie: number}} inscriere
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<boolean>} true daca cineva a urcat pe lista
 */
export async function deleteInscriere(inscriere, transaction) {
  await Inscriere.destroy({
    where: { id_inscriere: inscriere.id_inscriere },
    transaction,
  });
  // Constrangerea UNIQUE (id_slot, pozitie) e DEFERRABLE (migrarea 0007),
  // deci se verifica la sfarsitul UPDATE-ului, nu rand cu rand.
  const [randuriMutate] = await Inscriere.update(
    { pozitie: Inscriere.sequelize.literal('pozitie - 1') },
    {
      where: {
        id_slot: inscriere.id_slot,
        pozitie: { [Op.gt]: inscriere.pozitie },
      },
      transaction,
    },
  );
  return randuriMutate > 0;
}

/**
 * Goleste lista de asteptare a slotului, cu ofertele ei, cand slotul intra in
 * mentenanta (cazul de utilizare 2). Pozitiile nu se renumeroteaza: nu ramane
 * nicio inscriere pe slot.
 * @param {number} idSlot
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 */
export async function deleteInscrieriSlot(idSlot, transaction) {
  await Inscriere.destroy({ where: { id_slot: idSlot }, transaction });
}

/**
 * Scoate de pe lista slotului inscrierile cu oferta expirata (cazul de
 * utilizare 2: cine nu raspunde la timp iese de pe lista) si da locurile
 * eliberate urmatorilor.
 * @param {import('../rezervari/rezervare.service.js').SlotBlocat} slot
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<{oferte: OfertaNoua[], listaSchimbata: boolean}>}
 *   ofertele noi si daca cineva a urcat pe lista
 */
export async function expireOferte(slot, transaction) {
  // De la coada spre inceput, ca stergerea uneia sa nu mute pozitiile
  // celorlalte care urmeaza sa fie sterse.
  const expirate = await Inscriere.findAll({
    where: {
      id_slot: slot.id_slot,
      expirare_oferta: { [Op.lte]: new Date() },
    },
    order: [['pozitie', 'DESC']],
    transaction,
  });
  let listaSchimbata = false;
  for (const inscriere of expirate) {
    if (await deleteInscriere(inscriere, transaction)) {
      listaSchimbata = true;
    }
  }
  return { oferte: await createOferte(slot, transaction), listaSchimbata };
}
