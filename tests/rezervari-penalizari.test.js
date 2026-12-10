// Politica de anulare si penalizari (YT-95): anularile tardive si rezervarile
// neonorate se numara, iar la prag utilizatorul primeste o restrictie
// temporara de rezervare. Ceasul e controlat, ca termenul de anulare si
// expirarea restrictiei sa se poata verifica la minut.
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { createToken } from '../src/modules/auth/token.service.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { markNeonorate } from '../src/modules/rezervari/neonorate.service.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const API = '/api/v1';
const ORA_MS = 60 * 60 * 1000;

let facilitate;
let utilizator;
let token;

beforeEach(async () => {
  // Doar Date e fals, timerele raman reale pentru driverul pg.
  vi.useFakeTimers({ toFake: ['Date'] });
  setMoment('2099-03-10T08:00:00');
  facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: 1,
    locatie: 'Baza sportiva USV',
  });
  ({ utilizator, token } = await createUtilizatorAutentificat());
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Muta ceasul la momentul dat, ora Romaniei (martie: +02:00).
 * @param {string} moment de exemplu `2099-03-10T08:00:00`
 */
function setMoment(moment) {
  vi.setSystemTime(new Date(`${moment}+02:00`));
}

/**
 * Trimite o cerere autentificata catre API.
 * @param {'get' | 'post' | 'put'} metoda
 * @param {string} cale
 * @param {string} tokenCerere
 * @param {object} [corp]
 * @returns {Promise<import('supertest').Response>}
 */
function cerere(metoda, cale, tokenCerere, corp) {
  const req = request(app)
    [metoda](`${API}${cale}`)
    .set('Authorization', `Bearer ${tokenCerere}`);
  return corp ? req.send(corp) : req;
}

/**
 * Creeaza direct in baza un slot de o ora al facilitatii testelor.
 * @param {string} inceput ora de inceput, ora Romaniei, ca la setMoment
 * @returns {Promise<Slot>}
 */
async function createSlot(inceput) {
  const oraInceput = new Date(`${inceput}+02:00`);
  return Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: oraInceput,
    ora_sfarsit: new Date(oraInceput.getTime() + ORA_MS),
  });
}

/**
 * Rezerva prin API un slot nou care incepe la ora data.
 * @param {string} inceput
 * @param {string} [tokenCerere]
 * @returns {Promise<import('supertest').Response>}
 */
async function rezerva(inceput, tokenCerere = token) {
  const slot = await createSlot(inceput);
  return cerere('post', '/rezervari', tokenCerere, { id_slot: slot.id_slot });
}

/**
 * Rezerva un slot nou care incepe la ora data, apoi anuleaza rezervarea.
 * @param {string} inceput
 * @returns {Promise<void>}
 */
async function rezervaSiAnuleaza(inceput) {
  const rezervare = await rezerva(inceput);
  expect(rezervare.status).toBe(201);
  const anulare = await cerere(
    'post',
    `/rezervari/${rezervare.body.id_rezervare}/anulare`,
    token,
  );
  expect(anulare.status).toBe(200);
}

