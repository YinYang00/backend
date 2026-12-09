// Evenimentul lista-actualizata (YT-109): pozitiile de pe lista de asteptare
// se schimba la retragere, la acceptarea unei oferte si la expirarea ei.
import { describe, expect, it, vi } from 'vitest';

import { Slot } from '../src/modules/sloturi/slot.model.js';
import { createSlot, useServerEvenimente } from './setup/flux-evenimente.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

// Termenul implicit al ofertei, cand OFERTA_MINUTE lipseste din mediu.
const TERMEN_OFERTA_MS = 45 * 60 * 1000;

// Notificarile (YT-89) au testele lor, in evenimente-notificari.test.js.
const { openEvenimente, sendCerere } = useServerEvenimente({
  ignorate: ['notificare-noua'],
});

/**
 * Umple slotul de capacitate 2 cu doua rezervari si pune doi utilizatori pe
 * lista lui de asteptare, pe pozitiile 1 si 2.
 * @returns {Promise<{slot: Slot, titular: {token: string},
 *   idRezervare: number,
 *   primul: {token: string, idInscriere: number},
 *   alDoilea: {token: string, idInscriere: number}}>}
 */
async function createSlotCuLista() {
  const { slot } = await createSlot();
  const titular = await createUtilizatorAutentificat();
  const altul = await createUtilizatorAutentificat();
  const rezervare = await sendCerere('POST', '/rezervari', titular.token, {
    id_slot: slot.id_slot,
  });
  await sendCerere('POST', '/rezervari', altul.token, {
    id_slot: slot.id_slot,
  });
  const inscrie = async () => {
    const { token } = await createUtilizatorAutentificat();
    const res = await sendCerere('POST', '/lista-asteptare', token, {
      id_slot: slot.id_slot,
    });
    return { token, idInscriere: (await res.json()).id_inscriere };
  };
  const primul = await inscrie();
  const alDoilea = await inscrie();
  const { id_rezervare: idRezervare } = await rezervare.json();
  return {
    slot,
    titular: { token: titular.token },
    idRezervare,
    primul,
    alDoilea,
  };
}

/**
 * Un slot plin in care singurul ramas pe lista are oferta pentru locul
 * anulat: al doilea se retrage, apoi titularul anuleaza.
 * @returns {Promise<{slot: Slot, primul: {token: string,
 *   idInscriere: number}}>}
 */
async function createSlotCuOfertaSingura() {
  const { slot, titular, idRezervare, primul, alDoilea } =
    await createSlotCuLista();
  await sendCerere(
    'DELETE',
    `/lista-asteptare/${alDoilea.idInscriere}`,
    alDoilea.token,
  );
  await sendCerere('POST', `/rezervari/${idRezervare}/anulare`, titular.token);
  return { slot, primul };
}

describe('GET /evenimente si pozitiile de pe lista de asteptare', () => {
  it('trimite lista-actualizata cand se retrage cineva din fata', async () => {
    const { slot, primul } = await createSlotCuLista();
    const conexiune = await openEvenimente();

    const res = await sendCerere(
      'DELETE',
      `/lista-asteptare/${primul.idInscriere}`,
      primul.token,
    );

    expect(res.status).toBe(204);
    expect(await conexiune.nextEveniment()).toEqual({
      event: 'lista-actualizata',
      data: { id_slot: slot.id_slot },
    });
  });

  it('nu trimite lista-actualizata cand se retrage ultimul de pe lista', async () => {
    const { slot, alDoilea } = await createSlotCuLista();
    const admin = await createUtilizatorAutentificat({ rol: 'Administrator' });
    const conexiune = await openEvenimente();

    const res = await sendCerere(
      'DELETE',
      `/lista-asteptare/${alDoilea.idInscriere}`,
      alDoilea.token,
    );
    // Urmatorul eveniment primit trebuie sa fie al acestei blocari.
    await sendCerere('PATCH', `/sloturi/${slot.id_slot}`, admin.token, {
      stare: 'Mentenanta',
    });

    expect(res.status).toBe(204);
    expect((await conexiune.nextEveniment()).event).toBe('slot-actualizat');
  });

  it('trimite lista-actualizata cand primul accepta oferta', async () => {
    const { slot, titular, idRezervare, primul } = await createSlotCuLista();
    await sendCerere(
      'POST',
      `/rezervari/${idRezervare}/anulare`,
      titular.token,
    );
    const conexiune = await openEvenimente();

    const res = await sendCerere(
      'POST',
      `/lista-asteptare/${primul.idInscriere}/acceptare`,
      primul.token,
    );
    const evenimente = [
      await conexiune.nextEveniment(),
      await conexiune.nextEveniment(),
    ];

    expect(res.status).toBe(201);
    expect(evenimente).toContainEqual({
      event: 'lista-actualizata',
      data: { id_slot: slot.id_slot },
    });
  });

  it('trimite lista-actualizata cand oferta primului expira', async () => {
    // Doar Date e fals: timerele raman reale pentru driverul pg si flux.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2099-01-10T10:00:00+02:00'));
      const { slot, titular, idRezervare, alDoilea } =
        await createSlotCuLista();
      await sendCerere(
        'POST',
        `/rezervari/${idRezervare}/anulare`,
        titular.token,
      );
      const conexiune = await openEvenimente();
      vi.setSystemTime(new Date(Date.now() + TERMEN_OFERTA_MS));

      const res = await sendCerere('GET', '/lista-asteptare', alDoilea.token);
      const evenimente = [
        await conexiune.nextEveniment(),
        await conexiune.nextEveniment(),
        await conexiune.nextEveniment(),
      ];

      expect(res.status).toBe(200);
      expect(evenimente).toContainEqual({
        event: 'lista-actualizata',
        data: { id_slot: slot.id_slot },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('nu trimite lista-actualizata cand ultimul de pe lista accepta oferta', async () => {
    const { slot, primul } = await createSlotCuOfertaSingura();
    const admin = await createUtilizatorAutentificat({ rol: 'Administrator' });
    const conexiune = await openEvenimente();

    const res = await sendCerere(
      'POST',
      `/lista-asteptare/${primul.idInscriere}/acceptare`,
      primul.token,
    );
    // Ultimul eveniment asteptat: blocarea, dupa acceptare.
    await sendCerere('PATCH', `/sloturi/${slot.id_slot}`, admin.token, {
      stare: 'Mentenanta',
    });
    const evenimente = [
      await conexiune.nextEveniment(),
      await conexiune.nextEveniment(),
    ];

    expect(res.status).toBe(201);
    expect(evenimente.map((eveniment) => eveniment.event)).toEqual([
      'slot-actualizat',
      'slot-actualizat',
    ]);
  });

  it('nu trimite lista-actualizata cand expira oferta ultimului de pe lista', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2099-01-10T10:00:00+02:00'));
      const { slot, primul } = await createSlotCuOfertaSingura();
      const admin = await createUtilizatorAutentificat({
        rol: 'Administrator',
      });
      const conexiune = await openEvenimente();
      vi.setSystemTime(new Date(Date.now() + TERMEN_OFERTA_MS));

      const res = await sendCerere('GET', '/lista-asteptare', primul.token);
      // Ultimul eveniment asteptat: blocarea, dupa expirare.
      await sendCerere('PATCH', `/sloturi/${slot.id_slot}`, admin.token, {
        stare: 'Mentenanta',
      });
      const evenimente = [
        await conexiune.nextEveniment(),
        await conexiune.nextEveniment(),
      ];

      expect(res.status).toBe(200);
      expect(evenimente.map((eveniment) => eveniment.event)).toEqual([
        'slot-actualizat',
        'slot-actualizat',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
