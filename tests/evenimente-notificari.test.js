// Evenimentul notificare-noua (YT-89): fluxul e public, deci anunta doar
// id-ul notificarii, iar interfata reincarca GET /notificari.
import { describe, expect, it } from 'vitest';

import { createSlot, useServerEvenimente } from './setup/flux-evenimente.js';
import { createUtilizatorAutentificat } from './setup/utilizator-autentificat.js';

const { openEvenimente, sendCerere } = useServerEvenimente();

/**
 * Citeste evenimentele de pe flux pana la primul cu numele cerut, sarind
 * peste celelalte (de exemplu slot-actualizat, trimis la aceeasi cerere).
 * @param {import('./setup/flux-evenimente.js').ConexiuneEvenimente} flux
 * @param {string} nume
 * @returns {Promise<object>} datele evenimentului
 */
async function nextEvenimentNumit(flux, nume) {
  for (;;) {
    const { event, data } = await flux.nextEveniment();
    if (event === nume) {
      return data;
    }
  }
}

describe('Evenimentul notificare-noua', () => {
  it('rezervarea anunta notificarea noua doar prin id_notificare', async () => {
    const { slot } = await createSlot();
    const { token } = await createUtilizatorAutentificat();
    const flux = await openEvenimente();

    await sendCerere('POST', '/rezervari', token, { id_slot: slot.id_slot });

    expect(await nextEvenimentNumit(flux, 'notificare-noua')).toEqual({
      id_notificare: 1,
    });
  });

  it('anularea si oferta de pe lista anunta cate o notificare noua', async () => {
    const { slot } = await createSlot();
    const primul = await createUtilizatorAutentificat();
    const alDoilea = await createUtilizatorAutentificat();
    const asteapta = await createUtilizatorAutentificat();
    const rezervare = await sendCerere('POST', '/rezervari', primul.token, {
      id_slot: slot.id_slot,
    });
    await sendCerere('POST', '/rezervari', alDoilea.token, {
      id_slot: slot.id_slot,
    });
    await sendCerere('POST', '/lista-asteptare', asteapta.token, {
      id_slot: slot.id_slot,
    });
    const { id_rezervare: idRezervare } = await rezervare.json();
    const flux = await openEvenimente();

    await sendCerere('POST', `/rezervari/${idRezervare}/anulare`, primul.token);

    // Notificarile 1 si 2 sunt confirmarile; 3 e anularea, 4 e oferta.
    expect(await nextEvenimentNumit(flux, 'notificare-noua')).toEqual({
      id_notificare: 3,
    });
    expect(await nextEvenimentNumit(flux, 'notificare-noua')).toEqual({
      id_notificare: 4,
    });
  });
});
