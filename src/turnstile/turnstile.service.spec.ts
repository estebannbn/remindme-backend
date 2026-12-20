import {
  BadRequestException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  TURNSTILE_VERIFICATION_FAILED_CODE,
  TurnstileService,
} from './turnstile.service.js';

describe('TurnstileService', () => {
  let service: TurnstileService;

  beforeEach(() => {
    service = new TurnstileService();
    vi.stubEnv(
      'TURNSTILE_SECRET_KEY',
      '1x0000000000000000000000000000000AA',
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('resolves when Cloudflare siteverify succeeds', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: 'register' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(
      service.verifyToken('valid-token', {
        remoteIp: '203.0.113.10',
        expectedAction: 'register',
      }),
    ).resolves.toBeUndefined();

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(JSON.parse(init?.body as string)).toEqual({
      secret: '1x0000000000000000000000000000000AA',
      response: 'valid-token',
      remoteip: '203.0.113.10',
    });
  });

  it('throws BadRequestException with TURNSTILE_VERIFICATION_FAILED when siteverify rejects token or action mismatches', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }),
        { status: 200 },
      ),
    );

    await expect(service.verifyToken('bad-token')).rejects.toMatchObject({
      response: {
        code: TURNSTILE_VERIFICATION_FAILED_CODE,
      },
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: true, action: 'quick_reminder' }),
        { status: 200 },
      ),
    );

    await expect(
      service.verifyToken('wrong-action-token', { expectedAction: 'register' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws InternalServerErrorException when TURNSTILE_SECRET_KEY is missing', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');

    await expect(service.verifyToken('token')).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });

  it('throws ServiceUnavailableException when Cloudflare siteverify fails over network', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

    await expect(service.verifyToken('token')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
