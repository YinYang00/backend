import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const API = '/api/v1';
const ORA_MS = 60 * 60 * 1000;
const MINUT_MS = 60 * 1000;
// Termenul implicit al ofertei, cand OFERTA_MINUTE lipseste din mediu.
const TERMEN_OFERTA_MS = 45 * MINUT_MS;
// Ceasul controlat: doar Date e fals, timerele raman reale pentru driverul pg.
const ACUM = new Date('2099-03-10T10:00:00+02:00');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(ACUM);
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Avanseaza ceasul controlat.
 * @param {number} ms
 */
function avanseazaCeasul(ms) {
  vi.setSystemTime(new Date(Date.now() + ms));
}

/**
 * Creeaza direct in baza o facilitate si un slot al ei, care incepe a doua zi
 * dupa ACUM si dureaza o ora.
 * @param {{capacitate?: number}} [optiuni]
 * @returns {Promise<{facilitate: Facilitate, slot: Slot}>}
 */
async function createSlot({ capacitate = 1 } = {}) {
  const facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: capacitate,
    locatie: 'Baza sportiva USV',
  });
  const inceput = new Date(ACUM.getTime() + 24 * ORA_MS);
  const slot = await Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: inceput,
    ora_sfarsit: new Date(inceput.getTime() + ORA_MS),
  });
  return { facilitate, slot };
}

/**
 * Cerere autentificata catre API.
 * @param {'get' | 'post' | 'patch'} metoda
 * @param {string} cale
 * @param {string} token
 * @param {object} [corp]
 * @returns {Promise<import('supertest').Response>}
 */
function cerere(metoda, cale, token, corp) {
  const req = request(app)
    [metoda](`${API}${cale}`)
    .set('Authorization', `Bearer ${token}`);
  return corp ? req.send(corp) : req;
}

/**
 * Rezerva slotul prin API si intoarce rezervarea.
 * @param {string} token
 * @param {Slot} slot
 * @returns {Promise<object>}
 */
async function rezerva(token, slot) {
  const res = await cerere('post', '/rezervari', token, {
    id_slot: slot.id_slot,
  });
  expect(res.status).toBe(201);
  return res.body;
}

/**
 * Inscrie utilizatorul pe lista slotului prin API si intoarce inscrierea.
 * @param {string} token
 * @param {Slot} slot
 * @returns {Promise<object>}
 */
async function inscrie(token, slot) {
  const res = await cerere('post', '/lista-asteptare', token, {
    id_slot: slot.id_slot,
  });
  expect(res.status).toBe(201);
  return res.body;
}

/**
 * Anuleaza rezervarea prin API.
 * @param {string} token
 * @param {{id_rezervare: number}} rezervare
 * @returns {Promise<void>}
 */
async function anuleaza(token, rezervare) {
  const res = await cerere(
    'post',
    `/rezervari/${rezervare.id_rezervare}/anulare`,
    token,
  );
  expect(res.status).toBe(200);
}

/**
 * Inscrierile utilizatorului, asa cum le vede el.
 * @param {string} token
 * @returns {Promise<object[]>}
 */
async function getInscrieri(token) {
  const res = await cerere('get', '/lista-asteptare', token);
  expect(res.status).toBe(200);
  return res.body;
}

/**
 * Un slot cu capacitatea 1, rezervat de titular, cu primul si alDoilea pe
 * lista lui, in aceasta ordine.
 * @returns {Promise<object>}
 */
async function createSlotCuLista() {
  const { facilitate, slot } = await createSlot();
  const titular = await createUtilizatorAutentificat();
  const primul = await createUtilizatorAutentificat();
  const alDoilea = await createUtilizatorAutentificat();
  const rezervare = await rezerva(titular.token, slot);
  const inscrierePrimul = await inscrie(primul.token, slot);
  const inscriereAlDoilea = await inscrie(alDoilea.token, slot);
  return {
    facilitate,
    slot,
    titular,
    primul,
    alDoilea,
    rezervare,
    inscrierePrimul,
    inscriereAlDoilea,
  };
}

/**
 * Slotul asa cum il vede un guest in lista zilei lui.
 * @param {Facilitate} facilitate
 * @param {Slot} slot
 * @returns {Promise<object>}
 */
