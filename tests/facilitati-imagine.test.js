import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const URL = '/api/v1/facilitati';
const TENIS = {
  denumire: 'Teren tenis',
  tip: 'Tenis',
  capacitate_maxima: 2,
  locatie: 'Complex sportiv',
};
const MAX_IMAGINE = 5 * 1024 * 1024;
const CONTINUT = Buffer.alloc(64, 1);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  CONTINUT,
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), CONTINUT]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBP'),
  CONTINUT,
]);

/**
 * Antetul Authorization al unui utilizator nou, cu rolul cerut.
 * @param {boolean} [administrator]
 * @returns {Promise<string>}
 */
async function createAntetAutorizare(administrator = true) {
  const { token } = await createUtilizatorAutentificat(
    administrator
      ? { categorie: 'PersonalAdministrativ', rol: 'Administrator' }
      : {},
  );
  return `Bearer ${token}`;
}

/**
 * Trimite o imagine la PUT /facilitati/:id/imagine, ca administrator.
 * @param {number} id
 * @param {Buffer} continut
 * @param {{filename?: string, contentType?: string}} [fisier]
 * @returns {Promise<import('supertest').Response>}
 */
async function uploadImagine(id, continut, fisier = {}) {
  return request(app)
    .put(`${URL}/${id}/imagine`)
    .set('Authorization', await createAntetAutorizare())
    .attach('imagine', continut, {
      filename: fisier.filename ?? 'teren.png',
      contentType: fisier.contentType ?? 'image/png',
    });
}

describe('PUT /facilitati/:id_facilitate/imagine', () => {
  it('raspunde 401 fara token', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);

    const res = await request(app)
      .put(`${URL}/${id}/imagine`)
      .attach('imagine', PNG, 'teren.png');

    expect(res.status).toBe(401);
  });

  it('raspunde 403 pentru un utilizator care nu e administrator', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);

    const res = await request(app)
      .put(`${URL}/${id}/imagine`)
      .set('Authorization', await createAntetAutorizare(false))
      .attach('imagine', PNG, 'teren.png');

    expect(res.status).toBe(403);
    expect((await Facilitate.findByPk(id)).imagine).toBeNull();
  });

  it('raspunde 404 pentru o facilitate inexistenta', async () => {
    const res = await uploadImagine(999, PNG);

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('FACILITATE_NEGASITA');
  });

  it('raspunde 400 cand lipseste fisierul', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);

    const res = await request(app)
      .put(`${URL}/${id}/imagine`)
      .set('Authorization', await createAntetAutorizare());

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('IMAGINE_LIPSA');
  });

  it('raspunde 400 pentru un fisier care nu e JPG, PNG sau WebP', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);

    // Tipul declarat de client nu conteaza: se verifica continutul.
    const res = await uploadImagine(id, Buffer.from('nu sunt o imagine'));

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('IMAGINE_INVALIDA');
    expect((await Facilitate.findByPk(id)).imagine).toBeNull();
  });

  it('raspunde 400 cand fisierul vine in alt camp decat imagine', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);

    const res = await request(app)
      .put(`${URL}/${id}/imagine`)
      .set('Authorization', await createAntetAutorizare())
      .attach('fisier', PNG, 'teren.png');

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('IMAGINE_INVALIDA');
  });

  it('raspunde 400 pentru o imagine mai mare de 5 MB', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);
    const mare = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGINE)]);

    const res = await uploadImagine(id, mare);

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('IMAGINE_PREA_MARE');
  });

  it.each([
    ['PNG', PNG, 'png'],
    ['JPG', JPEG, 'jpg'],
    ['WebP', WEBP, 'webp'],
  ])('salveaza o imagine %s si o serveste public', async (_, continut, ext) => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);

    const res = await uploadImagine(id, continut);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ...TENIS, id_facilitate: id });
    expect(res.body.imagine).toMatch(
      new RegExp(`^/api/v1/uploads/facilitati/[\\w-]+\\.${ext}$`),
    );
    const fisier = await request(app).get(res.body.imagine);
    expect(fisier.status).toBe(200);
    expect(Buffer.compare(fisier.body, continut)).toBe(0);
    const facilitate = await request(app).get(`${URL}/${id}`);
    expect(facilitate.body.imagine).toBe(res.body.imagine);
  });

  it('inlocuieste imaginea existenta si sterge fisierul vechi', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);
    const prima = await uploadImagine(id, PNG);

    const aDoua = await uploadImagine(id, JPEG, {
      filename: 'nou.jpg',
      contentType: 'image/jpeg',
    });

    expect(aDoua.status).toBe(200);
    expect(aDoua.body.imagine).not.toBe(prima.body.imagine);
    expect((await request(app).get(aDoua.body.imagine)).status).toBe(200);
    expect((await request(app).get(prima.body.imagine)).status).toBe(404);
  });
});

describe('imaginea in restul rutelor pentru facilitati', () => {
  it('POST /facilitati creeaza facilitatea fara imagine', async () => {
    const res = await request(app)
      .post(URL)
      .set('Authorization', await createAntetAutorizare())
      .send({ ...TENIS, imagine: '/api/v1/uploads/facilitati/x.png' });

    expect(res.status).toBe(201);
    expect(res.body.imagine).toBeNull();
  });

  it('o facilitate fara imagine are imagine null', async () => {
    await Facilitate.create(TENIS);

    const res = await request(app).get(URL);

    expect(res.body[0].imagine).toBeNull();
  });

  it('PUT /facilitati/:id_facilitate pastreaza imaginea', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);
    const { body } = await uploadImagine(id, PNG);

    const res = await request(app)
      .put(`${URL}/${id}`)
      .set('Authorization', await createAntetAutorizare())
      .send({ ...TENIS, locatie: 'Sala noua', imagine: null });

    expect(res.status).toBe(200);
    expect(res.body.imagine).toBe(body.imagine);
  });

  it('DELETE /facilitati/:id_facilitate sterge si fisierul imaginii', async () => {
    const { id_facilitate: id } = await Facilitate.create(TENIS);
    const { body } = await uploadImagine(id, PNG);

    const res = await request(app)
      .delete(`${URL}/${id}`)
      .set('Authorization', await createAntetAutorizare());

    expect(res.status).toBe(204);
    expect((await request(app).get(body.imagine)).status).toBe(404);
  });
});
