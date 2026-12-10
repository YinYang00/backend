// Setarile politicii de anulare (YT-95): termenul de anulare gratuita, pragul
// de penalizari si durata restrictiei. Le vede orice utilizator autentificat
// (frontend-ul avertizeaza anularea tardiva), le schimba doar administratorul.
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const URL = '/api/v1/setari/penalizari';
const SETARI_IMPLICITE = {
  termen_anulare_ore: 24,
  prag_penalizari: 3,
  durata_restrictie_zile: 7,
};

/**
 * Citeste setarile cu tokenul dat.
 * @param {string} token
 * @returns {Promise<import('supertest').Response>}
 */
function getSetari(token) {
  return request(app).get(URL).set('Authorization', `Bearer ${token}`);
}

/**
 * Inlocuieste setarile cu tokenul dat.
 * @param {string} token
 * @param {unknown} corp
 * @returns {Promise<import('supertest').Response>}
 */
function putSetari(token, corp) {
  return request(app)
    .put(URL)
    .set('Authorization', `Bearer ${token}`)
    .send(corp);
}

describe('GET /setari/penalizari', () => {
  it('da setarile implicite cat timp administratorul nu le-a schimbat', async () => {
    const { token } = await createUtilizatorAutentificat();

    const res = await getSetari(token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(SETARI_IMPLICITE);
  });

  it('refuza cu 401 o cerere fara token', async () => {
    const res = await request(app).get(URL);

    expect(res.status).toBe(401);
  });
});

describe('PUT /setari/penalizari', () => {
  const SETARI_NOI = {
    termen_anulare_ore: 12,
    prag_penalizari: 2,
    durata_restrictie_zile: 14,
  };

  it('administratorul schimba setarile, pe care le vad apoi toti utilizatorii', async () => {
    const { token: tokenAdmin } = await createUtilizatorAutentificat({
      rol: 'Administrator',
    });
    const { token } = await createUtilizatorAutentificat();

    const res = await putSetari(tokenAdmin, SETARI_NOI);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(SETARI_NOI);
    expect((await getSetari(token)).body).toEqual(SETARI_NOI);
  });

  it('refuza cu 403 un utilizator care nu e administrator', async () => {
    const { token } = await createUtilizatorAutentificat();

    const res = await putSetari(token, SETARI_NOI);

    expect(res.status).toBe(403);
    expect(res.body.cod).toBe('ACCES_INTERZIS');
    expect((await getSetari(token)).body).toEqual(SETARI_IMPLICITE);
  });

  it.each([
    ['pragul 0', { ...SETARI_NOI, prag_penalizari: 0 }],
    ['un termen negativ', { ...SETARI_NOI, termen_anulare_ore: -1 }],
    ['o durata de 91 de zile', { ...SETARI_NOI, durata_restrictie_zile: 91 }],
    ['un numar zecimal', { ...SETARI_NOI, termen_anulare_ore: 1.5 }],
    ['un camp lipsa', { termen_anulare_ore: 12, prag_penalizari: 2 }],
  ])('refuza cu 400 %s si pastreaza setarile', async (_caz, corp) => {
    const { token } = await createUtilizatorAutentificat({
      rol: 'Administrator',
    });

    const res = await putSetari(token, corp);

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
    expect((await getSetari(token)).body).toEqual(SETARI_IMPLICITE);
  });
});
