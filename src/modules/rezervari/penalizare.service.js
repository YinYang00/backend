// Politica de anulare si penalizari (YT-95). O anulare tardiva sau o
// rezervare neonorata primeste data_penalizare; cand penalizarile de dupa
// ultima restrictie ajung la prag, utilizatorul primeste o restrictie de
// rezervare, care expira singura la restrictie_sfarsit.
import { QueryTypes, Transaction } from 'sequelize';

import { sequelize } from '../../config/database.js';
import { AppError } from '../../utils/app-error.js';
import { formatMomentRomania, FUS_ORAR } from '../../utils/ora-romania.js';
import { findSetariPenalizare } from '../setari/setare-penalizare.service.js';
import { Utilizator } from '../utilizatori/utilizator.model.js';

import { Rezervare } from './rezervare.model.js';

const HTTP_FORBIDDEN = 403;
const ORA_MS = 60 * 60 * 1000;

// Restrictia incepe acum, daca penalizarile de dupa restrictia anterioara au
// ajuns la prag. Zilele se aduna la ora locala, ca la regulile de acces: 7
// zile de azi la 08:00 inseamna tot 08:00, chiar daca intre timp se schimba
// ora.
const SQL_RESTRICTIE_LA_PRAG = `
  UPDATE utilizator u
  SET restrictie_inceput = :acum,
      restrictie_sfarsit =
        (CAST(:acum AS TIMESTAMPTZ) AT TIME ZONE :fusOrar
          + make_interval(days => :durataZile)) AT TIME ZONE :fusOrar
  WHERE u.id_utilizator = :idUtilizator
    AND (
      SELECT COUNT(*) FROM rezervare r
      WHERE r.id_utilizator = u.id_utilizator
        AND r.data_penalizare > COALESCE(u.restrictie_inceput, '-infinity')
    ) >= :prag
`;

/**
 * O anulare e tardiva daca pana la inceputul slotului au ramas mai putin de
 * termen_anulare_ore ore. Anularea exact la termen e inca gratuita.
 * @param {{ora_inceput: Date}} slot
 * @param {Date} acum
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<boolean>}
 */
export async function isAnulareTardiva(slot, acum, transaction) {
  const { termen_anulare_ore: termenOre } =
    await findSetariPenalizare(transaction);
  return slot.ora_inceput.getTime() - acum.getTime() < termenOre * ORA_MS;
}

/**
 * Numara rezervarea la penalizarile proprietarului ei (anulare tardiva sau
 * neonorare) si ii da o restrictie de rezervare daca penalizarile de dupa
 * ultima lui restrictie au ajuns la prag.
 * @param {{id_rezervare: number, id_utilizator: number}} rezervare
 *   rezervarea, cu randul deja blocat de apelant
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 */
export async function recordPenalizare(rezervare, transaction) {
  const { id_rezervare: idRezervare, id_utilizator: idUtilizator } = rezervare;
  const setari = await findSetariPenalizare(transaction);
  // Randul utilizatorului ramane blocat pana la sfarsitul tranzactiei, iar
  // momentul penalizarii se ia abia dupa blocare: o restrictie data intre
  // timp de alta tranzactie incepe inaintea lui, deci penalizarea se numara
  // la pragul urmator, iar doua penalizari simultane se vad una pe alta.
  await Utilizator.findByPk(idUtilizator, {
    attributes: ['id_utilizator'],
    lock: Transaction.LOCK.NO_KEY_UPDATE,
    transaction,
  });
  const acum = new Date();
  await Rezervare.update(
    { data_penalizare: acum },
    { where: { id_rezervare: idRezervare }, transaction },
  );
  await sequelize.query(SQL_RESTRICTIE_LA_PRAG, {
    type: QueryTypes.UPDATE,
    replacements: {
      acum,
      durataZile: setari.durata_restrictie_zile,
      fusOrar: FUS_ORAR,
      idUtilizator,
      prag: setari.prag_penalizari,
    },
    transaction,
  });
}

/**
 * Verifica faptul ca utilizatorul nu are o restrictie de rezervare in curs.
 * @param {number} idUtilizator
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 * @throws {AppError} 403 RESTRICTIE_REZERVARE, cu data de final a
 *   restrictiei in mesaj.
 */
export async function assertFaraRestrictie(idUtilizator, transaction) {
  // Blocheaza randul utilizatorului, ca la assertLimiteAcces: o rezervare
  // nu trece in timp ce o anulare simultana ii da restrictia.
  const utilizator = await Utilizator.findByPk(idUtilizator, {
    attributes: ['restrictie_sfarsit'],
    lock: Transaction.LOCK.NO_KEY_UPDATE,
    transaction,
  });
  const sfarsit = utilizator?.restrictie_sfarsit;
  if (sfarsit && sfarsit > new Date()) {
    throw new AppError(
      HTTP_FORBIDDEN,
      'RESTRICTIE_REZERVARE',
      `Nu poti face rezervari pana la ${formatMomentRomania(sfarsit)}: ` +
        'ai atins pragul de anulari tardive si rezervari neonorate.',
    );
  }
}
