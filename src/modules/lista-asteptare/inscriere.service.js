// Regulile pentru lista de asteptare. Serviciul nu cunoaste req/res: primeste
// date simple si arunca AppError pentru situatiile prevazute.
import { Op, QueryTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';
import { AppError } from '../../utils/app-error.js';
import { toIsoRomania } from '../../utils/ora-romania.js';
import {
  publishListaActualizata,
  publishOferte,
  publishSlotActualizat,
} from '../evenimente/eveniment.service.js';
import { Rezervare, STARI_ACTIVE } from '../rezervari/rezervare.model.js';
import {
  findSlotBlocat,
  insertRezervare,
} from '../rezervari/rezervare.service.js';
import {
  SQL_LOCURI_OFERITE,
  findSlotPublic,
  toSlotPublic,
} from '../sloturi/slot.service.js';

import { Inscriere } from './inscriere.model.js';
import {
  countLocuriOferite,
  createOferte,
  deleteInscriere,
  expireOferte,
} from './oferta.service.js';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_GONE = 410;
const STARE_MENTENANTA = 'Mentenanta';

// Inscrierile unui utilizator, fiecare cu slotul ei si ocuparea lui calculata
// (ADR 0003), in ordinea orei slotului.
const SQL_INSCRIERI_UTILIZATOR = `
  SELECT l.id_inscriere, l.pozitie, l.expirare_oferta,
         s.id_slot, s.id_facilitate, s.ora_inceput, s.ora_sfarsit, s.stare,
         f.capacitate_maxima, COUNT(r.id_rezervare)::int AS rezervari_active,
         ${SQL_LOCURI_OFERITE}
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
  const locuriOferite = await countLocuriOferite(slot.id_slot, transaction);
  if (rezervariActive.length + locuriOferite < slot.capacitate_maxima) {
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
 * Anunta pe fluxul de evenimente rezultatul expirarii ofertelor unui slot:
 * ofertele noi, starea slotului si, daca cineva a urcat, lista schimbata.
 * @param {number} idSlot
 * @param {{oferte: import('./oferta.service.js').OfertaNoua[],
 *   listaSchimbata: boolean}} expirare rezultatul lui expireOferte
 * @returns {Promise<void>}
 */
async function publishExpirare(idSlot, { oferte, listaSchimbata }) {
  publishOferte(oferte);
  await publishSlotActualizat(idSlot);
  if (listaSchimbata) {
    publishListaActualizata(idSlot);
  }
}

/**
 * Trece ofertele expirate la urmatorii de pe liste, pe toate sloturile, si le
 * anunta pe fluxul de evenimente. Ruleaza periodic din server.js si inaintea
 * cererilor care depind de oferte, ca expirarea sa nu astepte timerul.
 * Fiecare slot are tranzactia lui, cu randul slotului blocat (ADR 0003).
 * @returns {Promise<void>}
 */
export async function processOferteExpirate() {
  const sloturi = await Inscriere.findAll({
    attributes: ['id_slot'],
    where: { expirare_oferta: { [Op.lte]: new Date() } },
    group: ['id_slot'],
    raw: true,
  });
  for (const { id_slot: idSlot } of sloturi) {
    const expirare = await sequelize.transaction(async (transaction) =>
      expireOferte(await findSlotBlocat(idSlot, transaction), transaction),
    );
    await publishExpirare(idSlot, expirare);
  }
}

/**
 * Inscrierile utilizatorului pe listele de asteptare, in ordinea orei
 * slotului, fiecare cu pozitia lui pe lista. Ofertele expirate se trec
 * inainte la urmatorii, ca utilizatorul sa-si vada oferta proaspata.
 * @param {number} idUtilizator
 * @returns {Promise<InscrierePublica[]>}
 */
export async function findInscrieriUtilizator(idUtilizator) {
  await processOferteExpirate();
  const randuri = await sequelize.query(SQL_INSCRIERI_UTILIZATOR, {
    type: QueryTypes.SELECT,
    replacements: {
      idUtilizator,
      stariActive: STARI_ACTIVE,
    },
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
 * Inscrierea utilizatorului, cu slotul ei blocat pana la sfarsitul
 * tranzactiei, ca inscrierile, retragerile si ofertele de pe aceeasi lista sa
 * treaca pe rand. Inscrierea se citeste din nou dupa blocare: o retragere
 * simultana din fata ei i-a putut schimba pozitia, iar o cerere simultana
 * identica a stears-o deja.
 * @param {number} idInscriere
 * @param {number} idUtilizator
 * @param {import('sequelize').Transaction} transaction
 * @returns {Promise<{inscriere: Inscriere,
 *   slot: import('../rezervari/rezervare.service.js').SlotBlocat}>}
 * @throws {AppError} 404 daca inscrierea nu exista sau e a altui utilizator.
 */
async function findInscriereBlocata(idInscriere, idUtilizator, transaction) {
  const { id_slot: idSlot } = await findInscriereProprie(
    idInscriere,
    idUtilizator,
    transaction,
  );
  const slot = await findSlotBlocat(idSlot, transaction);
  const inscriere = await findInscriereProprie(
    idInscriere,
    idUtilizator,
    transaction,
  );
  return { inscriere, slot };
}

/**
 * Retrage utilizatorul de pe lista de asteptare; cei din spatele lui urca un
 * loc, iar daca avea o oferta activa, locul ei se ofera urmatorului. Randul
 * slotului ramane blocat pana la sfarsitul tranzactiei, ca inscrierile si
 * retragerile de pe aceeasi lista sa treaca pe rand.
 * @param {number} idInscriere
 * @param {number} idUtilizator
 * @returns {Promise<void>}
 * @throws {AppError} 404 daca inscrierea nu exista sau e a altui utilizator.
 */
export async function removeInscriere(idInscriere, idUtilizator) {
  const { idSlot, oferte, listaSchimbata } = await sequelize.transaction(
    async (transaction) => {
      const { inscriere, slot } = await findInscriereBlocata(
        idInscriere,
        idUtilizator,
        transaction,
      );
      const listaSchimbata = await deleteInscriere(inscriere, transaction);
      // Daca pleca cu o oferta activa, locul ei trece la urmatorul.
      return {
        idSlot: slot.id_slot,
        oferte: await createOferte(slot, transaction),
        listaSchimbata,
      };
    },
  );
  if (oferte.length > 0) {
    publishOferte(oferte);
    await publishSlotActualizat(idSlot);
  }
  if (listaSchimbata) {
    publishListaActualizata(idSlot);
  }
}

/**
 * Accepta oferta inscrierii: rezerva locul tinut de ea si scoate inscrierea
 * de pe lista. Randul slotului ramane blocat pana la sfarsitul tranzactiei,
 * ca la rezervarea directa (ADR 0003).
 * @param {number} idInscriere
 * @param {number} idUtilizator
 * @returns {Promise<import('../rezervari/rezervare.service.js').RezervarePublica>}
 * @throws {AppError} 404 daca inscrierea nu exista sau e a altui utilizator;
 *   410 OFERTA_EXPIRATA daca termenul a trecut (inscrierea iese de pe lista si
 *   locul se ofera urmatorului); 409 OFERTA_INEXISTENTA daca inscrierea nu
 *   are oferta; erorile de la insertRezervare daca locul nu poate fi
 *   rezervat.
 */
export async function acceptOferta(idInscriere, idUtilizator) {
  const rezultat = await sequelize.transaction(async (transaction) => {
    const { inscriere, slot } = await findInscriereBlocata(
      idInscriere,
      idUtilizator,
      transaction,
    );
    if (!inscriere.expirare_oferta) {
      throw new AppError(
        HTTP_CONFLICT,
        'OFERTA_INEXISTENTA',
        'Nu ai o oferta pentru acest slot: asteapta-ti randul pe lista.',
      );
    }
    if (inscriere.expirare_oferta <= new Date()) {
      return { slot, ...(await expireOferte(slot, transaction)) };
    }
    const rezervare = await insertRezervare(
      slot,
      idUtilizator,
      transaction,
      idInscriere,
    );
    const listaSchimbata = await deleteInscriere(inscriere, transaction);
    return { slot, rezervare, listaSchimbata };
  });
  if (!rezultat.rezervare) {
    // Expirarea s-a salvat, deci urmatorul afla de oferta lui inainte de 410.
    await publishExpirare(rezultat.slot.id_slot, rezultat);
    throw new AppError(
      HTTP_GONE,
      'OFERTA_EXPIRATA',
      'Oferta a expirat si a trecut la urmatorul utilizator.',
    );
  }
  if (rezultat.listaSchimbata) {
    publishListaActualizata(rezultat.slot.id_slot);
  }
  return rezultat.rezervare;
}
