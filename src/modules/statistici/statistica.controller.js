// Controller-ul primeste cererea, apeleaza serviciul si raspunde JSON sau CSV.
// Erorile ajung in error-handler (Express 5 prinde erorile din async).
import { matchedData } from 'express-validator';

import { toCsvOcupare } from './statistica.csv.js';
import { findOcupare, findTopUtilizatori } from './statistica.service.js';

/**
 * GET /statistici/ocupare
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function getOcupare(req, res) {
  res.json(await findOcupare(matchedData(req, { locations: ['query'] })));
}

/**
 * GET /statistici/ocupare.csv
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function getOcupareCsv(req, res) {
  const perioada = matchedData(req, { locations: ['query'] });
  const ocupare = await findOcupare(perioada);
  res
    .type('text/csv; charset=utf-8')
    .attachment(`ocupare-${perioada.de_la}-${perioada.pana_la}.csv`)
    .send(toCsvOcupare(ocupare));
}

/**
 * GET /statistici/utilizatori
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function getUtilizatori(req, res) {
  res.json(
    await findTopUtilizatori(matchedData(req, { locations: ['query'] })),
  );
}
