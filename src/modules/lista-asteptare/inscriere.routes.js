import { Router } from 'express';

import { autentificare } from '../../middleware/autentificare.js';
import { validate } from '../../middleware/validate.js';

import * as controller from './inscriere.controller.js';
import {
  idInscriereParamRules,
  inscriereBodyRules,
} from './inscriere.validators.js';

export const listaAsteptareRouter = Router();

listaAsteptareRouter.get('/', autentificare, controller.list);

listaAsteptareRouter.post(
  '/',
  autentificare,
  inscriereBodyRules,
  validate,
  controller.create,
);

listaAsteptareRouter.delete(
  '/:id_inscriere',
  autentificare,
  idInscriereParamRules,
  validate,
  controller.remove,
);

listaAsteptareRouter.post(
  '/:id_inscriere/acceptare',
  autentificare,
  idInscriereParamRules,
  validate,
  controller.accept,
);
