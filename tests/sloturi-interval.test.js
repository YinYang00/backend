import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { createSlotDirect } from './setup/slot-direct.js';

const app = createApp();
const TENIS = {
  denumire: 'Teren tenis',
  tip: 'Sport cu racheta',
  capacitate_maxima: 2,
  locatie: 'Baza sportiva USV',
};
// Ceasul testelor: 20 martie 2099, cu 9 zile inainte de trecerea la ora de
// vara din 29 martie 2099.
const ACUM = '2099-03-20T10:00:00+02:00';

/**
 * Cere, fara token, sloturile unei facilitati.
 * @param {number} idFacilitate
 * @param {object} query
 * @returns {Promise<import('supertest').Response>}
 */
function getSloturi(idFacilitate, query) {
  return request(app)
    .get(`/api/v1/facilitati/${idFacilitate}/sloturi`)
    .query(query);
}

describe('GET /facilitati/:id_facilitate/sloturi?de_la=&pana_la=', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(ACUM));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('listeaza sloturile zilelor din interval, de la miezul noptii la miezul noptii in ora Romaniei', async () => {
    const tenis = await Facilitate.create(TENIS);
    const fotbal = await Facilitate.create({ ...TENIS, denumire: 'Fotbal' });
    await createSlotDirect(tenis.id_facilitate, '2099-03-27T23:30:00+02:00');
    const primul = await createSlotDirect(
      tenis.id_facilitate,
      '2099-03-28T00:30:00+02:00',
    );
    // Dupa trecerea la ora de vara, ultima ora a intervalului e in UTC+03:00.
    const ultimul = await createSlotDirect(
      tenis.id_facilitate,
      '2099-03-29T23:30:00+03:00',
    );
    await createSlotDirect(tenis.id_facilitate, '2099-03-30T00:30:00+03:00');
    await createSlotDirect(fotbal.id_facilitate, '2099-03-28T10:00:00+02:00');

    const res = await getSloturi(tenis.id_facilitate, {
      de_la: '2099-03-28',
      pana_la: '2099-03-29',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id_slot: primul.id_slot,
        id_facilitate: tenis.id_facilitate,
        ora_inceput: '2099-03-28T00:30:00+02:00',
        ora_sfarsit: '2099-03-28T01:30:00+02:00',
        stare: 'Liber',
        locuri_libere: 2,
      },
      {
        id_slot: ultimul.id_slot,
        id_facilitate: tenis.id_facilitate,
        ora_inceput: '2099-03-29T23:30:00+03:00',
        ora_sfarsit: '2099-03-30T00:30:00+03:00',
        stare: 'Liber',
        locuri_libere: 2,
      },
    ]);
  });

  it('incepe intervalul la miezul noptii si in ziua de 25 de ore a trecerii la ora de iarna', async () => {
    vi.setSystemTime(new Date('2099-10-20T10:00:00+03:00'));
    const tenis = await Facilitate.create(TENIS);
    await createSlotDirect(tenis.id_facilitate, '2099-10-24T23:00:00+03:00');
    await createSlotDirect(tenis.id_facilitate, '2099-10-25T00:00:00+03:00');
    await createSlotDirect(tenis.id_facilitate, '2099-10-26T23:00:00+02:00');
    await createSlotDirect(tenis.id_facilitate, '2099-10-27T00:00:00+02:00');

    const res = await getSloturi(tenis.id_facilitate, {
      de_la: '2099-10-25',
      pana_la: '2099-10-26',
    });

    expect(res.body.map((slot) => slot.ora_inceput)).toEqual([
      '2099-10-25T00:00:00+03:00',
      '2099-10-26T23:00:00+02:00',
    ]);
  });

  it.each([
    [
      'pana_la e inainte de de_la',
      { de_la: '2099-03-21', pana_la: '2099-03-20' },
      'Campul pana_la nu poate fi inainte de de_la.',
    ],
    [
      'intervalul are 32 de zile',
      { de_la: '2099-02-01', pana_la: '2099-03-04' },
      'Intervalul poate avea cel mult 31 de zile.',
    ],
    [
      'pana_la e dupa fereastra de rezervare de 14 zile',
      { de_la: '2099-03-20', pana_la: '2099-04-04' },
      'Sloturile se pot vedea cel mult 14 zile inainte.',
    ],
    [
      'de_la nu exista in calendar',
      { de_la: '2099-02-30', pana_la: '2099-03-01' },
      'Campul de_la trebuie sa fie o data YYYY-MM-DD.',
    ],
    [
      'lipseste pana_la',
      { de_la: '2099-03-20' },
      'Campul pana_la trebuie sa fie o data YYYY-MM-DD.',
    ],
    [
      'vine si data, si de_la',
      { data: '2099-03-20', de_la: '2099-03-20' },
      'Trimite fie data, fie de_la si pana_la.',
    ],
    [
      'vine si data, si un interval',
      { data: '2099-03-20', de_la: '2099-03-20', pana_la: '2099-03-21' },
      'Trimite fie data, fie de_la si pana_la.',
    ],
  ])('raspunde 400 cand %s', async (_caz, query, mesaj) => {
    const tenis = await Facilitate.create(TENIS);

    const res = await getSloturi(tenis.id_facilitate, query);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ cod: 'DATE_INVALIDE', mesaj });
  });

  it.each([
    ['un interval de 31 de zile', ACUM, '2099-02-01', '2099-03-03'],
    ['ultima zi a ferestrei', ACUM, '2099-03-20', '2099-04-03'],
    // 00:30 in Romania este inca 20 martie in UTC: fereastra se numara de
    // la ziua din Romania.
    [
      'ultima zi a ferestrei dupa miezul noptii in Romania',
      '2099-03-21T00:30:00+02:00',
      '2099-03-21',
      '2099-04-04',
    ],
  ])('accepta %s', async (_caz, acum, deLa, panaLa) => {
    vi.setSystemTime(new Date(acum));
    const tenis = await Facilitate.create(TENIS);

    const res = await getSloturi(tenis.id_facilitate, {
      de_la: deLa,
      pana_la: panaLa,
    });

    expect(res.status).toBe(200);
  });
});
