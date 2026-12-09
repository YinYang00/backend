// Reminderele pe e-mail (YT-90): job-ul trimite un e-mail cu 24h si unul cu
// 2h inainte de fiecare rezervare confirmata, o singura data fiecare. Testele
// creeaza rezervarile prin API, apoi ruleaza job-ul cu ceasul controlat si cu
// un transport de e-mail care pastreaza mesajele in memorie.
import nodemailer from 'nodemailer';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { sendRemindere } from '../src/modules/remindere/reminder.service.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const API = '/api/v1';
const MINUT_MS = 60 * 1000;
const ORA_MS = 60 * MINUT_MS;
// Slotul testelor: 11 martie 2099, 10:00 - 11:00, ora Romaniei.
const INCEPUT_SLOT = new Date('2099-03-11T10:00:00+02:00');

/**
 * Un transport Nodemailer care nu se conecteaza nicaieri: fiecare e-mail
 * ajunge la functia send.
 * @param {(mail: {data: object},
 *   callback: (eroare: Error | null, info?: object) => void) => void} send
 * @returns {import('nodemailer').Transporter}
 */
function createTransportFals(send) {
  return nodemailer.createTransport({ name: 'test', version: '1', send });
}

/**
 * Un transport care pastreaza e-mailurile in memorie, in ordinea trimiterii.
 * @returns {{transport: import('nodemailer').Transporter,
 *   trimise: object[]}}
 */
function createTransportTest() {
  const trimise = [];
  const transport = createTransportFals((mail, callback) => {
    trimise.push(mail.data);
    callback(null, { messageId: `test-${trimise.length}` });
  });
  return { transport, trimise };
}

/**
 * Momentul cu `ms` inainte de inceputul slotului testelor, plus un minut, ca
 * momentul reminderului sa fi trecut deja.
 * @param {number} ms
 * @returns {Date}
 */
function inainteDeSlot(ms) {
  return new Date(INCEPUT_SLOT.getTime() - ms + MINUT_MS);
}

/**
 * Creeaza direct in baza un teren si slotul lui.
 * @param {Date} [inceput]
 * @returns {Promise<Slot>}
 */
async function createSlot(inceput = INCEPUT_SLOT) {
  const facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: 2,
    locatie: 'Baza sportiva USV',
  });
  return Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: inceput,
    ora_sfarsit: new Date(inceput.getTime() + ORA_MS),
  });
}

/**
 * Rezerva slotul prin API, ca utilizatorul dat.
 * @param {string} token
 * @param {number} idSlot
 * @returns {Promise<import('supertest').Response>}
 */
function rezerva(token, idSlot) {
  return request(app)
    .post(`${API}/rezervari`)
    .set('Authorization', `Bearer ${token}`)
    .send({ id_slot: idSlot });
}

/**
 * Ruleaza job-ul de remindere la momentul dat.
 * @param {Date} moment
 * @param {import('nodemailer').Transporter} transport
 * @returns {Promise<void>}
 */
async function runJobLa(moment, transport) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(moment);
  await sendRemindere(transport);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Reminderele pe e-mail', () => {
  it('rezervarea confirmata primeste reminderul cu 24h inainte de slot', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat({
      nume: 'Andrei Popescu',
      email: 'andrei.popescu@student.usv.ro',
    });
    await rezerva(token, slot.id_slot);
    const { transport, trimise } = createTransportTest();

    await runJobLa(inainteDeSlot(24 * ORA_MS), transport);

    expect(trimise).toEqual([
      expect.objectContaining({
        to: 'andrei.popescu@student.usv.ro',
        subject: 'Reminder: Teren tenis, 11 martie 10:00 - 11:00',
        text:
          'Salut, Andrei Popescu!\n\n' +
          'Ai o rezervare la Teren tenis, 11 martie 10:00 - 11:00 ' +
          '(Baza sportiva USV).\n' +
          'La intrare, confirma prezenta scanand codul QR al rezervarii.\n',
      }),
    ]);
  });

  it('fiecare reminder pleaca o singura data, oricate rulari ar fi', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    await rezerva(token, slot.id_slot);
    const { transport, trimise } = createTransportTest();

    // Doua rulari dupa momentul de 24h, apoi doua dupa momentul de 2h.
    for (const inainte of [24 * ORA_MS, 23 * ORA_MS, 2 * ORA_MS, ORA_MS]) {
      await runJobLa(inainteDeSlot(inainte), transport);
    }

    expect(trimise).toHaveLength(2);
  });

  it('doua rulari simultane trimit reminderul o singura data', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    await rezerva(token, slot.id_slot);
    const { transport, trimise } = createTransportTest();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(inainteDeSlot(24 * ORA_MS));

    await Promise.all([sendRemindere(transport), sendRemindere(transport)]);

    expect(trimise).toHaveLength(1);
  });

  it('rezervarea anulata nu primeste niciun reminder', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    const rezervare = await rezerva(token, slot.id_slot);
    await request(app)
      .post(`${API}/rezervari/${rezervare.body.id_rezervare}/anulare`)
      .set('Authorization', `Bearer ${token}`);
    const { transport, trimise } = createTransportTest();

    for (const inainte of [24 * ORA_MS, 2 * ORA_MS]) {
      await runJobLa(inainteDeSlot(inainte), transport);
    }

    expect(trimise).toEqual([]);
  });

  it('rezervarea facuta cu 5 ore inainte primeste doar reminderul de 2h', async () => {
    // Slotul e relativ la ceasul real, pentru ca ora rezervarii o pune
    // PostgreSQL, nu ceasul fals al testului.
    const inceput = new Date(Date.now() + 5 * ORA_MS);
    const slot = await createSlot(inceput);
    const { token } = await createUtilizatorAutentificat();
    await rezerva(token, slot.id_slot);
    const { transport, trimise } = createTransportTest();

    await runJobLa(new Date(), transport);
    const trimiseImediat = trimise.length;
    await runJobLa(
      new Date(inceput.getTime() - 2 * ORA_MS + MINUT_MS),
      transport,
    );

    expect(trimiseImediat).toBe(0);
    expect(trimise).toHaveLength(1);
  });

  it('in ultimele 2 ore pleaca doar reminderul de 2h, nu si cel de 24h intarziat', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    await rezerva(token, slot.id_slot);
    const { transport, trimise } = createTransportTest();

    // Job-ul n-a rulat deloc intre 24h si 2h inainte (serverul era oprit).
    await runJobLa(inainteDeSlot(ORA_MS), transport);

    expect(trimise).toHaveLength(1);
  });

  it('reminderul care nu s-a putut trimite se reincearca la rularea urmatoare', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    await rezerva(token, slot.id_slot);
    const serverOprit = createTransportFals((mail, callback) => {
      callback(new Error('connect ECONNREFUSED 127.0.0.1:1025'));
    });
    const { transport, trimise } = createTransportTest();
    const moment = inainteDeSlot(24 * ORA_MS);

    await runJobLa(moment, serverOprit);
    await runJobLa(new Date(moment.getTime() + MINUT_MS), transport);

    expect(trimise).toHaveLength(1);
  });
});
