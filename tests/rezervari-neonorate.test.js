// Eliberarea automata la neprezentare (YT-93): dupa inchiderea ferestrei de
// check-in, job-ul trece in Neonorata rezervarile fara check-in si ofera
// locul primului de pe lista de asteptare. Testele ruleaza job-ul direct, cu
// ceasul controlat, si urmaresc efectele prin API.
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { markNeonorate } from '../src/modules/rezervari/neonorate.service.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const API = '/api/v1';
const ORA_MS = 60 * 60 * 1000;
// Slotul testelor: 11 martie 2099, 10:00 - 11:00, ora Romaniei. Fereastra de
// check-in implicita se inchide la 10:15.
const INCEPUT_SLOT = new Date('2099-03-11T10:00:00+02:00');

beforeEach(() => {
  // Doar Date e fals, timerele raman reale pentru driverul pg. Tokenurile se
  // semneaza in dimineata slotului, deci sunt valabile (24h) toata ziua.
  vi.useFakeTimers({ toFake: ['Date'] });
  setOra('08:00:00');
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Muta ceasul la ora data, in ziua slotului, ora Romaniei.
 * @param {string} ora de exemplu `10:15:01`
 */
function setOra(ora) {
  vi.setSystemTime(new Date(`2099-03-11T${ora}+02:00`));
}

/**
 * Trimite o cerere autentificata catre API.
 * @param {'get' | 'post'} metoda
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
 * Creeaza direct in baza un teren cu capacitatea data si slotul testelor.
 * @param {number} [capacitate]
 * @returns {Promise<Slot>}
 */
async function createSlot(capacitate = 1) {
  const facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: capacitate,
    locatie: 'Baza sportiva USV',
  });
  return Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: INCEPUT_SLOT,
    ora_sfarsit: new Date(INCEPUT_SLOT.getTime() + ORA_MS),
  });
}

/**
 * Un utilizator nou care rezerva slotul prin API.
 * @param {Slot} slot
 * @returns {Promise<{token: string, rezervare: object}>}
 */
async function rezerva(slot) {
  const { token } = await createUtilizatorAutentificat();
  const res = await cerere('post', '/rezervari', token, {
    id_slot: slot.id_slot,
  });
  expect(res.status).toBe(201);
  return { token, rezervare: res.body };
}

/**
 * Starea rezervarii, asa cum o vede proprietarul ei.
 * @param {{token: string, rezervare: {id_rezervare: number}}} titular
 * @returns {Promise<string>}
 */
async function getStare({ token, rezervare }) {
  const res = await cerere(
    'get',
    `/rezervari/${rezervare.id_rezervare}`,
    token,
  );
  return res.body.stare_rezervare;
}

/**
 * Un utilizator nou care se inscrie prin API pe lista slotului ocupat.
 * @param {Slot} slot
 * @returns {Promise<{token: string, inscriere: object}>}
 */
async function inscrie(slot) {
  const { token } = await createUtilizatorAutentificat();
  const res = await cerere('post', '/lista-asteptare', token, {
    id_slot: slot.id_slot,
  });
  expect(res.status).toBe(201);
  return { token, inscriere: res.body };
}

/**
 * Inscrierile utilizatorului pe listele de asteptare.
 * @param {string} token
 * @returns {Promise<object[]>}
 */
async function getInscrieri(token) {
  const res = await cerere('get', '/lista-asteptare', token);
  expect(res.status).toBe(200);
  return res.body;
}

/**
 * Un slot rezervat de titular, cu primul pe lista; titularul nu vine, iar
 * primul accepta oferta la ora data.
 * @param {string} [oraAcceptare]
 * @returns {Promise<{token: string, rezervare: object}>} rezervarea primului
 */
async function createRezervareDinOferta(oraAcceptare = '10:20:00') {
  const slot = await createSlot();
  await rezerva(slot);
  const primul = await inscrie(slot);
  setOra('10:15:01');
  await markNeonorate();
  setOra(oraAcceptare);
  const res = await cerere(
    'post',
    `/lista-asteptare/${primul.inscriere.id_inscriere}/acceptare`,
    primul.token,
  );
  expect(res.status).toBe(201);
  return { token: primul.token, rezervare: res.body };
}

