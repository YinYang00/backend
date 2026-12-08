// Regulile pentru lista de asteptare. Serviciul nu cunoaste req/res: primeste
// date simple si arunca AppError pentru situatiile prevazute.
import { Op, QueryTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';
import { AppError } from '../../utils/app-error.js';
import { toIsoRomania } from '../../utils/ora-romania.js';
import { Rezervare, STARI_ACTIVE } from '../rezervari/rezervare.model.js';
import { findSlotBlocat } from '../rezervari/rezervare.service.js';
import { findSlotPublic, toSlotPublic } from '../sloturi/slot.service.js';

import { Inscriere } from './inscriere.model.js';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const STARE_MENTENANTA = 'Mentenanta';

// Inscrierile unui utilizator, fiecare cu slotul ei si ocuparea lui calculata
// (ADR 0003), in ordinea orei slotului.
const SQL_INSCRIERI_UTILIZATOR = `
  SELECT l.id_inscriere, l.pozitie, l.expirare_oferta,
         s.id_slot, s.id_facilitate, s.ora_inceput, s.ora_sfarsit, s.stare,
         f.capacitate_maxima, COUNT(r.id_rezervare)::int AS rezervari_active
  FROM lista_asteptare l
  JOIN slot s ON s.id_slot = l.id_slot
  JOIN facilitate f ON f.id_facilitate = s.id_facilitate
  LEFT JOIN rezervare r
    ON r.id_slot = s.id_slot AND r.stare_rezervare IN (:stariActive)
  WHERE l.id_utilizator = :idUtilizator
  GROUP BY l.id_inscriere, s.id_slot, f.capacitate_maxima
  ORDER BY s.ora_inceput, l.id_inscriere
`;

/**
 * O inscriere asa cum iese din API.
 * @typedef {{id_inscriere: number, pozitie: number,
 *   expirare_oferta: string | null,
 *   slot: import('../sloturi/slot.service.js').SlotPublic}} InscrierePublica
 */

/**
 * Pastreaza datele inscrierii care ies din API.
 * @param {{id_inscriere: number, pozitie: number,
 *   expirare_oferta: Date | null}} inscriere
 * @param {import('../sloturi/slot.service.js').SlotPublic} slot
 * @returns {InscrierePublica}
 */
function toInscrierePublica(inscriere, slot) {
  return {
    id_inscriere: inscriere.id_inscriere,
    pozitie: inscriere.pozitie,
    expirare_oferta:
      inscriere.expirare_oferta && toIsoRomania(inscriere.expirare_oferta),
    slot,
  };
}

/**
 * Verifica, cu slotul deja blocat, ca lista de asteptare are rost: slotul
 * este ocupat, dar inca se poate elibera un loc in el.
 * @param {import('../rezervari/rezervare.service.js').SlotBlocat} slot
 * @param {number} idUtilizator
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 * @throws {AppError} 409 SLOT_INDISPONIBIL daca slotul e in mentenanta sau a
 *   inceput; 409 REZERVARE_SUPRAPUSA daca utilizatorul are deja o rezervare
 *   activa pe slot; 409 SLOT_LIBER daca slotul mai are locuri libere.
 */
async function assertSlotOcupat(slot, idUtilizator, transaction) {
  if (slot.stare === STARE_MENTENANTA || slot.ora_inceput <= new Date()) {
    throw new AppError(
      HTTP_CONFLICT,
      'SLOT_INDISPONIBIL',
      'Slotul este in mentenanta sau a inceput deja.',
    );
  }
  const rezervariActive = await Rezervare.findAll({
    attributes: ['id_utilizator'],
    where: {
      id_slot: slot.id_slot,
      stare_rezervare: { [Op.in]: STARI_ACTIVE },
    },
    transaction,
  });
  if (
    rezervariActive.some(
      (rezervare) => rezervare.id_utilizator === idUtilizator,
    )
  ) {
    throw new AppError(
      HTTP_CONFLICT,
      'REZERVARE_SUPRAPUSA',
      'Ai deja o rezervare activa pe acest slot.',
    );
  }
  if (rezervariActive.length < slot.capacitate_maxima) {
    throw new AppError(
      HTTP_CONFLICT,
      'SLOT_LIBER',
      'Slotul are locuri libere: il poti rezerva direct.',
    );
  }
}

/**
 * Verifica, cu slotul deja blocat, ca utilizatorul nu e deja pe lista
 * slotului. Blocarea slotului face ca doua cereri simultane ale aceluiasi
 * utilizator sa treaca pe rand, deci a doua vede inscrierea primei.
 * @param {number} idUtilizator
 * @param {number} idSlot
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<void>}
 * @throws {AppError} 409 INSCRIERE_EXISTENTA daca e deja inscris.
 */
async function assertNeinscris(idUtilizator, idSlot, transaction) {
  const existenta = await Inscriere.findOne({
    where: { id_utilizator: idUtilizator, id_slot: idSlot },
    transaction,
  });
  if (existenta) {
    throw new AppError(
      HTTP_CONFLICT,
      'INSCRIERE_EXISTENTA',
      'Esti deja pe lista de asteptare a acestui slot.',
    );
  }
}

/**
 * Urmatoarea pozitie libera de pe lista slotului: dupa ultimul inscris.
 * @param {number} idSlot
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<number>}
 */
async function findPozitieUrmatoare(idSlot, transaction) {
  const [{ pozitie }] = await sequelize.query(
    `SELECT COALESCE(MAX(pozitie), 0) + 1 AS pozitie
     FROM lista_asteptare WHERE id_slot = :idSlot`,
    { type: QueryTypes.SELECT, replacements: { idSlot }, transaction },
  );
  return pozitie;
}

/**
 * Inscrie utilizatorul la coada listei de asteptare a unui slot. Randul
 * slotului ramane blocat pana la sfarsitul tranzactiei (ADR 0003), deci doua
 * inscrieri simultane primesc pozitii diferite.
 * @param {number} idUtilizator
 * @param {number} idSlot
 * @returns {Promise<InscrierePublica>}
 * @throws {AppError} 404 daca slotul nu exista; 409 SLOT_INDISPONIBIL daca
 *   slotul e in mentenanta sau a inceput; 409 REZERVARE_SUPRAPUSA daca are
 *   deja o rezervare activa pe slot; 409 SLOT_LIBER daca slotul mai are
 *   locuri libere; 409 INSCRIERE_EXISTENTA daca utilizatorul e deja
 *   pe lista slotului.
 */
export async function createInscriere(idUtilizator, idSlot) {
  const inscriere = await sequelize.transaction(async (transaction) => {
    const slot = await findSlotBlocat(idSlot, transaction);
    await assertSlotOcupat(slot, idUtilizator, transaction);
    await assertNeinscris(idUtilizator, idSlot, transaction);
    const pozitie = await findPozitieUrmatoare(idSlot, transaction);
    return Inscriere.create(
      { id_utilizator: idUtilizator, id_slot: idSlot, pozitie },
      { transaction },
    );
  });
  return toInscrierePublica(inscriere, await findSlotPublic(idSlot));
}

/**
 * Inscrierile utilizatorului pe listele de asteptare, in ordinea orei
 * slotului, fiecare cu pozitia lui pe lista.
 * @param {number} idUtilizator
 * @returns {Promise<InscrierePublica[]>}
 */
export async function findInscrieriUtilizator(idUtilizator) {
  const randuri = await sequelize.query(SQL_INSCRIERI_UTILIZATOR, {
    type: QueryTypes.SELECT,
    replacements: { idUtilizator, stariActive: STARI_ACTIVE },
  });
  return randuri.map((rand) =>
    toInscrierePublica(rand, toSlotPublic(rand, rand.capacitate_maxima)),
  );
}

/**
 * Inscrierea utilizatorului, citita in tranzactie.
 * @param {number} idInscriere
 * @param {number} idUtilizator
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<Inscriere>}
 * @throws {AppError} 404 daca inscrierea nu exista sau e a altui utilizator;
 *   raspunsul e acelasi, ca sa nu se afle ca inscrierea exista.
 */
async function findInscriereProprie(idInscriere, idUtilizator, transaction) {
  const inscriere = await Inscriere.findByPk(idInscriere, { transaction });
  if (!inscriere || inscriere.id_utilizator !== idUtilizator) {
    throw new AppError(
      HTTP_NOT_FOUND,
      'INSCRIERE_NEGASITA',
      `Inscrierea cu id ${idInscriere} nu exista.`,
    );
  }
  return inscriere;
}

/**
 * Retrage utilizatorul de pe lista de asteptare; cei din spatele lui urca un
 * loc. Randul slotului ramane blocat pana la sfarsitul tranzactiei, ca
 * inscrierile si retragerile de pe aceeasi lista sa treaca pe rand.
 * @param {number} idInscriere
 * @param {number} idUtilizator
 * @returns {Promise<void>}
 * @throws {AppError} 404 daca inscrierea nu exista sau e a altui utilizator.
 */
export async function removeInscriere(idInscriere, idUtilizator) {
  await sequelize.transaction(async (transaction) => {
    const { id_slot: idSlot } = await findInscriereProprie(
      idInscriere,
      idUtilizator,
      transaction,
    );
    await findSlotBlocat(idSlot, transaction);
    // Citita din nou dupa blocare: o retragere simultana din fata ei i-a
    // putut schimba pozitia, iar o cerere simultana identica a stears-o deja.
    const { pozitie } = await findInscriereProprie(
      idInscriere,
      idUtilizator,
      transaction,
    );
    await Inscriere.destroy({
      where: { id_inscriere: idInscriere },
      transaction,
    });
    // Constrangerea UNIQUE (id_slot, pozitie) e DEFERRABLE (migrarea 0007),
    // deci se verifica la sfarsitul UPDATE-ului, nu rand cu rand.
    await Inscriere.decrement('pozitie', {
      where: { id_slot: idSlot, pozitie: { [Op.gt]: pozitie } },
      transaction,
    });
  });
}
