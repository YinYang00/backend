// Serverul real si fluxul GET /evenimente pentru testele evenimentelor SSE.
// Fluxul ramane deschis, deci testele folosesc un server real, pe un port
// liber, nu Supertest.
import { afterAll, afterEach, beforeAll } from 'vitest';

import { createApp } from '../../src/app.js';
import { Facilitate } from '../../src/modules/facilitati/facilitate.model.js';
import { Slot } from '../../src/modules/sloturi/slot.model.js';

const ORA_MS = 60 * 60 * 1000;

/**
 * Un eveniment citit de pe flux.
 * @typedef {{event: string, data: object}} Eveniment
 */

/**
 * O conexiune deschisa la GET /evenimente.
 * @typedef {{res: Response, nextEveniment: () => Promise<Eveniment>,
 *   close: () => Promise<void>}} ConexiuneEvenimente
 */

/**
 * Deschide GET /evenimente pe serverul de la baseUrl si citeste
 * evenimentele pe rand, in ordinea in care sosesc. Comentariile (`: ...`) se
 * sar, la fel ca evenimentele cu numele din ignorate.
 * @param {string} baseUrl
 * @param {string[]} ignorate
 * @returns {Promise<ConexiuneEvenimente>}
 */
async function openFlux(baseUrl, ignorate) {
  const res = await fetch(`${baseUrl}/evenimente`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';

  /**
   * Urmatorul bloc separat de o linie goala, fara comentarii.
   * @returns {Promise<string>}
   */
  async function nextBloc() {
    for (;;) {
      const sfarsit = buffer.indexOf('\n\n');
      if (sfarsit >= 0) {
        const bloc = buffer.slice(0, sfarsit);
        buffer = buffer.slice(sfarsit + 2);
        if (!bloc.startsWith(':')) {
          return bloc;
        }
      } else {
        const { value, done } = await reader.read();
        if (done) {
          throw new Error('Fluxul de evenimente s-a inchis.');
        }
        buffer += value;
      }
    }
  }

  return {
    res,
    async nextEveniment() {
      for (;;) {
        const campuri = Object.fromEntries(
          (await nextBloc()).split('\n').map((linie) => {
            const separator = linie.indexOf(': ');
            return [linie.slice(0, separator), linie.slice(separator + 2)];
          }),
        );
        if (!ignorate.includes(campuri.event)) {
          return { event: campuri.event, data: JSON.parse(campuri.data) };
        }
      }
    },
    close: () => reader.cancel(),
  };
}

/**
 * Creeaza direct in baza un teren cu capacitatea 2 si un slot viitor al lui.
 * @returns {Promise<{facilitate: Facilitate, slot: Slot}>}
 */
export async function createSlot() {
  const facilitate = await Facilitate.create({
    denumire: 'Teren tenis',
    tip: 'Sport cu racheta',
    capacitate_maxima: 2,
    locatie: 'Baza sportiva USV',
  });
  const inceput = new Date('2099-01-15T09:00:00+02:00');
  const slot = await Slot.create({
    id_facilitate: facilitate.id_facilitate,
    ora_inceput: inceput,
    ora_sfarsit: new Date(inceput.getTime() + ORA_MS),
  });
  return { facilitate, slot };
}

/**
 * Porneste serverul pentru testele fisierului si inchide dupa fiecare test
 * conexiunea deschisa de el.
 * @param {{ignorate?: string[]}} [optiuni] evenimentele pe care fluxul le
 *   sare, pentru testele care urmaresc doar alte evenimente
 * @returns {{openEvenimente: () => Promise<ConexiuneEvenimente>,
 *   sendCerere: (metoda: string, cale: string, token: string,
 *     corp?: object) => Promise<Response>}}
 */
export function useServerEvenimente({ ignorate = [] } = {}) {
  let server;
  let baseUrl;
  let conexiune;

  beforeAll(async () => {
    server = createApp().listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://localhost:${server.address().port}/api/v1`;
  });

  afterEach(async () => {
    await conexiune?.close();
    conexiune = undefined;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  return {
    async openEvenimente() {
      conexiune = await openFlux(baseUrl, ignorate);
      return conexiune;
    },
    /**
     * Trimite o cerere JSON cu token.
     * @param {string} metoda
     * @param {string} cale
     * @param {string} token
     * @param {object} [corp]
     * @returns {Promise<Response>}
     */
    sendCerere(metoda, cale, token, corp) {
      return fetch(`${baseUrl}${cale}`, {
        method: metoda,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: corp && JSON.stringify(corp),
      });
    },
  };
}
