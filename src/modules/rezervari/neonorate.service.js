// Eliberarea automata la neprezentare (YT-93): dupa inchiderea ferestrei de
// check-in (YT-92), rezervarile fara check-in trec in Neonorata, se numara la
// penalizarile utilizatorilor (YT-95), iar locurile lor se ofera listei de
// asteptare (ADR 0005).
import { QueryTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';
import { env } from '../../config/env.js';

import {
  publishOferte,
  publishSlotActualizat,
} from '../evenimente/eveniment.service.js';
import { createOferte } from '../lista-asteptare/oferta.service.js';

import { recordPenalizare } from './penalizare.service.js';
import { findSlotBlocat } from './rezervare.service.js';

// Rezervarile Confirmata a caror fereastra de check-in s-a inchis: la
// minuteDupa dupa inceputul slotului sau, pentru o rezervare facuta in timpul
// slotului, dupa momentul rezervarii; cel tarziu la sfarsitul slotului.
// Aceeasi regula ca in check-in.service.js, deci cele doua se schimba
// impreuna. :acum vine din aplicatie, nu din NOW() al bazei, ca testele sa
// poata controla ceasul.
const CONDITIE_FEREASTRA_INCHISA = `
  r.stare_rezervare = 'Confirmata'
  AND LEAST(
    GREATEST(s.ora_inceput, r.data_crearii)
      + make_interval(mins => :minuteDupa),
    s.ora_sfarsit
  ) < :acum
`;

/**
 * Trece in Neonorata rezervarile Confirmata ale slotului, le numara la
 * penalizarile utilizatorilor si ofera locurile eliberate primilor de pe
 * lista lui, cu randul slotului blocat (ADR 0003),
 * apoi anunta pe fluxul de evenimente locurile si ofertele noi.
 * @param {number} idSlot
 * @param {{acum: Date, minuteDupa: number}} moment ora job-ului si
 *   lungimea ferestrei dupa inceput
 * @returns {Promise<void>}
 */
async function markNeonorateSlot(idSlot, moment) {
  const oferte = await sequelize.transaction(async (transaction) => {
    const slot = await findSlotBlocat(idSlot, transaction);
    // Conditia se verifica din nou, cu slotul blocat: intre timp rezervarea
    // poate fi anulata sau poate primi check-in.
    const marcate = await sequelize.query(
      `UPDATE rezervare r SET stare_rezervare = 'Neonorata'
       FROM slot s
       WHERE s.id_slot = r.id_slot AND r.id_slot = :idSlot
         AND ${CONDITIE_FEREASTRA_INCHISA}
       RETURNING r.id_rezervare, r.id_utilizator`,
      {
        type: QueryTypes.SELECT,
        replacements: { idSlot, ...moment },
        transaction,
      },
    );
    for (const rezervare of marcate) {
      await recordPenalizare(rezervare, transaction);
    }
    return marcate.length > 0 ? createOferte(slot, transaction) : null;
  });
  // Evenimentele pleaca dupa ce tranzactia s-a incheiat, ca la anulare.
  if (oferte) {
    publishOferte(oferte);
    await publishSlotActualizat(idSlot);
  }
}

/**
 * Trece in Neonorata rezervarile Confirmata ale caror fereastra de check-in
 * s-a inchis si ofera locurile lor listei de asteptare. Ruleaza periodic din
 * server.js; fiecare slot are tranzactia lui.
 * @returns {Promise<void>}
 */
export async function markNeonorate() {
  const moment = { acum: new Date(), minuteDupa: env.checkIn.minuteDupa };
  const sloturi = await sequelize.query(
    `SELECT DISTINCT r.id_slot
     FROM rezervare r
     JOIN slot s ON s.id_slot = r.id_slot
     WHERE ${CONDITIE_FEREASTRA_INCHISA}`,
    { type: QueryTypes.SELECT, replacements: moment },
  );
  for (const { id_slot: idSlot } of sloturi) {
    // O eroare pe un slot nu opreste celelalte; slotul se reia la rularea
    // urmatoare.
    try {
      await markNeonorateSlot(idSlot, moment);
    } catch (eroare) {
      console.error(
        `Neprezentarile slotului ${idSlot} nu au putut fi procesate:`,
        eroare,
      );
    }
  }
}
