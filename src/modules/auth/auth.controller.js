// Controller-ul primeste cererea, apeleaza serviciul si raspunde JSON.
// Erorile ajung in error-handler (Express 5 prinde erorile din async).
import { matchedData } from 'express-validator';

import { env } from '../../config/env.js';

import { loginUtilizator, registerUtilizator } from './auth.service.js';
import { confirmEmailUtilizator } from './confirmare-email.service.js';

const HTTP_CREATED = 201;
const HTTP_FOUND = 302;

/**
 * POST /auth/inregistrare, cu e-mailul de confirmare trimis prin transportul
 * dat.
 * @param {import('nodemailer').Transporter} transportEmail
 * @returns {import('express').RequestHandler}
 */
export function createRegister(transportEmail) {
  return async (req, res) => {
    const date = matchedData(req, { locations: ['body'] });
    res
      .status(HTTP_CREATED)
      .json(await registerUtilizator(date, transportEmail));
  };
}

/**
 * POST /auth/login
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function login(req, res) {
  const date = matchedData(req, { locations: ['body'] });
  res.json(await loginUtilizator(date));
}

/**
 * GET /auth/confirmare/:token, link-ul din e-mailul de confirmare: confirma
 * contul si trimite browserul la pagina de autentificare a frontend-ului.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function confirmEmail(req, res) {
  await confirmEmailUtilizator(req.params.token);
  res.redirect(HTTP_FOUND, `${env.corsOrigin}/autentificare?confirmat=1`);
}
