import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';

export const TURNSTILE_VERIFICATION_FAILED_CODE =
  'TURNSTILE_VERIFICATION_FAILED';

const TURNSTILE_SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_TIMEOUT_MS = 5000;

interface TurnstileSiteverifyResponse {
  success: boolean;
  'error-codes'?: string[];
  action?: string;
}

export interface VerifyTurnstileOptions {
  remoteIp?: string;
  expectedAction?: string;
}

@Injectable()
export class TurnstileService {
  async verifyToken(
    token: string,
    options: VerifyTurnstileOptions = {},
  ): Promise<void> {
    const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
    if (!secret) {
      throw new InternalServerErrorException(
        'TURNSTILE_SECRET_KEY is not configured',
      );
    }

    const trimmedToken = token.trim();
    if (!trimmedToken) {
      throw this.createVerificationFailedException();
    }

    let response: Response;
    try {
      response = await fetch(TURNSTILE_SITEVERIFY_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          secret,
          response: trimmedToken,
          ...(options.remoteIp ? { remoteip: options.remoteIp } : {}),
        }),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Turnstile verification service is unavailable',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Turnstile verification service returned an unexpected error',
      );
    }

    const result: unknown = await response.json();
    if (!this.isSiteverifyResponse(result) || !result.success) {
      throw this.createVerificationFailedException();
    }

    if (
      options.expectedAction &&
      result.action &&
      result.action !== options.expectedAction
    ) {
      throw this.createVerificationFailedException();
    }
  }

  createVerificationFailedException(
    message = 'Turnstile verification failed',
  ): BadRequestException {
    return new BadRequestException({
      statusCode: 400,
      code: TURNSTILE_VERIFICATION_FAILED_CODE,
      message,
    });
  }

  private isSiteverifyResponse(
    value: unknown,
  ): value is TurnstileSiteverifyResponse {
    return (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as Record<string, unknown>).success === 'boolean'
    );
  }
}