async function getSlotPublic(facilitate, slot) {
  const res = await request(app)
    .get(`${API}/facilitati/${facilitate.id_facilitate}/sloturi`)
    .query({ data: '2099-03-11' });
  return res.body.find((rand) => rand.id_slot === slot.id_slot);
}

/**
 * Blocheaza sau deblocheaza slotul, ca administrator.
 * @param {Slot} slot
 * @param {'Mentenanta' | 'Liber'} stare
 * @returns {Promise<void>}
 */
async function schimbaStareaSlotului(slot, stare) {
  const { token } = await createUtilizatorAutentificat({
    rol: 'Administrator',
  });
  const res = await cerere('patch', `/sloturi/${slot.id_slot}`, token, {
    stare,
  });
  expect(res.status).toBe(200);
}

describe('oferta la anularea unei rezervari', () => {
  it('primul de pe lista primeste oferta cu termen, ceilalti nu', async () => {
    const { titular, primul, alDoilea, rezervare } = await createSlotCuLista();

    await anuleaza(titular.token, rezervare);

    const [inscrierePrimul] = await getInscrieri(primul.token);
    expect(inscrierePrimul.expirare_oferta).toBe('2099-03-10T10:45:00+02:00');
    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);
    expect(inscriereAlDoilea.expirare_oferta).toBeNull();
  });

  it('locul oferit nu poate fi rezervat de altcineva si nu apare liber', async () => {
    const { facilitate, slot, titular, rezervare } = await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    const altul = await createUtilizatorAutentificat();

    const res = await cerere('post', '/rezervari', altul.token, {
      id_slot: slot.id_slot,
    });

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('SLOT_OCUPAT');
    expect(await getSlotPublic(facilitate, slot)).toMatchObject({
      stare: 'Ocupat',
      locuri_libere: 0,
    });
    // Slotul ramane ocupat, deci altul se poate inscrie la coada listei.
    expect((await inscrie(altul.token, slot)).pozitie).toBe(3);
  });
});

/**
 * Trimite acceptarea ofertei unei inscrieri.
 * @param {string} token
 * @param {number | string} idInscriere
 * @returns {Promise<import('supertest').Response>}
 */
function postAcceptare(token, idInscriere) {
  return cerere('post', `/lista-asteptare/${idInscriere}/acceptare`, token);
}

describe('POST /lista-asteptare/:id_inscriere/acceptare', () => {
  it('raspunde 201 cu rezervarea, iar inscrierea iese de pe lista', async () => {
    const { facilitate, slot, titular, primul, alDoilea, rezervare } =
      await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    const [oferta] = await getInscrieri(primul.token);

    const res = await postAcceptare(primul.token, oferta.id_inscriere);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      stare_rezervare: 'Confirmata',
      cod_qr: expect.any(String),
      slot: { id_slot: slot.id_slot },
      facilitate: { id_facilitate: facilitate.id_facilitate },
    });
    expect(await getInscrieri(primul.token)).toEqual([]);
    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);
    expect(inscriereAlDoilea).toMatchObject({
      pozitie: 1,
      expirare_oferta: null,
    });
    expect(await getSlotPublic(facilitate, slot)).toMatchObject({
      stare: 'Ocupat',
      locuri_libere: 0,
    });
  });

  it('raspunde 404 pentru inscrierea altui utilizator', async () => {
    const { titular, primul, alDoilea, rezervare } = await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    const [oferta] = await getInscrieri(primul.token);

    const res = await postAcceptare(alDoilea.token, oferta.id_inscriere);

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('INSCRIERE_NEGASITA');
  });

  it('raspunde 409 OFERTA_INEXISTENTA daca inscrierea nu are oferta', async () => {
    const { alDoilea, inscriereAlDoilea, titular, rezervare } =
      await createSlotCuLista();
    await anuleaza(titular.token, rezervare);

    const res = await postAcceptare(
      alDoilea.token,
      inscriereAlDoilea.id_inscriere,
    );

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('OFERTA_INEXISTENTA');
  });

  it('raspunde 410 OFERTA_EXPIRATA dupa termen, iar oferta trece la urmatorul', async () => {
    const { titular, primul, alDoilea, rezervare, inscrierePrimul } =
      await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    avanseazaCeasul(TERMEN_OFERTA_MS + MINUT_MS);

    const res = await postAcceptare(primul.token, inscrierePrimul.id_inscriere);

    expect(res.status).toBe(410);
    expect(res.body.cod).toBe('OFERTA_EXPIRATA');
    expect(await getInscrieri(primul.token)).toEqual([]);
    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);
    expect(inscriereAlDoilea).toMatchObject({
      pozitie: 1,
      expirare_oferta: '2099-03-10T11:31:00+02:00',
    });
  });
});

