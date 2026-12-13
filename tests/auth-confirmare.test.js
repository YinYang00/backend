// Confirmarea e-mailului institutional (YT-117): un cont nou se poate folosi
// doar dupa ce titularul adresei deschide link-ul primit pe e-mail. Testele
// folosesc un transport de e-mail care pastreaza mesajele in memorie.
import nodemailer from 'nodemailer';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';

const URL_INREGISTRARE = '/api/v1/auth/inregistrare';
const URL_LOGIN = '/api/v1/auth/login';
const CADRU = {
  nume: 'Impostor',
  email: 'rector.test@usv.ro',
  parola: 'Parola123!',
};

/**
 * Un transport care pastreaza e-mailurile in memorie, in ordinea trimiterii.
 * @returns {{transport: import('nodemailer').Transporter, trimise: object[]}}
 */
function createTransportTest() {
  const trimise = [];
  const transport = nodemailer.createTransport({
    name: 'test',
    version: '1',
    send(mail, callback) {
      trimise.push(mail.data);
      callback(null, { messageId: `test-${trimise.length}` });
    },
  });
  return { transport, trimise };
}

let app;
let trimise;

beforeEach(() => {
  const transportTest = createTransportTest();
  trimise = transportTest.trimise;
  app = createApp({ transportEmail: transportTest.transport });
});

/**
 * Login cu datele contului de test.
 * @returns {Promise<import('supertest').Response>}
 */
function login() {
  return request(app)
    .post(URL_LOGIN)
    .send({ email: CADRU.email, parola: CADRU.parola });
}

describe('contul neconfirmat', () => {
  it('nu se poate autentifica: 403 EMAIL_NECONFIRMAT', async () => {
    await request(app).post(URL_INREGISTRARE).send(CADRU);

    const res = await login();

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      cod: 'EMAIL_NECONFIRMAT',
      mesaj: expect.any(String),
    });
    expect(res.body.token).toBeUndefined();
  });
});

/**
 * Calea link-ului de confirmare din ultimul e-mail trimis, fara origine.
 * @returns {string}
 */
function getCaleLinkConfirmare() {
  const [link] = trimise.at(-1).text.match(/https?:\/\/\S+/);
  return new URL(link).pathname;
}

describe('confirmarea prin e-mail', () => {
  it('trimite un link de confirmare la adresa contului', async () => {
    const res = await request(app).post(URL_INREGISTRARE).send(CADRU);

    expect(res.status).toBe(201);
    expect(trimise).toHaveLength(1);
    expect(trimise[0].to).toBe(CADRU.email);
    expect(getCaleLinkConfirmare()).toMatch(
      /^\/api\/v1\/auth\/confirmare\/[0-9a-f]{64}$/,
    );
  });

  it('dupa link, contul se poate autentifica', async () => {
    await request(app).post(URL_INREGISTRARE).send(CADRU);

    const confirmare = await request(app).get(getCaleLinkConfirmare());
    const res = await login();

    expect(confirmare.status).toBe(302);
    expect(confirmare.headers.location).toBe(
      'http://localhost:5173/autentificare?confirmat=1',
    );
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
  });

  it('raspunde 400 pentru un token inexistent', async () => {
    const res = await request(app).get(
      `/api/v1/auth/confirmare/${'0'.repeat(64)}`,
    );

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('TOKEN_CONFIRMARE_INVALID');
  });

  it('raspunde 400 DATE_INVALIDE pentru un token malformat', async () => {
    const res = await request(app).get('/api/v1/auth/confirmare/nu-e-token');

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });

  it('link-ul se poate folosi o singura data', async () => {
    await request(app).post(URL_INREGISTRARE).send(CADRU);
    const cale = getCaleLinkConfirmare();
    await request(app).get(cale);

    const res = await request(app).get(cale);

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('TOKEN_CONFIRMARE_INVALID');
  });

  describe('dupa 24 de ore', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * Muta ceasul aplicatiei cu 24 de ore si un minut in viitor.
     */
    function skipValabilitateLink() {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + (24 * 60 + 1) * 60 * 1000);
    }

    it('link-ul a expirat: 400 si contul ramane neconfirmat', async () => {
      await request(app).post(URL_INREGISTRARE).send(CADRU);
      skipValabilitateLink();

      const res = await request(app).get(getCaleLinkConfirmare());

      expect(res.status).toBe(400);
      expect(res.body.cod).toBe('TOKEN_CONFIRMARE_INVALID');
      expect((await login()).status).toBe(403);
    });

    it('contul neconfirmat se poate crea din nou, cu un link nou', async () => {
      await request(app).post(URL_INREGISTRARE).send(CADRU);
      skipValabilitateLink();
      const parolaNoua = 'Alta-parola-9';

      const res = await request(app)
        .post(URL_INREGISTRARE)
        .send({ ...CADRU, nume: 'Titularul adresei', parola: parolaNoua });
      await request(app).get(getCaleLinkConfirmare());
      const autentificare = await request(app)
        .post(URL_LOGIN)
        .send({ email: CADRU.email, parola: parolaNoua });

      expect(res.status).toBe(201);
      expect(res.body.nume).toBe('Titularul adresei');
      expect(trimise).toHaveLength(2);
      expect(autentificare.status).toBe(200);
    });
  });

  it('raspunde 409 cat timp link-ul contului neconfirmat e valabil', async () => {
    await request(app).post(URL_INREGISTRARE).send(CADRU);

    const res = await request(app).post(URL_INREGISTRARE).send(CADRU);

    expect(res.status).toBe(409);
    expect(res.body.cod).toBe('EMAIL_EXISTENT');
    expect(trimise).toHaveLength(1);
  });
});

describe('e-mailul de confirmare nu poate fi trimis', () => {
  it('raspunde 503 si nu creeaza contul', async () => {
    const transport = nodemailer.createTransport({
      name: 'test',
      version: '1',
      send(_mail, callback) {
        callback(new Error('SMTP indisponibil'));
      },
    });
    const appFaraEmail = createApp({ transportEmail: transport });

    const res = await request(appFaraEmail).post(URL_INREGISTRARE).send(CADRU);
    // Acelasi e-mail se poate inregistra cand trimiterea merge din nou.
    const reincercare = await request(app).post(URL_INREGISTRARE).send(CADRU);

    expect(res.status).toBe(503);
    expect(res.body.cod).toBe('EMAIL_NETRIMIS');
    expect(reincercare.status).toBe(201);
  });
});
