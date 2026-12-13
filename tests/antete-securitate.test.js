import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { env } from '../src/config/env.js';
import { createApp } from '../src/app.js';

const app = createApp();

describe('antetele de securitate HTTP', () => {
  it('trimite antetele de securitate si ascunde X-Powered-By', async () => {
    const res = await request(app).get('/api/v1/facilitati');

    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('permite in continuare cererile CORS de la frontend', async () => {
    const res = await request(app)
      .get('/api/v1/facilitati')
      .set('Origin', env.corsOrigin);

    expect(res.headers['access-control-allow-origin']).toBe(env.corsOrigin);
  });

  it('lasa frontend-ul sa afiseze imaginile incarcate (alt port)', async () => {
    const res = await request(app).get('/api/v1/uploads/oricare.jpg');

    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });
});
