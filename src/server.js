// Punctul de pornire: verifica conexiunea la PostgreSQL si porneste serverul.
import { createApp } from './app.js';
import { sequelize } from './config/database.js';
import { createTransportEmail } from './config/email.js';
import { env } from './config/env.js';
import { processOferteExpirate } from './modules/lista-asteptare/inscriere.service.js';
import { sendRemindere } from './modules/remindere/reminder.service.js';
import { markNeonorate } from './modules/rezervari/neonorate.service.js';

// Cat de des trec ofertele expirate la urmatorii de pe liste (YT-87). Cererile
// care depind de oferte le verifica oricum inainte, deci un minut ajunge.
const INTERVAL_OFERTE_MS = 60_000;
// Cat de des se trimit reminderele cuvenite (YT-90). Fiecare pleaca o singura
// data, deci rulari dese nu trimit duplicate.
const INTERVAL_REMINDERE_MS = 60_000;
// Cat de des trec rezervarile fara check-in in Neonorata (YT-93). Locul se
// ofera listei de asteptare cel mult un minut dupa inchiderea ferestrei.
const INTERVAL_NEONORATE_MS = 60_000;

try {
  await sequelize.authenticate();
} catch (err) {
  console.error(
    `Nu ma pot conecta la PostgreSQL (${env.db.host}:${env.db.port}/` +
      `${env.db.name}). Verifica fisierul .env.`,
  );
  console.error(err.message);
  process.exit(1);
}

// In Express 5 eroarea de pornire (de exemplu portul ocupat) ajunge in
// callback, nu ca exceptie, deci trebuie verificata explicit.
const transportEmail = createTransportEmail();

createApp({ transportEmail }).listen(env.port, (err) => {
  if (err) {
    console.error(
      `Serverul nu a putut porni pe portul ${env.port}: ${err.message}. ` +
        'Opreste aplicatia care foloseste portul sau schimba PORT in .env.',
    );
    process.exit(1);
  }
  console.info(`Server pornit pe http://localhost:${env.port}/api/v1`);
  setInterval(() => {
    processOferteExpirate().catch((eroare) => {
      console.error('Ofertele expirate nu au putut fi procesate:', eroare);
    });
  }, INTERVAL_OFERTE_MS);
  setInterval(() => {
    sendRemindere(transportEmail).catch((eroare) => {
      console.error('Reminderele nu au putut fi trimise:', eroare);
    });
  }, INTERVAL_REMINDERE_MS);
  setInterval(() => {
    markNeonorate().catch((eroare) => {
      console.error('Neprezentarile nu au putut fi procesate:', eroare);
    });
  }, INTERVAL_NEONORATE_MS);
});
