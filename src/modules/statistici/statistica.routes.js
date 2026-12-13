import { Router } from 'express';

import { autentificare } from '../../middleware/autentificare.js';
import { doarAdministrator } from '../../middleware/doar-administrator.js';
import { validate } from '../../middleware/validate.js';

import * as controller from './statistica.controller.js';
import {
  perioadaQueryRules,
  utilizatoriQueryRules,
} from './statistica.validators.js';

// Montat sub /statistici. Toate statisticile sunt doar pentru administrator.
export const statisticiRouter = Router();

statisticiRouter.use(autentificare, doarAdministrator);
statisticiRouter.get(
  '/ocupare',
  perioadaQueryRules,
  validate,
  controller.getOcupare,
);
statisticiRouter.get(
  '/ocupare.csv',
  perioadaQueryRules,
  validate,
  controller.getOcupareCsv,
);
statisticiRouter.get(
  '/utilizatori',
  utilizatoriQueryRules,
  validate,
  controller.getUtilizatori,
);
