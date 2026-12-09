// Controller-ul primeste cererea, apeleaza serviciul si raspunde JSON.
// Erorile ajung in error-handler (Express 5 prinde erorile din async).
import { matchedData } from 'express-validator';

import {
  findNotificariUtilizator,
  updateCitita,
} from './notificare.service.js';

const HTTP_NO_CONTENT = 204;

/**
 * GET /notificari
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function list(req, res) {
  const { citita } = matchedData(req, { locations: ['query'] });
  res.json(
    await findNotificariUtilizator(req.utilizator.id_utilizator, citita),
  );
}

/**
 * PATCH /notificari/:id_notificare/citita
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function markCitita(req, res) {
  const { id_notificare: idNotificare } = matchedData(req, {
    locations: ['params'],
  });
  await updateCitita(idNotificare, req.utilizator.id_utilizator);
  res.status(HTTP_NO_CONTENT).end();
}
