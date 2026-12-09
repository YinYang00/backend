import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { Rezervare } from '../src/modules/rezervari/rezervare.model.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const URL = '/api/v1/rezervari';
const ORA_MS = 60 * 60 * 1000;
const INCEPUT_SLOT = new Date('2099-01-15T09:00:00+02:00');

let student;
let tokenStudent;

beforeEach(async () => {
  // Ceasul controlat: doar Date e fals, timerele raman reale pentru driverul
  // pg. Tokenul se semneaza in dimineata slotului, ca sa fie inca valabil
  // (24h) la orele la care se muta ceasul in teste.
  vi.useFakeTimers({ toFake: ['Date'] });
  setOra('07:00:00');
  ({ utilizator: student, token: tokenStudent } =
    await createUtilizatorAutentificat());
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Muta ceasul la ora data, in ora Romaniei, in ziua slotului.
 * @param {string} ora de exemplu `08:55:00`
 */
function setOra(ora) {
  vi.setSystemTime(new Date(`2099-01-15T${ora}+02:00`));
}

/**
 * Creeaza direct in baza un slot de o ora, 2099-01-15 09:00 - 10:00.
 * @returns {Promise<Slot>}
 */
async function createSlot() {
  const facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: 2,
    locatie: 'Baza sportiva USV',
  });
  return Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: INCEPUT_SLOT,
    ora_sfarsit: new Date(INCEPUT_SLOT.getTime() + ORA_MS),
  });
}

let contorCodQr = 0;

/**
 * Creeaza direct in baza o rezervare in starea ceruta, pe slotul de test.
 * @param {{id_utilizator: number}} utilizator
 * @param {string} [stare]
 * @returns {Promise<Rezervare>}
 */
async function createRezervareDirect(utilizator, stare = 'Confirmata') {
  const slot = await createSlot();
  contorCodQr += 1;
  return Rezervare.create({
    id_utilizator: utilizator.id_utilizator,
    id_slot: slot.id_slot,
    stare_rezervare: stare,
    cod_qr: `TEST-QR-${contorCodQr}`,
  });
}

/**
 * Trimite cererea de check-in a unei rezervari.
 * @param {number | string} idRezervare
 * @param {object} corp
 * @param {string | null} [token]
 * @returns {Promise<import('supertest').Response>}
 */
function postCheckIn(idRezervare, corp, token = tokenStudent) {
  const cerere = request(app).post(`${URL}/${idRezervare}/check-in`);
  if (token) {
    cerere.set('Authorization', `Bearer ${token}`);
  }
  return cerere.send(corp);
}

/**
 * Starea rezervarii, asa cum o vede proprietarul ei.
 * @param {Rezervare} rezervare
 * @param {string} [token]
 * @returns {Promise<string>}
 */
async function getStare(rezervare, token = tokenStudent) {
  const res = await request(app)
    .get(`${URL}/${rezervare.id_rezervare}`)
    .set('Authorization', `Bearer ${token}`);
  return res.body.stare_rezervare;
}

