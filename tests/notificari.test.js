// Notificarile in aplicatie (YT-89): create la confirmarea si anularea
// rezervarii si la oferta de pe lista de asteptare, listate si marcate ca
// citite de utilizatorul lor.
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Facilitate } from '../src/modules/facilitati/facilitate.model.js';
import { Notificare } from '../src/modules/notificari/notificare.model.js';
import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const app = createApp();
const API = '/api/v1';
const ORA_MS = 60 * 60 * 1000;
const ISO_CU_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;

/**
 * Creeaza direct in baza un teren si slotul lui din 11 martie 2099, de la
 * 10:00 la 11:00, ora Romaniei.
 * @param {{capacitate?: number}} [optiuni]
 * @returns {Promise<Slot>}
 */
async function createSlot({ capacitate = 1 } = {}) {
  const facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: capacitate,
    locatie: 'Baza sportiva USV',
  });
  const inceput = new Date('2099-03-11T10:00:00+02:00');
  return Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: inceput,
    ora_sfarsit: new Date(inceput.getTime() + ORA_MS),
  });
}

/**
 * Cerere autentificata catre API.
 * @param {'get' | 'post' | 'patch' | 'delete'} metoda
 * @param {string} cale
 * @param {string} token
 * @param {object} [corp]
 * @returns {Promise<import('supertest').Response>}
 */
function cerere(metoda, cale, token, corp) {
  const req = request(app)
    [metoda](`${API}${cale}`)
    .set('Authorization', `Bearer ${token}`);
  return corp ? req.send(corp) : req;
}

/**
 * Pastreaza din notificare rezervarea, tipul si mesajul.
 * @param {{id_rezervare: number | null, tip: string, mesaj: string}} notificare
 * @returns {{id_rezervare: number | null, tip: string, mesaj: string}}
 */
function toRezervareTipMesaj(notificare) {
  return {
    id_rezervare: notificare.id_rezervare,
    tip: notificare.tip,
    mesaj: notificare.mesaj,
  };
}

describe('Notificarile la rezervare', () => {
  it('rezervarea confirmata ii trimite utilizatorului o notificare Confirmare', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();

    const rezervare = await cerere('post', '/rezervari', token, {
      id_slot: slot.id_slot,
    });
    const res = await cerere('get', '/notificari', token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id_notificare: 1,
        id_rezervare: rezervare.body.id_rezervare,
        tip: 'Confirmare',
        mesaj:
          'Rezervarea la Teren tenis, 11 martie 10:00 - 11:00, a fost confirmata.',
        data_trimiterii: expect.stringMatching(ISO_CU_OFFSET),
        citita: false,
      },
    ]);
  });

  it('anularea facuta de administrator ii trimite proprietarului o notificare Anulare', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    const admin = await createUtilizatorAutentificat({ rol: 'Administrator' });
    const rezervare = await cerere('post', '/rezervari', token, {
      id_slot: slot.id_slot,
    });

    await cerere(
      'post',
      `/rezervari/${rezervare.body.id_rezervare}/anulare`,
      admin.token,
    );
    const res = await cerere('get', '/notificari', token);

    const idRezervare = rezervare.body.id_rezervare;
    expect(res.body.map(toRezervareTipMesaj)).toEqual([
      {
        id_rezervare: idRezervare,
        tip: 'Anulare',
        mesaj:
          'Rezervarea la Teren tenis, 11 martie 10:00 - 11:00, a fost anulata.',
      },
      {
        id_rezervare: idRezervare,
        tip: 'Confirmare',
        mesaj:
          'Rezervarea la Teren tenis, 11 martie 10:00 - 11:00, a fost confirmata.',
      },
    ]);
  });
});

describe('Notificarile la lista de asteptare', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('oferta pentru locul eliberat ii trimite primului de pe lista o notificare LocEliberat', async () => {
    // Doar Date e fals, ca termenul ofertei (45 de minute) sa fie cunoscut.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2099-03-10T10:00:00+02:00'));
    const slot = await createSlot();
    const titular = await createUtilizatorAutentificat();
    const asteapta = await createUtilizatorAutentificat();
    const rezervare = await cerere('post', '/rezervari', titular.token, {
      id_slot: slot.id_slot,
    });
    await cerere('post', '/lista-asteptare', asteapta.token, {
      id_slot: slot.id_slot,
    });

    await cerere(
      'post',
      `/rezervari/${rezervare.body.id_rezervare}/anulare`,
      titular.token,
    );
    const res = await cerere('get', '/notificari', asteapta.token);

    expect(res.body.map(toRezervareTipMesaj)).toEqual([
      {
        // Oferta nu are inca o rezervare.
        id_rezervare: null,
        tip: 'LocEliberat',
        mesaj:
          'S-a eliberat un loc la Teren tenis, 11 martie 10:00 - 11:00. ' +
          'Il poti accepta pana la 10 martie 10:45.',
      },
    ]);
  });

  /**
   * Un slot plin, cu titularul rezervarii si cei inscrisi pe lista lui, in
   * ordine; titularul anuleaza, deci primul de pe lista primeste oferta.
   * @param {number} numarInscrisi
   * @returns {Promise<{token: string, idInscriere: number}[]>} cei inscrisi
   */
  async function createOfertaPentruPrimul(numarInscrisi) {
    const slot = await createSlot();
    const titular = await createUtilizatorAutentificat();
    const rezervare = await cerere('post', '/rezervari', titular.token, {
      id_slot: slot.id_slot,
    });
    const inscrisi = [];
    for (let i = 0; i < numarInscrisi; i++) {
      const { token } = await createUtilizatorAutentificat();
      const inscriere = await cerere('post', '/lista-asteptare', token, {
        id_slot: slot.id_slot,
      });
      inscrisi.push({ token, idInscriere: inscriere.body.id_inscriere });
    }
    await cerere(
      'post',
      `/rezervari/${rezervare.body.id_rezervare}/anulare`,
      titular.token,
    );
    return inscrisi;
  }

  it('acceptarea ofertei ii trimite o notificare Confirmare', async () => {
    const [primul] = await createOfertaPentruPrimul(1);

    const acceptare = await cerere(
      'post',
      `/lista-asteptare/${primul.idInscriere}/acceptare`,
      primul.token,
    );
    const res = await cerere('get', '/notificari', primul.token);

    expect(
      res.body.map((notificare) => ({
        id_rezervare: notificare.id_rezervare,
        tip: notificare.tip,
      })),
    ).toEqual([
      { id_rezervare: acceptare.body.id_rezervare, tip: 'Confirmare' },
      { id_rezervare: null, tip: 'LocEliberat' },
    ]);
  });

  it('retragerea celui cu oferta ii trimite urmatorului o notificare LocEliberat', async () => {
    const [primul, alDoilea] = await createOfertaPentruPrimul(2);

    await cerere(
      'delete',
      `/lista-asteptare/${primul.idInscriere}`,
      primul.token,
    );
    const res = await cerere('get', '/notificari', alDoilea.token);

    expect(res.body.map(({ tip }) => tip)).toEqual(['LocEliberat']);
  });
});

