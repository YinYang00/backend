import request from 'supertest';

import { Utilizator } from '../../src/modules/utilizatori/utilizator.model.js';

/**
 * Creeaza contul prin POST /auth/inregistrare si il marcheaza direct in baza
 * ca avand e-mailul confirmat (YT-117), pentru testele care fac apoi login.
 * Confirmarea prin link are testele ei, in auth-confirmare.test.js.
 * @param {import('express').Express} app
 * @param {{nume: string, email: string, parola: string}} cont
 * @returns {Promise<import('supertest').Response>} raspunsul inregistrarii
 */
export async function registerContConfirmat(app, cont) {
  const res = await request(app).post('/api/v1/auth/inregistrare').send(cont);
  await Utilizator.update(
    { email_confirmat: true },
    { where: { email: cont.email.toLowerCase() } },
  );
  return res;
}
