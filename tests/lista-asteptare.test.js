import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { Rezervare } from '../src/modules/rezervari/rezervare.model.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const URL = '/api/v1/lista-asteptare';
const ORA_MS = 60 * 60 * 1000;

let student;
let tokenStudent;

beforeEach(async () => {
  ({ utilizator: student, token: tokenStudent } =
    await createUtilizatorAutentificat());
});

let contorFacilitati = 0;

/**
 * Creeaza direct in baza o facilitate si un slot al ei, care incepe peste
 * `oreDeAcum` ore si dureaza o ora.
 * @param {{capacitate?: number, oreDeAcum?: number, stare?: string}}
 *   [optiuni]
 * @returns {Promise<{facilitate: Facilitate, slot: Slot}>}
 */
async function createSlot({ capacitate = 1, oreDeAcum = 24, stare } = {}) {
  contorFacilitati += 1;
  const facilitate = await Facilitate.create({
    denumire: `Teren tenis ${contorFacilitati}`,
    tip: 'Sport cu racheta',
    capacitate_maxima: capacitate,
    locatie: 'Baza sportiva USV',
  });
  const inceput = new Date(
    Math.ceil((Date.now() + oreDeAcum * ORA_MS) / ORA_MS) * ORA_MS,
  );
  const slot = await Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: inceput,
    ora_sfarsit: new Date(inceput.getTime() + ORA_MS),
    ...(stare && { stare }),
  });
  return { facilitate, slot };
}

let contorCodQr = 0;

/**
 * Ocupa toate locurile slotului cu rezervari confirmate ale altor utilizatori.
 * @param {Slot} slot
 * @param {number} [locuri]
 * @returns {Promise<void>}
 */
async function ocupaSlot(slot, locuri = 1) {
  for (let i = 0; i < locuri; i += 1) {
    const { utilizator } = await createUtilizatorAutentificat();
    contorCodQr += 1;
    await Rezervare.create({
      id_utilizator: utilizator.id_utilizator,
      id_slot: slot.id_slot,
      cod_qr: `TEST-${contorCodQr}`,
    });
  }
}

/**
 * Trimite cererea de inscriere pe lista de asteptare.
 * @param {object} corp
 * @param {string | null} [token]
 * @returns {Promise<import('supertest').Response>}
 */
function postInscriere(corp, token = tokenStudent) {
  const cerere = request(app).post(URL);
  if (token) {
    cerere.set('Authorization', `Bearer ${token}`);
  }
  return cerere.send(corp);
}

describe('POST /lista-asteptare', () => {
  it('inscrie utilizatorul pe un slot ocupat si raspunde 201 cu pozitia 1', async () => {
    const { facilitate, slot } = await createSlot();
    await ocupaSlot(slot);

    const res = await postInscriere({ id_slot: slot.id_slot });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id_inscriere: expect.any(Number),
      pozitie: 1,
      expirare_oferta: null,
      slot: {
        id_slot: slot.id_slot,
        id_facilitate: facilitate.id_facilitate,
        ora_inceput: expect.stringMatching(/[+-]\d{2}:\d{2}$/),
        ora_sfarsit: expect.stringMatching(/[+-]\d{2}:\d{2}$/),
        stare: 'Ocupat',
        locuri_libere: 0,
      },
    });
  });

  it('raspunde 409 SLOT_LIBER cand slotul mai are locuri libere', async () => {
    const { slot } = await createSlot({ capacitate: 2 });
    await ocupaSlot(slot, 1);

    const res = await postInscriere({ id_slot: slot.id_slot });

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('SLOT_LIBER');
  });

  it('raspunde 409 INSCRIERE_EXISTENTA la a doua inscriere pe acelasi slot', async () => {
    const { slot } = await createSlot();
    await ocupaSlot(slot);
    await postInscriere({ id_slot: slot.id_slot });

    const res = await postInscriere({ id_slot: slot.id_slot });

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('INSCRIERE_EXISTENTA');
  });

  it('raspunde 409 REZERVARE_SUPRAPUSA cand utilizatorul are deja rezervare pe slot', async () => {
    const { slot } = await createSlot();
    contorCodQr += 1;
    await Rezervare.create({
      id_utilizator: student.id_utilizator,
      id_slot: slot.id_slot,
      cod_qr: `TEST-${contorCodQr}`,
    });

    const res = await postInscriere({ id_slot: slot.id_slot });

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('REZERVARE_SUPRAPUSA');
  });

  it.each([
    ['in mentenanta', { stare: 'Mentenanta' }],
    ['inceput deja', { oreDeAcum: -1 }],
  ])(
    'raspunde 409 SLOT_INDISPONIBIL pentru un slot %s',
    async (_caz, optiuni) => {
      const { slot } = await createSlot(optiuni);
      await ocupaSlot(slot);

      const res = await postInscriere({ id_slot: slot.id_slot });

      expect(res.status).toBe(409);
      expect(res.body.cod).toBe('SLOT_INDISPONIBIL');
    },
  );

  it('raspunde 404 SLOT_NEGASIT pentru un slot care nu exista', async () => {
    const res = await postInscriere({ id_slot: 999 });

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('SLOT_NEGASIT');
  });

  it('raspunde 400 DATE_INVALIDE fara id_slot valid', async () => {
    const res = await postInscriere({ id_slot: 'abc' });

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });

  it('raspunde 401 fara token', async () => {
    const res = await postInscriere({ id_slot: 1 }, null);

    expect(res.status).toBe(401);
    expect(res.body.cod).toBe('NEAUTENTIFICAT');
  });
});

