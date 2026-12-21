import 'dotenv/config';
import type { SessionOptions } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';

function parseOrigin(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !parsed.host ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

/**
 * Parses `FRONTEND_URL` (accepting one or comma-separated URLs) into normalized
 * browser origins (`scheme://host[:port]`, without trailing slashes or paths).
 */
export function getAllowedFrontendOrigins(
  frontendUrl: string | undefined = process.env.FRONTEND_URL,
): string[] {
  if (!frontendUrl) return [];

  const origins = new Set<string>();
  for (const part of frontendUrl.split(',')) {
    const origin = parseOrigin(part);
    if (origin) {
      origins.add(origin);
    }
  }
  return Array.from(origins);
}

/**
 * Enables `SameSite=None; Secure` cookies when an HTTPS frontend is served
 * from a different origin than the backend (cross-site deployments such as
 * separate Railway/Vercel domains).
 */
export function shouldUseCrossSiteCookie(
  allowedOrigins: string[],
  appUrl: string | undefined = process.env.APP_URL,
): boolean {
  const hasHttpsFrontend = allowedOrigins.some((origin) =>
    origin.startsWith('https://'),
  );
  if (!hasHttpsFrontend) {
    return false;
  }

  const appOrigin = appUrl ? parseOrigin(appUrl) : null;
  if (!appOrigin) {
    return true;
  }

  return allowedOrigins.some((origin) => origin !== appOrigin);
}

export function buildSessionOptions(
  frontendUrl: string | undefined = process.env.FRONTEND_URL,
  appUrl: string | undefined = process.env.APP_URL,
): SessionOptions {
  const trustedOrigins = getAllowedFrontendOrigins(frontendUrl);
  const crossSite = shouldUseCrossSiteCookie(trustedOrigins, appUrl);

  return {
    ...(trustedOrigins.length > 0 ? { trustedOrigins } : {}),
    ...(crossSite
      ? {
        cookie: {
          sameSite: 'none',
          secure: true,
        },
      }
      : {}),
  };
}

export function configureCors(
  app: INestApplication,
  frontendUrl: string | undefined = process.env.FRONTEND_URL,
): void {
  const allowedOrigins = getAllowedFrontendOrigins(frontendUrl);
  if (allowedOrigins.length === 0) {
    return;
  }

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
}
