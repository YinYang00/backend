// Reminderele pe e-mail (YT-90): job-ul trimite fiecarei rezervari confirmate
// un e-mail cu 24h si unul cu 2h inainte de slot. Ruleaza periodic din
// server.js.
import { QueryTypes } from 'sequelize';

import { sequelize } from '../../config/database.js';
import { formatIntervalRomania } from '../../utils/ora-romania.js';

/**
 * O rezervare care trebuie anuntata, cu datele pentru e-mail.
 * @typedef {{id_rezervare: number, email: string, nume: string,
 *   denumire: string, locatie: string, ora_inceput: Date,
 *   ora_sfarsit: Date}} RezervareReminder
 */

// Reminderele, cu coloana care tine minte trimiterea, cate ore inainte de slot
// pleaca fiecare si pana cand mai e cuvenit: reminderul de 24h nu mai pleaca
// in ultimele 2 ore, cand pleaca deja cel de 2h.
const REMINDERE = [
  { coloana: 'reminder_24h_trimis', ore: 24, panaLaOre: 2 },
  { coloana: 'reminder_2h_trimis', ore: 2, panaLaOre: 0 },
];

/**
 * Marcheaza reminderul ca trimis, intr-o singura interogare, pentru
 * rezervarile confirmate al caror slot incepe intre `panaLaOre` si `ore` ore
 * de acum, si le intoarce datele pentru e-mail. Reminderul e cuvenit doar
 * daca rezervarea exista deja la momentul lui: o rezervare facuta cu 5 ore
 * inainte nu primeste reminderul de 24h. Doar starea Confirmata primeste
 * reminder: cine si-a confirmat deja prezenta e la facilitate.
 * @param {{coloana: string, ore: number, panaLaOre: number}} reminder
 * @param {Date} acum
 * @returns {Promise<RezervareReminder[]>}
 */
function claimRemindere({ coloana, ore, panaLaOre }, acum) {
  return sequelize.query(
    `
    UPDATE rezervare r
    SET ${coloana} = :acum
    FROM slot s, facilitate f, utilizator u
    WHERE s.id_slot = r.id_slot
      AND f.id_facilitate = s.id_facilitate
      AND u.id_utilizator = r.id_utilizator
      AND r.stare_rezervare = 'Confirmata'
      AND r.${coloana} IS NULL
      AND s.ora_inceput - INTERVAL '${ore} hours' <= :acum
      AND s.ora_inceput - INTERVAL '${panaLaOre} hours' > :acum
      AND r.data_crearii < s.ora_inceput - INTERVAL '${ore} hours'
    RETURNING r.id_rezervare, u.email, u.nume, f.denumire, f.locatie,
      s.ora_inceput, s.ora_sfarsit
    `,
    { replacements: { acum }, type: QueryTypes.SELECT },
  );
}

/**
 * Scrie e-mailul de reminder pentru o rezervare.
 * @param {RezervareReminder} rezervare
 * @returns {{to: string, subject: string, text: string}}
 */
function createEmail(rezervare) {
  const interval = formatIntervalRomania(
    rezervare.ora_inceput,
    rezervare.ora_sfarsit,
  );
  return {
    to: rezervare.email,
    subject: `Reminder: ${rezervare.denumire}, ${interval}`,
    text:
      `Salut, ${rezervare.nume}!\n\n` +
      `Ai o rezervare la ${rezervare.denumire}, ${interval} ` +
      `(${rezervare.locatie}).\n` +
      'La intrare, confirma prezenta scanand codul QR al rezervarii.\n',
  };
}

/**
 * Trimite e-mailul unei rezervari. Daca trimiterea esueaza, reminderul se
 * marcheaza din nou ca netrimis, ca sa se reincerce la rularea urmatoare.
 * @param {import('nodemailer').Transporter} transport
 * @param {string} coloana coloana reminderului revendicat
 * @param {RezervareReminder} rezervare
 * @returns {Promise<void>}
 */
async function sendEmail(transport, coloana, rezervare) {
  try {
    await transport.sendMail(createEmail(rezervare));
  } catch (eroare) {
    console.error(
      `Reminderul rezervarii ${rezervare.id_rezervare} nu s-a trimis; ` +
        'se reincearca la rularea urmatoare:',
      eroare,
    );
    // Daca nici marcajul nu se poate sterge (de exemplu baza e oprita),
    // reminderul ramane marcat si nu mai pleaca, dar celelalte rezervari
    // revendicate primesc in continuare e-mailul.
    await sequelize
      .query(
        `UPDATE rezervare SET ${coloana} = NULL WHERE id_rezervare = :id`,
        { replacements: { id: rezervare.id_rezervare } },
      )
      .catch((eroareMarcaj) => {
        console.error(
          `Marcajul reminderului rezervarii ${rezervare.id_rezervare} ` +
            'nu s-a putut sterge; reminderul nu se mai reincearca:',
          eroareMarcaj,
        );
      });
  }
}

/**
 * Trimite reminderele cuvenite acum. Fiecare reminder se marcheaza ca trimis
 * inainte de e-mail, intr-o singura interogare, deci doua rulari simultane nu
 * trimit acelasi reminder de doua ori.
 * @param {import('nodemailer').Transporter} transport
 * @returns {Promise<void>}
 */
export async function sendRemindere(transport) {
  const acum = new Date();
  for (const reminder of REMINDERE) {
    const rezervari = await claimRemindere(reminder, acum);
    for (const rezervare of rezervari) {
      await sendEmail(transport, reminder.coloana, rezervare);
    }
  }
}