describe('Citirea notificarilor', () => {
  /**
   * Un utilizator cu o rezervare, deci cu notificarea Confirmare cu id 1.
   * @returns {Promise<{token: string}>}
   */
  async function createUtilizatorCuNotificare() {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    await cerere('post', '/rezervari', token, { id_slot: slot.id_slot });
    return { token };
  }

  it('PATCH /notificari/:id_notificare/citita marcheaza notificarea ca citita', async () => {
    const { token } = await createUtilizatorCuNotificare();

    const res = await cerere('patch', '/notificari/1/citita', token);
    const lista = await cerere('get', '/notificari', token);

    expect(res.status).toBe(204);
    expect(lista.body).toEqual([
      expect.objectContaining({ id_notificare: 1, citita: true }),
    ]);
  });

  it('notificarea altui utilizator primeste 404 NOTIFICARE_NEGASITA si ramane necitita', async () => {
    const proprietar = await createUtilizatorCuNotificare();
    const altul = await createUtilizatorAutentificat();

    const res = await cerere('patch', '/notificari/1/citita', altul.token);
    const listaAltului = await cerere('get', '/notificari', altul.token);
    const listaProprietarului = await cerere(
      'get',
      '/notificari',
      proprietar.token,
    );

    expect(res.status).toBe(404);
    expect(res.body.cod).toBe('NOTIFICARE_NEGASITA');
    expect(listaAltului.body).toEqual([]);
    expect(listaProprietarului.body).toEqual([
      expect.objectContaining({ id_notificare: 1, citita: false }),
    ]);
  });

  it('PATCH /notificari/:id_notificare/citita cu un id care nu e numar pozitiv primeste 400', async () => {
    const { token } = await createUtilizatorAutentificat();

    const res = await cerere('patch', '/notificari/abc/citita', token);

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });
});

describe('Lista notificarilor', () => {
  it('GET /notificari fara token primeste 401', async () => {
    const res = await request(app).get(`${API}/notificari`);

    expect(res.status).toBe(401);
  });

  it('GET /notificari?citita=false listeaza doar notificarile necitite', async () => {
    const slot = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    const rezervare = await cerere('post', '/rezervari', token, {
      id_slot: slot.id_slot,
    });
    await cerere(
      'post',
      `/rezervari/${rezervare.body.id_rezervare}/anulare`,
      token,
    );
    await cerere('patch', '/notificari/1/citita', token);

    const necitite = await cerere('get', '/notificari?citita=false', token);
    const citite = await cerere('get', '/notificari?citita=true', token);

    expect(necitite.body.map(({ tip }) => tip)).toEqual(['Anulare']);
    expect(citite.body.map(({ tip }) => tip)).toEqual(['Confirmare']);
  });

  it('GET /notificari listeaza cu id_rezervare null o notificare fara rezervare, ca cele de dinainte de YT-114', async () => {
    const { token, utilizator } = await createUtilizatorAutentificat();
    // Direct in baza: API-ul nu mai creeaza notificari fara id_rezervare
    // decat pentru oferte, iar aici e o notificare veche, fara rezervare.
    await Notificare.create({
      id_utilizator: utilizator.id_utilizator,
      tip: 'Mentenanta',
      mesaj: 'Terenul de tenis este in mentenanta.',
    });

    const res = await cerere('get', '/notificari', token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id_notificare: 1,
        id_rezervare: null,
        tip: 'Mentenanta',
        mesaj: 'Terenul de tenis este in mentenanta.',
        data_trimiterii: expect.stringMatching(ISO_CU_OFFSET),
        citita: false,
      },
    ]);
  });

  it('GET /notificari cu citita care nu e true sau false primeste 400', async () => {
    const { token } = await createUtilizatorAutentificat();

    const res = await cerere('get', '/notificari?citita=poate', token);

    expect(res.status).toBe(400);
    expect(res.body.cod).toBe('DATE_INVALIDE');
  });
});
