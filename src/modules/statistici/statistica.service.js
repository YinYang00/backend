// Statisticile pentru administrator (YT-97), calculate direct in SQL din
// sloturi si rezervari. Perioada e data in zile din calendarul Romaniei, cu
// ambele capete incluse; un slot intra in perioada dupa ziua in care incepe.
import { QueryTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';
import { FUS_ORAR } from '../../utils/ora-romania.js';
import {
  STARE_ANULATA,
  STARE_PREZENTA_CONFIRMATA,
} from '../rezervari/rezervare.model.js';

const STARE_MENTENANTA = 'Mentenanta';
const STARE_NEONORATA = 'Neonorata';
const SECUNDE_PE_ORA = 3600;
const ZECIMALE_ORE = 2;
const ZECIMALE_RATA = 4;

// Sloturile in mentenanta nu se pot rezerva, deci nu se numara deloc.
const FILTRU_SLOT_PERIOADA = `
  s.stare <> :stare_mentenanta
  AND (s.ora_inceput AT TIME ZONE :fus)::date BETWEEN :de_la AND :pana_la
`;

/**
 * Parametrii comuni ai interogarilor: perioada si starile folosite in SQL.
 * @param {{de_la: string, pana_la: string}} perioada
 * @returns {Record<string, string>}
 */
function getReplacements({ de_la: deLa, pana_la: panaLa }) {
  return {
    fus: FUS_ORAR,
    de_la: deLa,
    pana_la: panaLa,
    stare_mentenanta: STARE_MENTENANTA,
    stare_anulata: STARE_ANULATA,
    stare_neonorata: STARE_NEONORATA,
    stare_prezenta: STARE_PREZENTA_CONFIRMATA,
  };
}

/**
 * Rotunjeste un numar la zecimalele date.
 * @param {number} valoare
 * @param {number} zecimale
 * @returns {number}
 */
function round(valoare, zecimale) {
  const factor = 10 ** zecimale;
  return Math.round(valoare * factor) / factor;
}

/**
 * Raportul dintre o parte si un total, sau null cand totalul e 0.
 * @param {number} parte
 * @param {number} total
 * @returns {number | null}
 */
function toRata(parte, total) {
  return total === 0 ? null : round(parte / total, ZECIMALE_RATA);
}

// Rezervarile anulate nu ocupa loc; neonoratele au tinut locul, deci se
// numara.
const SQL_OCUPARE = `
  SELECT f.id_facilitate,
         f.denumire,
         COALESCE(SUM(durata.secunde * f.capacitate_maxima), 0)
           AS secunde_disponibile,
         COALESCE(SUM(durata.secunde * ocupate.numar), 0) AS secunde_rezervate
  FROM facilitate f
  LEFT JOIN slot s
    ON s.id_facilitate = f.id_facilitate AND ${FILTRU_SLOT_PERIOADA}
  LEFT JOIN LATERAL (
    SELECT EXTRACT(EPOCH FROM s.ora_sfarsit - s.ora_inceput) AS secunde
  ) durata ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS numar
    FROM rezervare r
    WHERE r.id_slot = s.id_slot AND r.stare_rezervare <> :stare_anulata
  ) ocupate ON TRUE
  GROUP BY f.id_facilitate, f.denumire
  ORDER BY f.denumire, f.id_facilitate
`;

/**
 * Ocuparea fiecarei facilitati intr-o perioada: orele rezervate (orele
 * slotului pentru fiecare rezervare neanulata), orele disponibile (orele
 * sloturilor care nu sunt in mentenanta, inmultite cu capacitatea) si rata
 * dintre ele. O facilitate fara sloturi in perioada are rata 0.
 * @param {{de_la: string, pana_la: string}} perioada Zile `YYYY-MM-DD`.
 * @returns {Promise<Array<{id_facilitate: number, denumire: string,
 *   ore_rezervate: number, ore_disponibile: number, rata_ocupare: number}>>}
 */
export async function findOcupare(perioada) {
  const randuri = await sequelize.query(SQL_OCUPARE, {
    replacements: getReplacements(perioada),
    type: QueryTypes.SELECT,
  });
  return randuri.map((rand) => {
    const disponibile = Number(rand.secunde_disponibile);
    const rezervate = Number(rand.secunde_rezervate);
    return {
      id_facilitate: rand.id_facilitate,
      denumire: rand.denumire,
      ore_rezervate: round(rezervate / SECUNDE_PE_ORA, ZECIMALE_ORE),
      ore_disponibile: round(disponibile / SECUNDE_PE_ORA, ZECIMALE_ORE),
      rata_ocupare: toRata(rezervate, disponibile) ?? 0,
    };
  });
}

// Doar rezervarile terminate (cu prezenta confirmata sau neonorate) arata daca
// utilizatorul vine; cele inca Confirmate nu intra in rata.
const SQL_UTILIZATORI = `
  SELECT u.id_utilizator,
         u.nume,
         u.email,
         COUNT(*) AS numar_rezervari,
         COUNT(*) FILTER (WHERE r.stare_rezervare = :stare_neonorata)
           AS numar_neonorate,
         COUNT(*) FILTER (WHERE r.stare_rezervare = :stare_prezenta)
           AS numar_prezente
  FROM rezervare r
  JOIN slot s ON s.id_slot = r.id_slot
  JOIN utilizator u ON u.id_utilizator = r.id_utilizator
  WHERE r.stare_rezervare <> :stare_anulata AND ${FILTRU_SLOT_PERIOADA}
  GROUP BY u.id_utilizator, u.nume, u.email
  ORDER BY numar_rezervari DESC, u.id_utilizator
  LIMIT :limita
`;

/**
 * Utilizatorii cu cele mai multe rezervari neanulate dintr-o perioada, cu
 * rata de neonorare: neonorate / (neonorate + prezente confirmate), sau null
 * daca utilizatorul nu are inca rezervari terminate.
 * @param {{de_la: string, pana_la: string, limita: number}} filtru
 * @returns {Promise<Array<{id_utilizator: number, nume: string,
 *   email: string, numar_rezervari: number, numar_neonorate: number,
 *   rata_neonorare: number | null}>>}
 */
export async function findTopUtilizatori(filtru) {
  const randuri = await sequelize.query(SQL_UTILIZATORI, {
    replacements: { ...getReplacements(filtru), limita: filtru.limita },
    type: QueryTypes.SELECT,
  });
  return randuri.map((rand) => {
    const neonorate = Number(rand.numar_neonorate);
    return {
      id_utilizator: rand.id_utilizator,
      nume: rand.nume,
      email: rand.email,
      numar_rezervari: Number(rand.numar_rezervari),
      numar_neonorate: neonorate,
      rata_neonorare: toRata(
        neonorate,
        neonorate + Number(rand.numar_prezente),
      ),
    };
  });
}
