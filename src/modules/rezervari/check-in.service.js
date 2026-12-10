// Check-in-ul cu codul QR (YT-92): utilizatorul isi confirma prezenta la o
// rezervare proprie, in fereastra din jurul inceputului slotului.
import { sequelize } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { formatMomentRomania } from '../../utils/ora-romania.js';

import {
  Rezervare,
  STARE_PREZENTA_CONFIRMATA,
  STARI_ACTIVE,
} from './rezervare.model.js';
import {
  createEroareRezervareNegasita,
  findRandRezervareBlocata,
  toRezervarePublica,
} from './rezervare.service.js';

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const MINUT_MS = 60 * 1000;

/**
 * Verifica ca rezervarea exista, e a utilizatorului curent si are codul QR
 * scanat. Spre deosebire de citire si anulare, nici administratorul nu face
 * check-in in locul altcuiva: prezenta o confirma doar cel care a venit.
 * @param {import('./rezervare.service.js').RandRezervare | undefined} rand
 * @param {{idRezervare: number, codQr: string,
 *   utilizator: {id_utilizator: number}}} cerere
 * @returns {void}
 * @throws {AppError} 404 daca rezervarea nu exista sau e a altui utilizator
 *   (acelasi raspuns, ca sa nu se afle ca exista); 400 COD_QR_GRESIT.
 */
function assertRezervareProprie(rand, { idRezervare, codQr, utilizator }) {
  if (!rand || rand.id_utilizator !== utilizator.id_utilizator) {
    throw createEroareRezervareNegasita(idRezervare);
  }
  if (rand.cod_qr !== codQr) {
    throw new AppError(
      HTTP_BAD_REQUEST,
      'COD_QR_GRESIT',
      'Codul QR nu corespunde acestei rezervari.',
    );
  }
}

/**
 * Verifica ca acum e in fereastra de check-in a rezervarii (env.checkIn): de
 * la minuteInainte inainte de inceputul slotului pana la minuteDupa dupa
 * inceputul slotului sau, pentru o rezervare facuta in timpul slotului (din
 * oferta, YT-93), dupa momentul rezervarii; cel tarziu la sfarsitul slotului.
 * @param {{ora_inceput: Date, ora_sfarsit: Date, data_crearii: Date}} rand
 * @returns {void}
 * @throws {AppError} 409 CHECK_IN_PREA_DEVREME inainte de fereastra sau
 *   CHECK_IN_TARZIU dupa ea.
 */
function assertInFereastra(rand) {
  const inceput = rand.ora_inceput.getTime();
  const deschidere = new Date(inceput - env.checkIn.minuteInainte * MINUT_MS);
  if (Date.now() < deschidere.getTime()) {
    throw new AppError(
      HTTP_CONFLICT,
      'CHECK_IN_PREA_DEVREME',
      `Check-in-ul se poate face de la ${formatMomentRomania(deschidere)}.`,
    );
  }
  // Aceeasi regula ca in neonorate.service.js: dupa inchidere, job-ul trece
  // rezervarea in Neonorata. Cele doua trebuie schimbate impreuna.
  const inchidere = new Date(
    Math.min(
      Math.max(inceput, rand.data_crearii.getTime()) +
        env.checkIn.minuteDupa * MINUT_MS,
      rand.ora_sfarsit.getTime(),
    ),
  );
  if (Date.now() > inchidere.getTime()) {
    throw new AppError(
      HTTP_CONFLICT,
      'CHECK_IN_TARZIU',
      `Check-in-ul s-a putut face pana la ${formatMomentRomania(inchidere)}.`,
    );
  }
}

/**
 * Confirma prezenta la o rezervare proprie: trece in starea
 * PrezentaConfirmata. Randul rezervarii e blocat, deci check-in-ul nu se
 * suprapune cu o anulare. Un check-in repetat raspunde cu rezervarea, chiar
 * si dupa inchiderea ferestrei, pentru ca prezenta e deja confirmata.
 * @param {number} idRezervare
 * @param {string} codQr codul QR scanat
 * @param {{id_utilizator: number}} utilizator utilizatorul curent
 * @returns {Promise<import('./rezervare.service.js').RezervarePublica>}
 * @throws {AppError} 404 REZERVARE_NEGASITA daca rezervarea nu exista sau e a
 *   altui utilizator; 400 COD_QR_GRESIT; 409 REZERVARE_INACTIVA daca e
 *   anulata sau neonorata; 409 CHECK_IN_PREA_DEVREME sau CHECK_IN_TARZIU in
 *   afara ferestrei.
 */
export async function checkInRezervare(idRezervare, codQr, utilizator) {
  return sequelize.transaction(async (transaction) => {
    const rand = await findRandRezervareBlocata(idRezervare, transaction);
    assertRezervareProprie(rand, { idRezervare, codQr, utilizator });
    if (rand.stare_rezervare === STARE_PREZENTA_CONFIRMATA) {
      return toRezervarePublica(rand, rand);
    }
    if (!STARI_ACTIVE.includes(rand.stare_rezervare)) {
      throw new AppError(
        HTTP_CONFLICT,
        'REZERVARE_INACTIVA',
        'Rezervarea nu mai este activa: este anulata sau neonorata.',
      );
    }
    assertInFereastra(rand);
    await Rezervare.update(
      { stare_rezervare: STARE_PREZENTA_CONFIRMATA },
      { where: { id_rezervare: idRezervare }, transaction },
    );
    return toRezervarePublica(
      { ...rand, stare_rezervare: STARE_PREZENTA_CONFIRMATA },
      rand,
    );
  });
}
