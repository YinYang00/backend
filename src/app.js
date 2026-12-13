import cors from 'cors';
import express from 'express';
import helmet from 'helmet';

import { createTransportEmail } from './config/email.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { evenimenteRouter } from './modules/evenimente/eveniment.routes.js';
import { UPLOADS_URL } from './modules/facilitati/facilitate.imagine.js';
import { facilitatiRouter } from './modules/facilitati/facilitate.routes.js';
import { listaAsteptareRouter } from './modules/lista-asteptare/inscriere.routes.js';
import { notificariRouter } from './modules/notificari/notificare.routes.js';
import { reguliAccesRouter } from './modules/reguli-acces/regula-acces.routes.js';
import { rezervariRouter } from './modules/rezervari/rezervare.routes.js';
import { setariPenalizariRouter } from './modules/setari/setare-penalizare.routes.js';
import { slotRouter, sloturiRouter } from './modules/sloturi/slot.routes.js';
import { statisticiRouter } from './modules/statistici/statistica.routes.js';
import { utilizatoriRouter } from './modules/utilizatori/utilizator.routes.js';

const API_PREFIX = '/api/v1';

/**
 * Construieste aplicatia Express, fara sa porneasca serverul (folosita si in
 * teste).
 * @param {object} [optiuni]
 * @param {import('nodemailer').Transporter} [optiuni.transportEmail]
 *   transportul pentru e-mailurile trimise din cereri (confirmarea contului,
 *   YT-117); implicit cel din .env
 * @returns {import('express').Express}
 */
export function createApp({ transportEmail = createTransportEmail() } = {}) {
  const app = express();

  // Antetele de securitate HTTP (YT-73); helmet scoate si X-Powered-By.
  // Frontend-ul ruleaza pe alta origine si afiseaza imaginile din /uploads,
  // deci resursele se pot incarca si de pe alte origini (implicit ar fi
  // same-origin). Raspunsurile JSON raman protejate de CORS.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.corsOrigin }));
  app.use(express.json());
  // Imaginile incarcate (YT-110), ca fisiere statice.
  app.use(UPLOADS_URL, express.static(env.uploadsDir));

  app.get(`${API_PREFIX}/health`, (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use(`${API_PREFIX}/auth`, createAuthRouter(transportEmail));
  app.use(`${API_PREFIX}/evenimente`, evenimenteRouter);
  app.use(`${API_PREFIX}/facilitati`, facilitatiRouter);
  app.use(`${API_PREFIX}/facilitati/:id_facilitate/sloturi`, sloturiRouter);
  app.use(`${API_PREFIX}/lista-asteptare`, listaAsteptareRouter);
  app.use(`${API_PREFIX}/notificari`, notificariRouter);
  app.use(
    `${API_PREFIX}/facilitati/:id_facilitate/reguli-acces`,
    reguliAccesRouter,
  );
  app.use(`${API_PREFIX}/rezervari`, rezervariRouter);
  app.use(`${API_PREFIX}/setari/penalizari`, setariPenalizariRouter);
  app.use(`${API_PREFIX}/sloturi`, slotRouter);
  app.use(`${API_PREFIX}/statistici`, statisticiRouter);
  app.use(`${API_PREFIX}/utilizatori`, utilizatoriRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