/**
 * Cere inscrierile utilizatorului curent.
 * @param {string} token
 * @returns {Promise<import('supertest').Response>}
 */
function getInscrieri(token) {
  return request(app).get(URL).set('Authorization', `Bearer ${token}`);
}

describe('GET /lista-asteptare', () => {
  it('arata doar inscrierile utilizatorului, cu pozitia in ordinea inscrierii', async () => {
    const { slot } = await createSlot();
    await ocupaSlot(slot);
    const { token: tokenAltul } = await createUtilizatorAutentificat();
    await postInscriere({ id_slot: slot.id_slot }, tokenAltul);
    await postInscriere({ id_slot: slot.id_slot });

    const res = await getInscrieri(tokenStudent);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        pozitie: 2,
        slot: expect.objectContaining({ id_slot: slot.id_slot }),
      }),
    ]);
  });

  it('raspunde 401 fara token', async () => {
    const res = await request(app).get(URL);

    expect(res.status).toBe(401);
    expect(res.body.cod).toBe('NEAUTENTIFICAT');
  });
});

/**
 * Trimite cererea de retragere de pe lista de asteptare.
 * @param {number | string} idInscriere
 * @param {string} [token]
 * @returns {Promise<import('supertest').Response>}
 */
function deleteInscriere(idInscriere, token = tokenStudent) {
  return request(app)
    .delete(`${URL}/${idInscriere}`)
    .set('Authorization', `Bearer ${token}`);
}

describe('DELETE /lista-asteptare/:id_inscriere', () => {
  it('retrage utilizatorul cu 204, iar cei din spatele lui urca un loc', async () => {
    const { slot } = await createSlot();
    await ocupaSlot(slot);
    const { body: inscriere } = await postInscriere({ id_slot: slot.id_slot });
    const { token: tokenAl2lea } = await createUtilizatorAutentificat();
    const { token: tokenAl3lea } = await createUtilizatorAutentificat();
    await postInscriere({ id_slot: slot.id_slot }, tokenAl2lea);
    await postInscriere({ id_slot: slot.id_slot }, tokenAl3lea);

    const res = await deleteInscriere(inscriere.id_inscriere);

    expect(res.status).toBe(204);
    expect((await getInscrieri(tokenStudent)).body).toEqual([]);
    expect((await getInscrieri(tokenAl2lea)).body[0].pozitie).toBe(1);
    expect((await getInscrieri(tokenAl3lea)).body[0].pozitie).toBe(2);
  });

  it('raspunde 404 INSCRIERE_NEGASITA pentru inscrierea altui utilizator', async () => {
    const { slot } = await createSlot();
    await ocupaSlot(slot);
    const { body: inscriere } = await postInscriere({ id_slot: slot.id_slot });
    const { token: tokenAltul } = await createUtilizatorAutentificat();

    const res = await deleteInscriere(inscriere.id_inscriere, tokenAltul);

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('INSCRIERE_NEGASITA');
    expect((await getInscrieri(tokenStudent)).body).toHaveLength(1);
  });

  it('raspunde 404 INSCRIERE_NEGASITA pentru o inscriere care nu exista', async () => {
    const res = await deleteInscriere(999);

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('INSCRIERE_NEGASITA');
  });

  it('raspunde 400 DATE_INVALIDE pentru un id care nu e numar', async () => {
    const res = await deleteInscriere('abc');

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });

  it('raspunde 401 fara token', async () => {
    const res = await request(app).delete(`${URL}/1`);

    expect(res.status).toBe(401);
    expect(res.body.cod).toBe('NEAUTENTIFICAT');
  });
});
