// Limitarea incercarilor gresite de autentificare (YT-104), impotriva ghicirii
// parolelor prin forta bruta.
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

import { AppError } from '../utils/app-error.js';

const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const MINUT_MS = 60 * 1000;
// Cel mult INCERCARI_GRESITE parole gresite in FEREASTRA_MINUTE, pentru
// aceeasi adresa IP si acelasi e-mail.
const INCERCARI_GRESITE = 5;
const FEREASTRA_MINUTE = 15;

/**
 * Creeaza middleware-ul care limiteaza incercarile gresite de login. Se
 * numara doar raspunsurile 401 (parola gresita sau e-mail fara cont), dupa
 * adresa IP si e-mail; dupa prag, orice login pentru acel e-mail de pe acea
 * adresa primeste 429 pana la sfarsitul ferestrei, chiar si cu parola corecta.
 * Fiecare apel are propria numaratoare, in memorie.
 *
 * Se pune dupa validare, care aduce e-mailul la litere mici.
 * @returns {import('express').RequestHandler}
 */
export function createLimitareLogin() {
  return rateLimit({
    windowMs: FEREASTRA_MINUTE * MINUT_MS,
    limit: INCERCARI_GRESITE,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${req.body.email}`,
    requestWasSuccessful: (_req, res) => res.statusCode !== HTTP_UNAUTHORIZED,
    skipSuccessfulRequests: true,
    // Prin error-handler, ca orice eroare prevazuta; antetul Retry-After
    // spune exact peste cate secunde se poate incerca din nou.
    handler: (_req, _res, next) => {
      next(
        new AppError(
          HTTP_TOO_MANY_REQUESTS,
          'PREA_MULTE_INCERCARI',
          'Prea multe incercari de autentificare gresite. Incearca din nou ' +
            'mai tarziu.',
        ),
      );
    },
  });
}
