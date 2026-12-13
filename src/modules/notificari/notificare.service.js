// Notificarile in aplicatie (YT-89). Serviciul nu cunoaste req/res: primeste
// date simple si arunca AppError pentru situatiile prevazute. Notificarile se
// creeaza in tranzactia schimbarii pe care o anunta, deci exista doar daca
// schimbarea s-a salvat.
import { AppError } from '../../utils/app-error.js';
import {
  formatIntervalRomania,
  formatMomentRomania,
  toIsoRomania,
} from '../../utils/ora-romania.js';
import { publishNotificareNoua } from '../evenimente/eveniment.service.js';

import { Notificare } from './notificare.model.js';

const HTTP_NOT_FOUND = 404;

/**
 * O notificare asa cum iese din API.
 * @typedef {{id_notificare: number, id_rezervare: number | null, tip: string,
 *   mesaj: string, data_trimiterii: string, citita: boolean}}
 *   NotificarePublica
 */

/**
 * Slotul unei rezervari, cu denumirea facilitatii, cat trebuie pentru mesaj.
 * @typedef {{denumire: string, ora_inceput: Date,
 *   ora_sfarsit: Date}} SlotMesaj
 */

/**
 * Pastreaza datele notificarii care ies din API.
 * @param {Notificare} notificare
 * @returns {NotificarePublica}
 */
function toNotificarePublica(notificare) {
  return {
    id_notificare: notificare.id_notificare,
    id_rezervare: notificare.id_rezervare,
    tip: notificare.tip,
    mesaj: notificare.mesaj,
    data_trimiterii: toIsoRomania(notificare.data_trimiterii),
    citita: notificare.citita,
  };
}

/**
 * Salveaza notificarea in tranzactia apelantului si o anunta pe fluxul de
 * evenimente doar dupa commit: o tranzactie anulata nu lasa nicio notificare,
 * deci nici evenimentul ei.
 * @param {{id_utilizator: number, id_rezervare?: number, tip: string,
 *   mesaj: string}} date
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 */
async function insertNotificare(date, transaction) {
  const notificare = await Notificare.create(date, { transaction });
  transaction.afterCommit(() =>
    publishNotificareNoua(notificare.id_notificare),
  );
}

// Ce s-a intamplat cu rezervarea, pentru fiecare tip de notificare.
const SCHIMBARI_REZERVARE = {
  Confirmare: 'a fost confirmata',
  Anulare: 'a fost anulata',
};

/**
 * Anunta utilizatorul ca rezervarea lui a fost confirmata sau anulata.
 * @param {'Confirmare' | 'Anulare'} tip
 * @param {{id_rezervare: number, id_utilizator: number}} rezervare
 *   rezervarea anuntata si proprietarul ei
 * @param {SlotMesaj} slot
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 */
export async function notifyRezervare(tip, rezervare, slot, transaction) {
  const interval = formatIntervalRomania(slot.ora_inceput, slot.ora_sfarsit);
  await insertNotificare(
    {
      id_utilizator: rezervare.id_utilizator,
      id_rezervare: rezervare.id_rezervare,
      tip,
      mesaj: `Rezervarea la ${slot.denumire}, ${interval}, ${SCHIMBARI_REZERVARE[tip]}.`,
    },
    transaction,
  );
}

/**
 * Anunta utilizatorul de pe lista de asteptare ca a primit oferta pentru un
 * loc eliberat si pana cand o poate accepta.
 * @param {number} idUtilizator
 * @param {SlotMesaj} slot
 * @param {Date} expirareOferta
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 */
export async function notifyOferta(
  idUtilizator,
  slot,
  expirareOferta,
  transaction,
) {
  const interval = formatIntervalRomania(slot.ora_inceput, slot.ora_sfarsit);
  const termen = formatMomentRomania(expirareOferta);
  await insertNotificare(
    {
      id_utilizator: idUtilizator,
      tip: 'LocEliberat',
      mesaj:
        `S-a eliberat un loc la ${slot.denumire}, ${interval}. ` +
        `Il poti accepta pana la ${termen}.`,
    },
    transaction,
  );
}

/**
 * Notificarile utilizatorului, cele mai noi primele.
 * @param {number} idUtilizator
 * @param {boolean} [citita] doar cele citite (true) sau necitite (false);
 *   lipsa inseamna toate
 * @returns {Promise<NotificarePublica[]>}
 */
export async function findNotificariUtilizator(idUtilizator, citita) {
  const notificari = await Notificare.findAll({
    where: {
      id_utilizator: idUtilizator,
      ...(citita !== undefined && { citita }),
    },
    order: [
      ['data_trimiterii', 'DESC'],
      ['id_notificare', 'DESC'],
    ],
  });
  return notificari.map(toNotificarePublica);
}

/**
 * Marcheaza ca citita o notificare a utilizatorului. O notificare deja citita
 * ramane citita.
 * @param {number} idNotificare
 * @param {number} idUtilizator
 * @returns {Promise<void>}
 * @throws {AppError} 404 daca notificarea nu exista sau e a altui
 *   utilizator; raspunsul e acelasi, ca sa nu se afle ca notificarea exista.
 */
export async function updateCitita(idNotificare, idUtilizator) {
  const [randuriActualizate] = await Notificare.update(
    { citita: true },
    { where: { id_notificare: idNotificare, id_utilizator: idUtilizator } },
  );
  if (randuriActualizate === 0) {
    throw new AppError(
      HTTP_NOT_FOUND,
      'NOTIFICARE_NEGASITA',
      `Notificarea cu id ${idNotificare} nu exista.`,
    );
  }
}
