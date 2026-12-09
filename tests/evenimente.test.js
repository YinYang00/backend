import { describe, expect, it } from 'vitest';

import { RegulaAcces } from '../src/modules/reguli-acces/regula-acces.model.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createSlot, useServerEvenimente } from './setup/flux-evenimente.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

// Notificarile (YT-89) au testele lor, in evenimente-notificari.test.js.
const { openEvenimente, sendCerere } = useServerEvenimente({
  ignorate: ['notificare-noua'],
});

describe('GET /evenimente', () => {
  it('raspunde 200 cu text/event-stream, fara token', async () => {
    const conexiune = await openEvenimente();

    expect(conexiune.res.status).toBe(200);
    expect(conexiune.res.headers.get('content-type')).toMatch(
      /^text\/event-stream/,
    );
  });

  it('trimite slot-actualizat cu un loc liber mai putin dupa o rezervare', async () => {
    const { facilitate, slot } = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    const conexiune = await openEvenimente();

    const res = await sendCerere('POST', '/rezervari', token, {
      id_slot: slot.id_slot,
    });

    expect(res.status).toBe(201);
    expect(await conexiune.nextEveniment()).toEqual({
      event: 'slot-actualizat',
      data: {
        id_slot: slot.id_slot,
        id_facilitate: facilitate.id_facilitate,
        stare: 'Liber',
        locuri_libere: 1,
      },
    });
  });

  it('trimite slot-actualizat cu locul eliberat dupa o anulare', async () => {
    const { slot } = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    const conexiune = await openEvenimente();
    const rezervare = await sendCerere('POST', '/rezervari', token, {
      id_slot: slot.id_slot,
    });
    const { id_rezervare: idRezervare } = await rezervare.json();
    await conexiune.nextEveniment();

    const res = await sendCerere(
      'POST',
      `/rezervari/${idRezervare}/anulare`,
      token,
    );

    expect(res.status).toBe(200);
    expect((await conexiune.nextEveniment()).data).toMatchObject({
      id_slot: slot.id_slot,
      stare: 'Liber',
      locuri_libere: 2,
    });
  });

  it('trimite oferta-noua, fara utilizator, cand locul anulat se ofera listei', async () => {
    const { slot } = await createSlot();
    const titular = await createUtilizatorAutentificat();
    const altul = await createUtilizatorAutentificat();
    const inAsteptare = await createUtilizatorAutentificat();
    const rezervare = await sendCerere('POST', '/rezervari', titular.token, {
      id_slot: slot.id_slot,
    });
    await sendCerere('POST', '/rezervari', altul.token, {
      id_slot: slot.id_slot,
    });
    const inscriere = await sendCerere(
      'POST',
      '/lista-asteptare',
      inAsteptare.token,
      { id_slot: slot.id_slot },
    );
    const { id_rezervare: idRezervare } = await rezervare.json();
    const { id_inscriere: idInscriere } = await inscriere.json();
    const conexiune = await openEvenimente();

    await sendCerere(
      'POST',
      `/rezervari/${idRezervare}/anulare`,
      titular.token,
    );

    expect((await conexiune.nextEveniment()).data).toMatchObject({
      id_slot: slot.id_slot,
      stare: 'Ocupat',
      locuri_libere: 0,
    });
    expect(await conexiune.nextEveniment()).toEqual({
      event: 'oferta-noua',
      data: {
        id_inscriere: idInscriere,
        id_slot: slot.id_slot,
        expirare_oferta: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    });
  });

  it('trimite slot-actualizat la blocarea si deblocarea slotului', async () => {
    const { slot } = await createSlot();
    const admin = await createUtilizatorAutentificat({ rol: 'Administrator' });
    const conexiune = await openEvenimente();

    const blocare = await sendCerere(
      'PATCH',
      `/sloturi/${slot.id_slot}`,
      admin.token,
      { stare: 'Mentenanta' },
    );
    const evenimentBlocare = await conexiune.nextEveniment();
    await sendCerere('PATCH', `/sloturi/${slot.id_slot}`, admin.token, {
      stare: 'Liber',
    });
    const evenimentDeblocare = await conexiune.nextEveniment();

    expect(blocare.status).toBe(200);
    expect(evenimentBlocare.data).toMatchObject({
      id_slot: slot.id_slot,
      stare: 'Mentenanta',
    });
    expect(evenimentDeblocare.data).toMatchObject({
      id_slot: slot.id_slot,
      stare: 'Liber',
    });
  });

  it('nu trimite nimic pentru o rezervare refuzata cu 409 sau 422', async () => {
    const { facilitate, slot } = await createSlot();
    const altSlot = await Slot.create({
      id_facilitate: facilitate.id_facilitate,
      ora_inceput: new Date('2099-01-15T11:00:00+02:00'),
      ora_sfarsit: new Date('2099-01-15T12:00:00+02:00'),
    });
    const student = await createUtilizatorAutentificat();
    const admin = await createUtilizatorAutentificat({ rol: 'Administrator' });
    await RegulaAcces.create({
      id_facilitate: facilitate.id_facilitate,
      categorie_utilizator: 'Student',
      ore_maxim_saptamana: 168,
      prioritate: 1,
      zile_avans_maxim: 1,
    });
    await sendCerere('PATCH', `/sloturi/${slot.id_slot}`, admin.token, {
      stare: 'Mentenanta',
    });
    const conexiune = await openEvenimente();

    const ocupat = await sendCerere('POST', '/rezervari', student.token, {
      id_slot: slot.id_slot,
    });
    const preaDevreme = await sendCerere('POST', '/rezervari', student.token, {
      id_slot: altSlot.id_slot,
    });
    // Urmatorul eveniment primit trebuie sa fie al acestei blocari, nu al
    // cererilor refuzate.
    await sendCerere('PATCH', `/sloturi/${altSlot.id_slot}`, admin.token, {
      stare: 'Mentenanta',
    });

    expect(ocupat.status).toBe(409);
    expect(preaDevreme.status).toBe(422);
    expect((await conexiune.nextEveniment()).data.id_slot).toBe(
      altSlot.id_slot,
    );
  });
});
