import { Router } from 'express';

import { createLimitareLogin } from '../../middleware/limitare-login.js';
import { validate } from '../../middleware/validate.js';

import * as controller from './auth.controller.js';
import {
  confirmareParamRules,
  inregistrareBodyRules,
  loginBodyRules,
} from './auth.validators.js';

/**
 * Creeaza router-ul de autentificare. Fiecare router are propria numaratoare
 * a incercarilor gresite de login (YT-104), deci si fiecare aplicatie din
 * teste.
 * @param {import('nodemailer').Transporter} transportEmail transportul prin
 *   care pleaca e-mailul de confirmare a contului (YT-117)
 * @returns {import('express').Router}
 */
export function createAuthRouter(transportEmail) {
  const authRouter = Router();

  authRouter.post(
    '/inregistrare',
    inregistrareBodyRules,
    validate,
    controller.createRegister(transportEmail),
  );
  authRouter.post(
    '/login',
    loginBodyRules,
    validate,
    createLimitareLogin(),
    controller.login,
  );
  authRouter.get(
    '/confirmare/:token',
    confirmareParamRules,
    validate,
    controller.confirmEmail,
  );

  return authRouter;
}
