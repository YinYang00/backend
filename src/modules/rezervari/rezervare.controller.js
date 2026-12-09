// Controller-ul primeste cererea, apeleaza serviciul si raspunde JSON.
// Erorile ajung in error-handler (Express 5 prinde erorile din async).
import { matchedData } from 'express-validator';

import {
  publishOferte,
  publishSlotActualizat,
} from '../evenimente/eveniment.service.js';
import { processOferteExpirate } from '../lista-asteptare/inscriere.service.js';

import { checkInRezervare } from './check-in.service.js';
import {
  cancelRezervare,
  createRezervare,
  findRezervareById,
  findRezervariUtilizator,
} from './rezervare.service.js';

const HTTP_CREATED = 201;

/**
 * GET /rezervari
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function list(req, res) {
  res.json(await findRezervariUtilizator(req.utilizator.id_utilizator));
}

/**
 * GET /rezervari/:id_rezervare
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function getById(req, res) {
  const { id_rezervare: idRezervare } = matchedData(req, {
    locations: ['params'],
  });
  res.json(await findRezervareById(idRezervare, req.utilizator));
}

/**
 * POST /rezervari
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function create(req, res) {
  const { id_slot: idSlot } = matchedData(req, { locations: ['body'] });
  // Un loc cu oferta expirata se da intai urmatorului de pe lista (YT-87).
  await processOferteExpirate();
  const rezervare = await createRezervare(req.utilizator.id_utilizator, idSlot);
  await publishSlotActualizat(idSlot);
  res.status(HTTP_CREATED).json(rezervare);
}

/**
 * POST /rezervari/:id_rezervare/anulare
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function cancel(req, res) {
  const { id_rezervare: idRezervare } = matchedData(req, {
    locations: ['params'],
  });
  const { rezervare, oferte } = await cancelRezervare(
    idRezervare,
    req.utilizator,
  );
  await publishSlotActualizat(rezervare.slot.id_slot);
  publishOferte(oferte);
  res.json(rezervare);
}

/**
 * POST /rezervari/:id_rezervare/check-in
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function checkIn(req, res) {
  const { id_rezervare: idRezervare } = matchedData(req, {
    locations: ['params'],
  });
  const { cod_qr: codQr } = matchedData(req, { locations: ['body'] });
  res.json(await checkInRezervare(idRezervare, codQr, req.utilizator));
}