describe('POST /rezervari/:id_rezervare/check-in', () => {
  it('raspunde 200 cu rezervarea in starea PrezentaConfirmata, cu 5 minute inainte de slot', async () => {
    const rezervare = await createRezervareDirect(student);
    setOra('08:55:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id_rezervare: rezervare.id_rezervare,
      stare_rezervare: 'PrezentaConfirmata',
      cod_qr: rezervare.cod_qr,
      slot: {
        ora_inceput: '2099-01-15T09:00:00+02:00',
        ora_sfarsit: '2099-01-15T10:00:00+02:00',
      },
      facilitate: { denumire: 'Teren tenis' },
    });
    expect(await getStare(rezervare)).toBe('PrezentaConfirmata');
  });

  it('raspunde 400 COD_QR_GRESIT pentru alt cod, iar rezervarea ramane Confirmata', async () => {
    const rezervare = await createRezervareDirect(student);
    setOra('08:55:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: 'COD-GRESIT',
    });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      cod: 'COD_QR_GRESIT',
      mesaj: 'Codul QR nu corespunde acestei rezervari.',
    });
    expect(await getStare(rezervare)).toBe('Confirmata');
  });

  it('raspunde 404 pentru rezervarea altui utilizator, chiar cu codul ei, care ramane Confirmata', async () => {
    const { utilizator: altStudent, token: tokenAltStudent } =
      await createUtilizatorAutentificat();
    const rezervare = await createRezervareDirect(altStudent);
    setOra('08:55:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('REZERVARE_NEGASITA');
    expect(await getStare(rezervare, tokenAltStudent)).toBe('Confirmata');
  });

  it('raspunde 404 pentru o rezervare care nu exista', async () => {
    const res = await postCheckIn(999999, { cod_qr: 'ORICE' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      cod: 'REZERVARE_NEGASITA',
      mesaj: 'Rezervarea cu id 999999 nu exista.',
    });
  });

  it('raspunde 409 CHECK_IN_PREA_DEVREME cu mai mult de 10 minute inainte de slot', async () => {
    const rezervare = await createRezervareDirect(student);
    setOra('08:49:59');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      cod: 'CHECK_IN_PREA_DEVREME',
      mesaj: 'Check-in-ul se poate face de la 15 ianuarie 08:50.',
    });
    expect(await getStare(rezervare)).toBe('Confirmata');
  });

  it('accepta check-in-ul exact cu 10 minute inainte de slot', async () => {
    const rezervare = await createRezervareDirect(student);
    setOra('08:50:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(200);
    expect(res.body.stare_rezervare).toBe('PrezentaConfirmata');
  });

  it('accepta check-in-ul exact la 15 minute dupa inceputul slotului', async () => {
    const rezervare = await createRezervareDirect(student);
    setOra('09:15:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(200);
    expect(res.body.stare_rezervare).toBe('PrezentaConfirmata');
  });

  it('raspunde 409 CHECK_IN_TARZIU la mai mult de 15 minute dupa inceputul slotului', async () => {
    const rezervare = await createRezervareDirect(student);
    setOra('09:15:01');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      cod: 'CHECK_IN_TARZIU',
      mesaj: 'Check-in-ul s-a putut face pana la 15 ianuarie 09:15.',
    });
    expect(await getStare(rezervare)).toBe('Confirmata');
  });

  it.each(['Anulata', 'Neonorata'])(
    'raspunde 409 REZERVARE_INACTIVA pentru o rezervare %s, care isi pastreaza starea',
    async (stare) => {
      const rezervare = await createRezervareDirect(student, stare);
      setOra('08:55:00');

      const res = await postCheckIn(rezervare.id_rezervare, {
        cod_qr: rezervare.cod_qr,
      });

      expect(res.status).toBe(409);
      expect(res.body.cod).toBe('REZERVARE_INACTIVA');
      expect(await getStare(rezervare)).toBe(stare);
    },
  );

  it('raspunde 200 si la al doilea check-in, cu prezenta deja confirmata', async () => {
    const rezervare = await createRezervareDirect(
      student,
      'PrezentaConfirmata',
    );
    setOra('09:05:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(200);
    expect(res.body.stare_rezervare).toBe('PrezentaConfirmata');
  });

  it('raspunde 200 la check-in repetat dupa inchiderea ferestrei, cu prezenta deja confirmata', async () => {
    const rezervare = await createRezervareDirect(
      student,
      'PrezentaConfirmata',
    );
    setOra('09:20:00');

    const res = await postCheckIn(rezervare.id_rezervare, {
      cod_qr: rezervare.cod_qr,
    });

    expect(res.status).toBe(200);
    expect(res.body.stare_rezervare).toBe('PrezentaConfirmata');
  });

  it('raspunde 400 DATE_INVALIDE fara cod_qr', async () => {
    const rezervare = await createRezervareDirect(student);

    const res = await postCheckIn(rezervare.id_rezervare, {});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      cod: 'DATE_INVALIDE',
      mesaj: 'Codul QR este obligatoriu.',
    });
  });

  it('raspunde 401 fara token', async () => {
    const rezervare = await createRezervareDirect(student);

    const res = await postCheckIn(
      rezervare.id_rezervare,
      { cod_qr: rezervare.cod_qr },
      null,
    );

    expect(res.status).toBe(401);
    expect(res.body.cod).toBe('NEAUTENTIFICAT');
  });
});
