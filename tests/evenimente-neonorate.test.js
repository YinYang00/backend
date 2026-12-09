// Evenimentele la eliberarea automata a locurilor (YT-93): cand job-ul trece
// rezervarile fara check-in in Neonorata, clientii afla de locul eliberat
// (slot-actualizat) si de oferta pentru el (oferta-noua).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { markNeonorate } from '../src/modules/rezervari/neonorate.service.js';
import { createSlot, useServerEvenimente } from './setup/flux-evenimente.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

// Notificarile (YT-89) au testele lor, in evenimente-notificari.test.js.
const { openEvenimente, sendCerere } = useServerEvenimente({
  ignorate: ['notificare-noua'],
});

beforeEach(() => {
  // Doar Date e fals: timerele raman reale pentru driverul pg si flux.
  // Slotul din createSlot incepe pe 15 ianuarie 2099 la 09:00.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2099-01-15T08:00:00+02:00'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('evenimentele la neprezentare', () => {
  it('trimite slot-actualizat si oferta-noua pentru locul eliberat', async () => {
    const { slot } = await createSlot();
    for (let i = 0; i < 2; i += 1) {
      const { token } = await createUtilizatorAutentificat();
      await sendCerere('POST', '/rezervari', token, { id_slot: slot.id_slot });
    }
    const asteapta = await createUtilizatorAutentificat();
    const inscriere = await sendCerere(
      'POST',
      '/lista-asteptare',
      asteapta.token,
      { id_slot: slot.id_slot },
    );
    const { id_inscriere: idInscriere } = await inscriere.json();
    const conexiune = await openEvenimente();
    vi.setSystemTime(new Date('2099-01-15T09:15:01+02:00'));

    await markNeonorate();
    const evenimente = [
      await conexiune.nextEveniment(),
      await conexiune.nextEveniment(),
    ];

    expect(evenimente).toContainEqual({
      event: 'slot-actualizat',
      data: {
        id_slot: slot.id_slot,
        id_facilitate: slot.id_facilitate,
        stare: 'Liber',
        locuri_libere: 1,
      },
    });
    expect(evenimente).toContainEqual({
      event: 'oferta-noua',
      data: {
        id_inscriere: idInscriere,
        id_slot: slot.id_slot,
        expirare_oferta: '2099-01-15T10:00:00+02:00',
      },
    });
  });
});
