// Transportul de e-mail (YT-90), configurat din .env. Cu SMTP_HOST, e-mailurile
// pleaca prin serverul SMTP (in dezvoltare, Mailpit din docker-compose.yml);
// fara el, se scriu in consola serverului, ca aplicatia sa mearga si fara SMTP.
import nodemailer from 'nodemailer';

import { env } from './env.js';

// Portul SMTP cu TLS de la conectare; celelalte porturi trec la TLS cu
// STARTTLS, daca serverul il ofera.
const PORT_SMTPS = 465;

let avertizatFaraSmtp = false;

/**
 * Un transport care scrie e-mailurile in consola in loc sa le trimita.
 * @returns {import('nodemailer').Transport}
 */
function createTransportConsola() {
  return {
    name: 'consola',
    version: '1',
    send(mail, callback) {
      const { to, subject, text } = mail.data;
      console.info(
        `E-mail catre ${to} (fara SMTP_HOST, doar in consola): ` +
          `${subject}\n${text}`,
      );
      callback(null, { messageId: `consola-${Date.now()}` });
    },
  };
}

/**
 * Creeaza transportul de e-mail din configuratia .env.
 * @returns {import('nodemailer').Transporter}
 */
export function createTransportEmail() {
  const { host, port, user, password, from } = env.smtp;
  if (!host) {
    // O singura data: testele creeaza cate o aplicatie pentru fiecare fisier.
    if (!avertizatFaraSmtp) {
      avertizatFaraSmtp = true;
      console.warn(
        'SMTP_HOST lipseste din .env: e-mailurile se scriu in consola, ' +
          'nu se trimit.',
      );
    }
    return nodemailer.createTransport(createTransportConsola(), { from });
  }
  return nodemailer.createTransport(
    {
      host,
      port,
      secure: port === PORT_SMTPS,
      ...(user && { auth: { user, pass: password } }),
    },
    { from },
  );
}
