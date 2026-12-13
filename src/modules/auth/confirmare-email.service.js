// Confirmarea e-mailului institutional (YT-117): la crearea contului se
// trimite un link cu un token unic; contul se poate folosi doar dupa ce
// titularul adresei il deschide, inainte de expirare.
import { createHash, randomBytes } from 'node:crypto';

import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { Utilizator } from '../utilizatori/utilizator.model.js';

const HTTP_BAD_REQUEST = 400;
const HTTP_SERVICE_UNAVAILABLE = 503;
const TOKEN_OCTETI = 32;
const ORA_MS = 60 * 60 * 1000;
// Cat timp e valabil link-ul de confirmare.
const VALABILITATE_TOKEN_ORE = 24;

/**
 * Hash-ul SHA-256 al tokenului, singurul pastrat in baza.
 * @param {string} token
 * @returns {string} 64 de cifre hexazecimale
 */
function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Un token nou de confirmare: valoarea pentru link si coloanele de salvat in
 * utilizator.
 * @returns {{token: string, coloane: {token_confirmare_hash: string,
 *   token_confirmare_expira: Date}}}
 */
export function createTokenConfirmare() {
  const token = randomBytes(TOKEN_OCTETI).toString('hex');
  return {
    token,
    coloane: {
      token_confirmare_hash: hashToken(token),
      token_confirmare_expira: new Date(
        Date.now() + VALABILITATE_TOKEN_ORE * ORA_MS,
      ),
    },
  };
}

/**
 * Trimite e-mailul cu link-ul de confirmare.
 * @param {import('nodemailer').Transporter} transport
 * @param {{nume: string, email: string}} utilizator
 * @param {string} token
 * @returns {Promise<void>}
 * @throws {AppError} 503 daca e-mailul nu a putut fi trimis.
 */
export async function sendEmailConfirmare(transport, { nume, email }, token) {
  const link = `${env.urlPublic}/api/v1/auth/confirmare/${token}`;
  try {
    await transport.sendMail({
      to: email,
      subject: 'Confirma contul Campus Sports Booking',
      text:
        `Salut, ${nume}!\n\n` +
        'Ca sa poti folosi contul Campus Sports Booking, confirma ca adresa ' +
        `e a ta deschizand link-ul de mai jos in ${VALABILITATE_TOKEN_ORE} ` +
        `de ore:\n\n${link}\n\n` +
        'Daca nu tu ai creat contul, ignora acest mesaj.\n',
    });
  } catch (eroare) {
    console.error('E-mailul de confirmare nu a putut fi trimis:', eroare);
    throw new AppError(
      HTTP_SERVICE_UNAVAILABLE,
      'EMAIL_NETRIMIS',
      'Nu am putut trimite e-mailul de confirmare. Incearca din nou ' +
        'peste cateva minute.',
    );
  }
}

/**
 * Confirma e-mailul contului caruia ii apartine tokenul. Tokenul se poate
 * folosi o singura data.
 * @param {string} token
 * @returns {Promise<void>}
 * @throws {AppError} 400 daca tokenul nu exista, a fost folosit sau a expirat.
 */
export async function confirmEmailUtilizator(token) {
  const utilizator = await Utilizator.findOne({
    where: { token_confirmare_hash: hashToken(token) },
  });
  if (!utilizator || utilizator.token_confirmare_expira <= new Date()) {
    throw new AppError(
      HTTP_BAD_REQUEST,
      'TOKEN_CONFIRMARE_INVALID',
      'Link-ul de confirmare nu este valid sau a expirat. Creeaza contul ' +
        'din nou ca sa primesti alt link.',
    );
  }
  await utilizator.update({
    email_confirmat: true,
    token_confirmare_hash: null,
    token_confirmare_expira: null,
  });
}
