// Statisticile pentru administrator (YT-97): ocuparea facilitatilor intr-o
// perioada, exportul ei CSV si topul utilizatorilor cu rata de neonorare.
// Datele de proba se creeaza direct in baza, cu rezultatele calculate de mana.
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { Rezervare } from '../src/modules/rezervari/rezervare.model.js';
import { createSlotDirect } from './setup/slot-direct.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const API = '/api/v1/statistici';
const PERIOADA = 'de_la=2099-03-10&pana_la=2099-03-11';
// Randurile CSV se termina in CRLF (RFC 4180).
const CRLF = '\r\n';

let numarCoduri = 0;

/**
 * Trimite un GET autentificat catre statistici.
 * @param {string} cale de exemplu `/ocupare?de_la=...`
 * @param {string} token
 * @returns {Promise<import('supertest').Response>}
 */
function getStatistici(cale, token) {
  return request(app)
    .get(`${API}${cale}`)
    .set('Authorization', `Bearer ${token}`);
}

/**
 * Creeaza direct in baza o rezervare in starea data.
 * @param {number} idUtilizator
 * @param {number} idSlot
 * @param {string} stare
 * @returns {Promise<Rezervare>}
 */
function createRezervare(idUtilizator, idSlot, stare) {
  numarCoduri += 1;
  return Rezervare.create({
    id_utilizator: idUtilizator,
    id_slot: idSlot,
    stare_rezervare: stare,
    cod_qr: `cod-statistici-${numarCoduri}`,
  });
}

/**
 * Creeaza datele de proba din perioada 10-11 martie 2099 (ora Romaniei):
 * - Bazin (capacitate 4), fara sloturi: 0 ore disponibile;
 * - Teren tenis (capacitate 2), cu sloturi de o ora:
 *   - 10 martie 00:30 (inca 9 martie in UTC), fara rezervari;
 *   - 11 martie 10:00: Ana Confirmata, Bogdan PrezentaConfirmata,
 *     Cezar Anulata (nu se numara);
 *   - 11 martie 11:00: Ana Neonorata;
 *   - 11 martie 12:00 in mentenanta, cu Cezar Confirmata (nu se numara);
 *   - 12 martie 00:30, in afara perioadei: Bogdan Confirmata.
 * Tenisul are deci 3 sloturi x 2 locuri = 6 ore disponibile si 3 ore
 * rezervate.
 * @returns {Promise<{bazin: Facilitate, tenis: Facilitate, ana: object,
 *   bogdan: object, cezar: object}>}
 */
async function createDateProba() {
  const bazin = await Facilitate.create({
    denumire: 'Bazin',
    tip: 'Inot',
    capacitate_maxima: 4,
    locatie: 'Complex sportiv USV',
  });
  const tenis = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: 2,
    locatie: 'Baza sportiva USV',
  });
  const id = tenis.id_facilitate;
  await createSlotDirect(id, '2099-03-10T00:30:00+02:00');
  const slot10 = await createSlotDirect(id, '2099-03-11T10:00:00+02:00');
  const slot11 = await createSlotDirect(id, '2099-03-11T11:00:00+02:00');
  const slotMentenanta = await createSlotDirect(
    id,
    '2099-03-11T12:00:00+02:00',
    'Mentenanta',
  );
  const slotDupa = await createSlotDirect(id, '2099-03-12T00:30:00+02:00');

  const { utilizator: ana } = await createUtilizatorAutentificat({
    nume: 'Ana',
  });
  const { utilizator: bogdan } = await createUtilizatorAutentificat({
    nume: 'Bogdan',
  });
  const { utilizator: cezar } = await createUtilizatorAutentificat({
    nume: 'Cezar',
  });
  await createRezervare(ana.id_utilizator, slot10.id_slot, 'Confirmata');
  await createRezervare(
    bogdan.id_utilizator,
    slot10.id_slot,
    'PrezentaConfirmata',
  );
  await createRezervare(cezar.id_utilizator, slot10.id_slot, 'Anulata');
  await createRezervare(ana.id_utilizator, slot11.id_slot, 'Neonorata');
  // Ramasa din date vechi: blocarea anuleaza rezervarile, dar calculul nu
  // trebuie sa se bazeze pe asta.
  await createRezervare(
    cezar.id_utilizator,
    slotMentenanta.id_slot,
    'Confirmata',
  );
  await createRezervare(bogdan.id_utilizator, slotDupa.id_slot, 'Confirmata');
  return { bazin, tenis, ana, bogdan, cezar };
}

/**
 * Tokenul unui administrator nou.
 * @returns {Promise<string>}
 */
async function getTokenAdmin() {
  const { token } = await createUtilizatorAutentificat({
    rol: 'Administrator',
  });
  return token;
}

describe('GET /statistici/ocupare', () => {
  it('da orele rezervate si disponibile pe facilitate, fara mentenanta si anulari', async () => {
    await createDateProba();
    const token = await getTokenAdmin();

    const res = await getStatistici(`/ocupare?${PERIOADA}`, token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        denumire: 'Bazin',
        ore_rezervate: 0,
        ore_disponibile: 0,
        rata_ocupare: 0,
      }),
      expect.objectContaining({
        denumire: 'Teren tenis',
        ore_rezervate: 3,
        ore_disponibile: 6,
        rata_ocupare: 0.5,
      }),
    ]);
  });
});

