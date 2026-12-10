import { Router } from 'express';

import { autentificare } from '../../middleware/autentificare.js';
import { doarAdministrator } from '../../middleware/doar-administrator.js';
import { validate } from '../../middleware/validate.js';

import * as controller from './setare-penalizare.controller.js';
import { setariBodyRules } from './setare-penalizare.validators.js';

// Montat sub /setari/penalizari. Orice utilizator autentificat vede setarile:
// frontend-ul avertizeaza dupa ele anularea tardiva (YT-96). Doar
// administratorul le schimba.
export const setariPenalizariRouter = Router();

setariPenalizariRouter.get('/', autentificare, controller.get);
setariPenalizariRouter.put(
  '/',
  autentificare,
  doarAdministrator,
  setariBodyRules,
  validate,
  controller.replace,
);
