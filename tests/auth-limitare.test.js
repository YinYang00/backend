import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';

const URL_INREGISTRARE = '/api/v1/auth/inregistrare';
const URL_LOGIN = '/api/v1/auth/login';
const STUDENT = {
  nume: 'Andrei Popescu',
  email: 'andrei.popescu@student.usv.ro',
  parola: 'parola-sigura',
};
// Pragul ales pentru YT-104: 5 incercari gresite in 15 minute.
const INCERCARI_PERMISE = 5;

/**
 * Trimite de numar ori o parola gresita pentru STUDENT.
 * @param {import('express').Express} app
 * @param {number} numar
 * @returns {Promise<void>}
 */
async function sendParoleGresite(app, numar) {
  for (let i = 0; i < numar; i += 1) {
    const res = await request(app)
      .post(URL_LOGIN)
      .send({ email: STUDENT.email, parola: 'parola-gresita' });
    expect(res.status).toBe(401);
  }
}

describe('POST /auth/login, limitarea incercarilor', () => {
  // O aplicatie noua in fiecare test, ca numaratoarea sa porneasca de la 0.
  let app;

  beforeEach(async () => {
    app = createApp();
    await request(app).post(URL_INREGISTRARE).send(STUDENT);
  });

  it('raspunde 429 dupa 5 parole gresite, chiar si cu parola corecta', async () => {
    await sendParoleGresite(app, INCERCARI_PERMISE);

    const res = await request(app)
      .post(URL_LOGIN)
      .send({ email: STUDENT.email, parola: STUDENT.parola });

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      cod: 'PREA_MULTE_INCERCARI',
      mesaj: expect.any(String),
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('accepta parola corecta sub prag', async () => {
    await sendParoleGresite(app, INCERCARI_PERMISE - 1);

    const res = await request(app)
      .post(URL_LOGIN)
      .send({ email: STUDENT.email, parola: STUDENT.parola });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('numara e-mailul la fel, indiferent de majuscule', async () => {
    await sendParoleGresite(app, INCERCARI_PERMISE);

    const res = await request(app)
      .post(URL_LOGIN)
      .send({ email: STUDENT.email.toUpperCase(), parola: STUDENT.parola });

    expect(res.status).toBe(429);
  });

  it('nu blocheaza alt cont de pe aceeasi adresa IP', async () => {
    const coleg = { ...STUDENT, email: 'maria.ionescu@student.usv.ro' };
    await request(app).post(URL_INREGISTRARE).send(coleg);
    await sendParoleGresite(app, INCERCARI_PERMISE);

    const res = await request(app)
      .post(URL_LOGIN)
      .send({ email: coleg.email, parola: coleg.parola });

    expect(res.status).toBe(200);
  });
});