describe('expirarea ofertei', () => {
  it('dupa termen oferta trece singura la urmatorul, iar locul ramane tinut', async () => {
    const { facilitate, slot, titular, primul, alDoilea, rezervare } =
      await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    avanseazaCeasul(TERMEN_OFERTA_MS);

    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);

    expect(inscriereAlDoilea).toMatchObject({
      pozitie: 1,
      expirare_oferta: '2099-03-10T11:30:00+02:00',
    });
    expect(await getInscrieri(primul.token)).toEqual([]);
    expect(await getSlotPublic(facilitate, slot)).toMatchObject({
      locuri_libere: 0,
    });
  });

  it('cu un minut inainte de termen oferta e inca a primului', async () => {
    const { titular, primul, rezervare } = await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    avanseazaCeasul(TERMEN_OFERTA_MS - MINUT_MS);

    const [oferta] = await getInscrieri(primul.token);
    const res = await postAcceptare(primul.token, oferta.id_inscriere);

    expect(res.status).toBe(201);
  });

  it('o rezervare directa dupa termen nu ia locul urmatorului de pe lista', async () => {
    const { slot, titular, alDoilea, rezervare } = await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    avanseazaCeasul(TERMEN_OFERTA_MS);
    const altul = await createUtilizatorAutentificat();

    const res = await cerere('post', '/rezervari', altul.token, {
      id_slot: slot.id_slot,
    });

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('SLOT_OCUPAT');
    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);
    expect(inscriereAlDoilea.expirare_oferta).toBe('2099-03-10T11:30:00+02:00');
  });
});

describe('DELETE /lista-asteptare/:id_inscriere cu oferta activa', () => {
  it('oferta trece imediat la urmatorul de pe lista', async () => {
    const { titular, primul, alDoilea, rezervare, inscrierePrimul } =
      await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    avanseazaCeasul(10 * MINUT_MS);

    const res = await request(app)
      .delete(`${API}/lista-asteptare/${inscrierePrimul.id_inscriere}`)
      .set('Authorization', `Bearer ${primul.token}`);

    expect(res.status).toBe(204);
    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);
    expect(inscriereAlDoilea).toMatchObject({
      pozitie: 1,
      expirare_oferta: '2099-03-10T10:55:00+02:00',
    });
  });
});

describe('PATCH /sloturi/:id_slot si lista de asteptare', () => {
  it('blocarea pentru mentenanta goleste lista slotului', async () => {
    const { slot, primul, alDoilea } = await createSlotCuLista();

    await schimbaStareaSlotului(slot, 'Mentenanta');

    expect(await getInscrieri(primul.token)).toEqual([]);
    expect(await getInscrieri(alDoilea.token)).toEqual([]);
  });

  it('oferta activa dispare la blocare si nu mai tine locul dupa deblocare', async () => {
    const { facilitate, slot, titular, primul, rezervare } =
      await createSlotCuLista();
    await anuleaza(titular.token, rezervare);
    const [oferta] = await getInscrieri(primul.token);
    expect(oferta.expirare_oferta).not.toBeNull();

    await schimbaStareaSlotului(slot, 'Mentenanta');
    expect(await getInscrieri(primul.token)).toEqual([]);
    expect(await getSlotPublic(facilitate, slot)).toMatchObject({
      stare: 'Mentenanta',
      locuri_libere: 1,
    });
    await schimbaStareaSlotului(slot, 'Liber');

    expect(await getSlotPublic(facilitate, slot)).toMatchObject({
      stare: 'Liber',
      locuri_libere: 1,
    });
    const altul = await createUtilizatorAutentificat();
    await rezerva(altul.token, slot);
  });
});