describe('accesul la statistici', () => {
  it.each(['/ocupare', '/ocupare.csv', '/utilizatori'])(
    'refuza cu 403 un student la %s',
    async (cale) => {
      const { token } = await createUtilizatorAutentificat();

      const res = await getStatistici(`${cale}?${PERIOADA}`, token);

      expect(res.status).toBe(403);
      expect(res.body.cod).toBe('ACCES_INTERZIS');
    },
  );

  it('refuza cu 401 o cerere fara token', async () => {
    const res = await request(app).get(`${API}/ocupare?${PERIOADA}`);

    expect(res.status).toBe(401);
  });
});

describe('perioada statisticilor', () => {
  it.each([
    ['fara pana_la', 'de_la=2099-03-10'],
    ['cu o zi care nu exista', 'de_la=2099-02-30&pana_la=2099-03-11'],
    ['cu pana_la inainte de de_la', 'de_la=2099-03-11&pana_la=2099-03-10'],
    ['mai lunga de un an', 'de_la=2098-01-01&pana_la=2099-01-05'],
  ])('refuza cu 400 o perioada %s', async (_caz, perioada) => {
    const token = await getTokenAdmin();

    const res = await getStatistici(`/ocupare?${perioada}`, token);

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });
});

describe('GET /statistici/ocupare.csv', () => {
  it('exporta ocuparea ca fisier CSV', async () => {
    const { bazin, tenis } = await createDateProba();
    const token = await getTokenAdmin();

    const res = await getStatistici(`/ocupare.csv?${PERIOADA}`, token);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename=ocupare-2099-03-10-2099-03-11.csv',
    );
    expect(res.text).toBe(
      [
        'id_facilitate,denumire,ore_rezervate,ore_disponibile,rata_ocupare',
        `${bazin.id_facilitate},Bazin,0,0,0`,
        `${tenis.id_facilitate},Teren tenis,3,6,0.5`,
        '',
      ].join(CRLF),
    );
  });

  it('pune intre ghilimele denumirile cu virgula, ghilimele sau formule', async () => {
    const sala = await Facilitate.create({
      denumire: 'Sala "Mare", etaj 1',
      tip: 'Sala',
      capacitate_maxima: 1,
      locatie: 'Corp A',
    });
    const formula = await Facilitate.create({
      denumire: '=HYPERLINK("x")',
      tip: 'Sala',
      capacitate_maxima: 1,
      locatie: 'Corp B',
    });
    const token = await getTokenAdmin();

    const res = await getStatistici(`/ocupare.csv?${PERIOADA}`, token);

    // Ordinea dintre cele doua depinde de colatia bazei, deci nu se verifica.
    expect(res.text.split(CRLF).slice(1, 3)).toEqual(
      expect.arrayContaining([
        `${formula.id_facilitate},"'=HYPERLINK(""x"")",0,0,0`,
        `${sala.id_facilitate},"Sala ""Mare"", etaj 1",0,0,0`,
      ]),
    );
  });

  it('refuza cu 400 o perioada invalida', async () => {
    const token = await getTokenAdmin();

    const res = await getStatistici('/ocupare.csv?de_la=2099-03-10', token);

    expect(res.status).toBe(400);
  });
});

describe('GET /statistici/utilizatori', () => {
  it('da topul utilizatorilor dupa rezervari, cu rata de neonorare', async () => {
    const { ana, bogdan } = await createDateProba();
    const token = await getTokenAdmin();

    const res = await getStatistici(`/utilizatori?${PERIOADA}`, token);

    // Ana: o rezervare Confirmata (inca neterminata) si una Neonorata, deci
    // rata 1/1. Bogdan: in perioada doar PrezentaConfirmata, rata 0. Cezar
    // are doar o anulare, deci lipseste.
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id_utilizator: ana.id_utilizator,
        nume: 'Ana',
        email: ana.email,
        numar_rezervari: 2,
        numar_neonorate: 1,
        rata_neonorare: 1,
      },
      {
        id_utilizator: bogdan.id_utilizator,
        nume: 'Bogdan',
        email: bogdan.email,
        numar_rezervari: 1,
        numar_neonorate: 0,
        rata_neonorare: 0,
      },
    ]);
  });

  it('da rata null cand utilizatorul nu are rezervari terminate', async () => {
    const { ana } = await createDateProba();
    const token = await getTokenAdmin();

    const res = await getStatistici(
      '/utilizatori?de_la=2099-03-11&pana_la=2099-03-11&limita=1',
      token,
    );

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ id_utilizator: ana.id_utilizator });

    const viitor = await getStatistici(
      '/utilizatori?de_la=2099-03-12&pana_la=2099-03-12',
      token,
    );
    expect(viitor.body).toEqual([
      expect.objectContaining({ numar_rezervari: 1, rata_neonorare: null }),
    ]);
  });

  it.each(['0', '101', 'abc'])('refuza cu 400 limita=%s', async (limita) => {
    const token = await getTokenAdmin();

    const res = await getStatistici(
      `/utilizatori?${PERIOADA}&limita=${limita}`,
      token,
    );

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });
});