describe('markNeonorate', () => {
  it('trece in Neonorata o rezervare Confirmata dupa inchiderea ferestrei de check-in', async () => {
    const slot = await createSlot();
    const titular = await rezerva(slot);
    setOra('10:15:01');

    await markNeonorate();

    expect(await getStare(titular)).toBe('Neonorata');
  });

  it('nu atinge rezervarea exact la inchiderea ferestrei, cand check-in-ul mai e permis', async () => {
    const slot = await createSlot();
    const titular = await rezerva(slot);
    setOra('10:15:00');

    await markNeonorate();

    expect(await getStare(titular)).toBe('Confirmata');
  });

  it('nu trece niciodata in Neonorata o rezervare cu check-in', async () => {
    const slot = await createSlot();
    const titular = await rezerva(slot);
    setOra('10:05:00');
    const checkIn = await cerere(
      'post',
      `/rezervari/${titular.rezervare.id_rezervare}/check-in`,
      titular.token,
      { cod_qr: titular.rezervare.cod_qr },
    );
    expect(checkIn.status).toBe(200);
    setOra('10:59:00');

    await markNeonorate();

    expect(await getStare(titular)).toBe('PrezentaConfirmata');
  });

  it('ofera locul eliberat primului de pe lista, cu termenul cel mult sfarsitul slotului', async () => {
    const slot = await createSlot();
    await rezerva(slot);
    const primul = await inscrie(slot);
    const alDoilea = await inscrie(slot);
    setOra('10:15:01');

    await markNeonorate();

    const [inscrierePrimul] = await getInscrieri(primul.token);
    expect(inscrierePrimul.expirare_oferta).toBe('2099-03-11T11:00:00+02:00');
    const [inscriereAlDoilea] = await getInscrieri(alDoilea.token);
    expect(inscriereAlDoilea.expirare_oferta).toBeNull();
  });

  it('primul de pe lista poate accepta oferta in timpul slotului', async () => {
    const slot = await createSlot();
    await rezerva(slot);
    const primul = await inscrie(slot);
    setOra('10:15:01');
    await markNeonorate();
    setOra('10:20:00');

    const res = await cerere(
      'post',
      `/lista-asteptare/${primul.inscriere.id_inscriere}/acceptare`,
      primul.token,
    );

    expect(res.status).toBe(201);
    expect(res.body.stare_rezervare).toBe('Confirmata');
    expect(await getInscrieri(primul.token)).toEqual([]);
  });

  it('rezervarea facuta din oferta in timpul slotului are 15 minute pentru check-in', async () => {
    const primul = await createRezervareDinOferta();
    setOra('10:35:00');

    await markNeonorate();
    const res = await cerere(
      'post',
      `/rezervari/${primul.rezervare.id_rezervare}/check-in`,
      primul.token,
      { cod_qr: primul.rezervare.cod_qr },
    );

    expect(res.status).toBe(200);
    expect(res.body.stare_rezervare).toBe('PrezentaConfirmata');
  });

  it('rezervarea facuta din oferta trece in Neonorata la 15 minute dupa ce a fost facuta', async () => {
    const primul = await createRezervareDinOferta();
    setOra('10:35:01');

    await markNeonorate();

    expect(await getStare(primul)).toBe('Neonorata');
  });

  it('dupa sfarsitul slotului marcheaza rezervarea, dar nu mai ofera locul', async () => {
    const slot = await createSlot();
    const titular = await rezerva(slot);
    const primul = await inscrie(slot);
    setOra('11:00:00');

    await markNeonorate();

    expect(await getStare(titular)).toBe('Neonorata');
    const [inscriere] = await getInscrieri(primul.token);
    expect(inscriere.expirare_oferta).toBeNull();
  });

  it('locul eliberat nu se poate rezerva direct in timpul slotului', async () => {
    const slot = await createSlot();
    await rezerva(slot);
    setOra('10:15:01');
    await markNeonorate();
    const { token } = await createUtilizatorAutentificat();

    const res = await cerere('post', '/rezervari', token, {
      id_slot: slot.id_slot,
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      cod: 'SLOT_OCUPAT',
      mesaj: 'Slotul a inceput deja.',
    });
  });

  it('fereastra de check-in a rezervarii facute la sfarsitul slotului se inchide odata cu slotul', async () => {
    const primul = await createRezervareDinOferta('10:55:00');
    setOra('11:00:01');

    const res = await cerere(
      'post',
      `/rezervari/${primul.rezervare.id_rezervare}/check-in`,
      primul.token,
      { cod_qr: primul.rezervare.cod_qr },
    );
    await markNeonorate();

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      cod: 'CHECK_IN_TARZIU',
      mesaj: 'Check-in-ul s-a putut face pana la 11 martie 11:00.',
    });
    expect(await getStare(primul)).toBe('Neonorata');
  });

  it('o oferta facuta inainte de slot, expirata in timpul lui, trece la urmatorul de pe lista', async () => {
    const slot = await createSlot();
    const titular = await rezerva(slot);
    await inscrie(slot);
    const alDoilea = await inscrie(slot);
    setOra('09:30:00');
    const anulare = await cerere(
      'post',
      `/rezervari/${titular.rezervare.id_rezervare}/anulare`,
      titular.token,
    );
    expect(anulare.status).toBe(200);
    setOra('10:16:00');

    // Listarea trece intai ofertele expirate la urmatorii de pe liste.
    const [inscriere] = await getInscrieri(alDoilea.token);

    expect(inscriere.pozitie).toBe(1);
    expect(inscriere.expirare_oferta).toBe('2099-03-11T11:00:00+02:00');
  });
});
