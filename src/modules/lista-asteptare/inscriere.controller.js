// Controller-ul primeste cererea, apeleaza serviciul si raspunde JSON.
// Erorile ajung in error-handler (Express 5 prinde erorile din async).
import { matchedData } from 'express-validator';

import { publishSlotActualizat } from '../evenimente/eveniment.service.js';

import {
  acceptOferta,
  createInscriere,
  findInscrieriUtilizator,
  removeInscriere,
} from './inscriere.service.js';

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;

/**
 * GET /lista-asteptare
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function list(req, res) {
  res.json(await findInscrieriUtilizator(req.utilizator.id_utilizator));
}

/**
 * POST /lista-asteptare
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function create(req, res) {
  const { id_slot: idSlot } = matchedData(req, { locations: ['body'] });
  const inscriere = await createInscriere(req.utilizator.id_utilizator, idSlot);
  res.status(HTTP_CREATED).json(inscriere);
}

/**
 * DELETE /lista-asteptare/:id_inscriere
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function remove(req, res) {
  const { id_inscriere: idInscriere } = matchedData(req, {
    locations: ['params'],
  });
  await removeInscriere(idInscriere, req.utilizator.id_utilizator);
  res.status(HTTP_NO_CONTENT).end();
}

/**
 * POST /lista-asteptare/:id_inscriere/acceptare
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export async function accept(req, res) {
  const { id_inscriere: idInscriere } = matchedData(req, {
    locations: ['params'],
  });
  const rezervare = await acceptOferta(
    idInscriere,
    req.utilizator.id_utilizator,
  );
  await publishSlotActualizat(rezervare.slot.id_slot);
  res.status(HTTP_CREATED).json(rezervare);
}
