import { Router } from 'express';

import { createLimitareLogin } from '../../middleware/limitare-login.js';
import { validate } from '../../middleware/validate.js';

import * as controller from './auth.controller.js';
import { inregistrareBodyRules, loginBodyRules } from './auth.validators.js';

/**
 * Creeaza router-ul de autentificare. Fiecare router are propria numaratoare
 * a incercarilor gresite de login (YT-104), deci si fiecare aplicatie din
 * teste.
 * @returns {import('express').Router}
 */
export function createAuthRouter() {
  const authRouter = Router();

  authRouter.post(
    '/inregistrare',
    inregistrareBodyRules,
    validate,
    controller.register,
  );
  authRouter.post(
    '/login',
    loginBodyRules,
    validate,
    createLimitareLogin(),
    controller.login,
  );

  return authRouter;
}
