import { Router } from 'express';

import { autentificare } from '../../middleware/autentificare.js';
import { validate } from '../../middleware/validate.js';

import * as controller from './notificare.controller.js';
import {
  idNotificareParamRules,
  listaNotificariQueryRules,
} from './notificare.validators.js';

export const notificariRouter = Router();

notificariRouter.get(
  '/',
  autentificare,
  listaNotificariQueryRules,
  validate,
  controller.list,
);

notificariRouter.patch(
  '/:id_notificare/citita',
  autentificare,
  idNotificareParamRules,
  validate,
  controller.markCitita,
);
