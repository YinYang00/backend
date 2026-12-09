// Toata configuratia vine din variabile de mediu (vezi .env.example).
import path from 'node:path';

import 'dotenv/config';

const DEFAULT_PORT = 3000;
const DEFAULT_DB_PORT = 5432;
// Portul SMTP al Mailpit din docker-compose.yml.
const DEFAULT_SMTP_PORT = 1025;
// Termenul ofertei pentru un loc eliberat (YT-87): intre 30 si 60 de minute.
const DEFAULT_OFERTA_MINUTE = 45;
const MIN_OFERTA_MINUTE = 30;
const MAX_OFERTA_MINUTE = 60;

/**
 * Citeste OFERTA_MINUTE si opreste pornirea daca valoarea e in afara
 * intervalului permis, ca o greseala in .env sa nu treaca neobservata.
 * @returns {number}
 * @throws {Error} daca valoarea nu e un numar intreg intre 30 si 60.
 */
function readOfertaMinute() {
  const minute = Number(process.env.OFERTA_MINUTE ?? DEFAULT_OFERTA_MINUTE);
  if (
    !Number.isInteger(minute) ||
    minute < MIN_OFERTA_MINUTE ||
    minute > MAX_OFERTA_MINUTE
  ) {
    throw new Error(
      `OFERTA_MINUTE trebuie sa fie intre ${MIN_OFERTA_MINUTE} si ` +
        `${MAX_OFERTA_MINUTE} (acum: ${process.env.OFERTA_MINUTE}).`,
    );
  }
  return minute;
}

export const env = {
  port: Number(process.env.PORT ?? DEFAULT_PORT),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  // Fara valoare implicita: un secret scris in cod ar permite oricui sa
  // semneze tokenuri valide.
  jwtSecret: process.env.JWT_SECRET,
  ofertaMinute: readOfertaMinute(),
  // Directorul in care se salveaza imaginile incarcate (YT-110), servit
  // public la /uploads. Relativ la directorul din care porneste serverul.
  uploadsDir: path.resolve(process.env.UPLOADS_DIR ?? 'uploads'),
  // Serverul SMTP pentru e-mailuri (YT-90). Fara SMTP_HOST, e-mailurile se
  // scriu in consola (src/config/email.js).
  smtp: {
    host: process.env.SMTP_HOST || undefined,
    port: Number(process.env.SMTP_PORT || DEFAULT_SMTP_PORT),
    user: process.env.SMTP_USER || undefined,
    password: process.env.SMTP_PASSWORD ?? '',
    from:
      process.env.SMTP_FROM ||
      'Campus Sports Booking USV <no-reply@campus-sports-booking.local>',
  },
  db: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? DEFAULT_DB_PORT),
    name: process.env.DB_NAME ?? 'campus_sports_booking',
    user: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD ?? '',
  },
};