describe('anularile tardive', () => {
  it('la a treia anulare tardiva, rezervarile sunt refuzate cu data de final a restrictiei', async () => {
    await rezervaSiAnuleaza('2099-03-10T12:00:00');
    await rezervaSiAnuleaza('2099-03-10T13:00:00');
    await rezervaSiAnuleaza('2099-03-10T14:00:00');

    const res = await rezerva('2099-03-12T10:00:00');

    expect(res.status).toBe(403);
    expect(res.body.cod).toBe('RESTRICTIE_REZERVARE');
    // 7 zile de la a treia anulare.
    expect(res.body.mesaj).toContain('17 martie 08:00');
  });

  it('anularile facute exact la termenul de 24h nu se numara', async () => {
    // Fiecare slot incepe la 24h fix dupa anulare.
    for (const ora of ['08', '09', '10']) {
      setMoment(`2099-03-10T${ora}:00:00`);
      await rezervaSiAnuleaza(`2099-03-11T${ora}:00:00`);
    }

    const res = await rezerva('2099-03-12T10:00:00');

    expect(res.status).toBe(201);
  });

  it('un minut dupa termen, anularea se numara', async () => {
    for (const ora of ['08', '09', '10']) {
      setMoment(`2099-03-10T${ora}:01:00`);
      await rezervaSiAnuleaza(`2099-03-11T${ora}:00:00`);
    }

    const res = await rezerva('2099-03-12T10:00:00');

    expect(res.status).toBe(403);
  });

  it('anularile tardive facute de administrator nu se numara la proprietar', async () => {
    const { token: tokenAdmin } = await createUtilizatorAutentificat({
      rol: 'Administrator',
    });
    for (const ora of ['12', '13', '14']) {
      const rezervare = await rezerva(`2099-03-10T${ora}:00:00`);
      const anulare = await cerere(
        'post',
        `/rezervari/${rezervare.body.id_rezervare}/anulare`,
        tokenAdmin,
      );
      expect(anulare.status).toBe(200);
    }

    const res = await rezerva('2099-03-12T10:00:00');

    expect(res.status).toBe(201);
  });

  it('restrictia refuza si acceptarea unei oferte de pe lista de asteptare', async () => {
    // Slotul ocupat de alt utilizator, pe a carui lista e utilizatorul testului.
    const { token: tokenAltul } = await createUtilizatorAutentificat();
    const ocupata = await rezerva('2099-03-12T10:00:00', tokenAltul);
    const inscriere = await cerere('post', '/lista-asteptare', token, {
      id_slot: ocupata.body.slot.id_slot,
    });
    expect(inscriere.status).toBe(201);
    await rezervaSiAnuleaza('2099-03-10T12:00:00');
    await rezervaSiAnuleaza('2099-03-10T13:00:00');
    await rezervaSiAnuleaza('2099-03-10T14:00:00');
    // Anularea din timp a celuilalt ii ofera locul utilizatorului testului.
    await cerere(
      'post',
      `/rezervari/${ocupata.body.id_rezervare}/anulare`,
      tokenAltul,
    );

    const res = await cerere(
      'post',
      `/lista-asteptare/${inscriere.body.id_inscriere}/acceptare`,
      token,
    );

    expect(res.status).toBe(403);
    expect(res.body.cod).toBe('RESTRICTIE_REZERVARE');
  });
});

describe('rezervarile neonorate', () => {
  it('la a treia rezervare neonorata, rezervarile sunt refuzate', async () => {
    for (const ora of ['09', '10', '11']) {
      expect((await rezerva(`2099-03-10T${ora}:00:00`)).status).toBe(201);
    }
    // Fereastra de check-in a ultimei rezervari s-a inchis la 11:15.
    setMoment('2099-03-10T11:16:00');
    await markNeonorate();

    const res = await rezerva('2099-03-12T10:00:00');

    expect(res.status).toBe(403);
    expect(res.body.cod).toBe('RESTRICTIE_REZERVARE');
    expect(res.body.mesaj).toContain('17 martie 11:16');
  });
});

describe('expirarea restrictiei', () => {
  beforeEach(async () => {
    // Restrictie pana pe 17 martie 08:00.
    await rezervaSiAnuleaza('2099-03-10T12:00:00');
    await rezervaSiAnuleaza('2099-03-10T13:00:00');
    await rezervaSiAnuleaza('2099-03-10T14:00:00');
  });

  /**
   * Muta ceasul si ii da utilizatorului un token nou, valabil la acel moment.
   * @param {string} moment
   */
  function setMomentCuToken(moment) {
    setMoment(moment);
    token = createToken(utilizator);
  }

  it('restrictia tine pana la data de final', async () => {
    setMomentCuToken('2099-03-17T07:59:00');

    const res = await rezerva('2099-03-20T10:00:00');

    expect(res.status).toBe(403);
  });

  it('dupa data de final, utilizatorul rezerva din nou', async () => {
    setMomentCuToken('2099-03-17T08:00:00');

    const res = await rezerva('2099-03-20T10:00:00');

    expect(res.status).toBe(201);
  });

  it('dupa expirare, penalizarile de dinaintea restrictiei nu se mai numara', async () => {
    setMomentCuToken('2099-03-17T08:00:00');
    await rezervaSiAnuleaza('2099-03-17T12:00:00');

    const res = await rezerva('2099-03-20T10:00:00');

    expect(res.status).toBe(201);
  });
});
