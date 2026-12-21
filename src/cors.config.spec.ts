import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  buildSessionOptions,
  configureCors,
  getAllowedFrontendOrigins,
  shouldUseCrossSiteCookie,
} from './cors.config.js';

@Controller('health')
class TestCorsController {
  @Get()
  ok() {
    return { ok: true };
  }
}

describe('cors.config', () => {
  it('parses and normalizes single and comma-separated FRONTEND_URL values', () => {
    expect(
      getAllowedFrontendOrigins(
        ' https://app.example.com/some/path , http://localhost:5173/ , invalid-url ',
      ),
    ).toEqual(['https://app.example.com', 'http://localhost:5173']);

    expect(getAllowedFrontendOrigins('')).toEqual([]);
    vi.stubEnv('FRONTEND_URL', '');
    try {
      expect(getAllowedFrontendOrigins()).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('enables SameSite=None; Secure only for cross-origin HTTPS frontends', () => {
    expect(
      shouldUseCrossSiteCookie(
        ['https://frontend.up.railway.app'],
        'https://backend.up.railway.app',
      ),
    ).toBe(true);

    expect(
      shouldUseCrossSiteCookie(
        ['https://same-origin.example.com'],
        'https://same-origin.example.com',
      ),
    ).toBe(false);

    expect(
      shouldUseCrossSiteCookie(
        ['http://localhost:5173'],
        'http://localhost:3000',
      ),
    ).toBe(false);

    expect(
      buildSessionOptions(
        'https://frontend.up.railway.app/',
        'https://backend.up.railway.app',
      ),
    ).toEqual({
      trustedOrigins: ['https://frontend.up.railway.app'],
      cookie: {
        sameSite: 'none',
        secure: true,
      },
    });

    expect(
      buildSessionOptions('http://localhost:5173/', 'http://localhost:3000'),
    ).toEqual({
      trustedOrigins: ['http://localhost:5173'],
    });
  });

  it('allows credentials only for FRONTEND_URL origins and rejects untrusted origins', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TestCorsController],
    }).compile();

    const app = moduleRef.createNestApplication();
    configureCors(app, 'https://frontend.up.railway.app/');

    try {
      await app.init();

      const allowed = await request(app.getHttpServer())
        .get('/health')
        .set('Origin', 'https://frontend.up.railway.app')
        .expect(200);

      expect(allowed.headers['access-control-allow-origin']).toBe(
        'https://frontend.up.railway.app',
      );
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');

      const blocked = await request(app.getHttpServer())
        .get('/health')
        .set('Origin', 'https://evil.example.com')
        .expect(200);

      expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      await app.close();
    }
  });
});
