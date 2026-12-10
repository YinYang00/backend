// Controller-ul primeste cererea, apeleaza serviciul si raspunde JSON.
// Erorile ajung in error-handler (Express 5 prinde erorile din async).
import { matchedData } from 'express-validator';

import {
  findSetariPenalizare,
  replaceSetariPenalizare,
} from './setare-penalizare.service.js';

/**
 * GET /setari/penalizari
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export async function get(_req, res) {
  res.json(await findSetariPenalizare());
}

/**
 * PUT /setari/penalizari
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function replace(req, res) {
  // Doar campurile validate si convertite; campurile in plus se ignora.
  const setari = matchedData(req, { locations: ['body'] });
  res.json(await replaceSetariPenalizare(setari));
}
