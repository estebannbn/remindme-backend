import { createHmac, timingSafeEqual } from 'node:crypto';
import { Resend } from 'resend';

export type MailMessage = {
  to: string | string[];
  subject: string;
} & (
  | { html: string; text?: string }
  | { html?: never; text: string }
);

export interface UserConfirmationPayload {
  userId: number;
  email: string;
}

export class InvalidConfirmationTokenError extends Error {
  constructor(message = 'Invalid or expired confirmation token') {
    super(message);
    this.name = 'InvalidConfirmationTokenError';
  }
}

const CONFIRMATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const CONFIRMATION_TOKEN_PURPOSE = 'user-confirm';

function getConfirmationSecret(): string {
  const secret = process.env.USER_CONFIRM_SECRET;
  if (!secret) {
    throw new Error(
      'USER_CONFIRM_SECRET is required to sign user confirmation links',
    );
  }
  return secret;
}

function signTokenPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

export function createUserConfirmationToken(
  payload: UserConfirmationPayload,
  nowMs: number = Date.now(),
): string {
  const secret = getConfirmationSecret();
  const data = {
    sub: payload.userId,
    email: payload.email,
    purpose: CONFIRMATION_TOKEN_PURPOSE,
    exp: nowMs + CONFIRMATION_TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(data), 'utf8').toString(
    'base64url',
  );
  const signature = signTokenPayload(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

export function verifyUserConfirmationToken(
  token: string,
  nowMs: number = Date.now(),
): UserConfirmationPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new InvalidConfirmationTokenError();
  }

  const [encodedPayload, providedSignature] = parts;
  if (!encodedPayload || !providedSignature) {
    throw new InvalidConfirmationTokenError();
  }

  const expectedSignature = signTokenPayload(
    encodedPayload,
    getConfirmationSecret(),
  );
  const providedBuffer = Buffer.from(providedSignature, 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    throw new InvalidConfirmationTokenError();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    );
  } catch {
    throw new InvalidConfirmationTokenError();
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new InvalidConfirmationTokenError();
  }

  const record = parsed as Record<string, unknown>;
  if (
    record.purpose !== CONFIRMATION_TOKEN_PURPOSE ||
    typeof record.sub !== 'number' ||
    !Number.isSafeInteger(record.sub) ||
    record.sub <= 0 ||
    typeof record.email !== 'string' ||
    typeof record.exp !== 'number' ||
    record.exp <= nowMs
  ) {
    throw new InvalidConfirmationTokenError();
  }

  return {
    userId: record.sub,
    email: record.email,
  };
}

export function buildUserConfirmationUrl(token: string): string {
  const baseUrl = (
    process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 3000}`
  ).replace(/\/+$/, '');
  return `${baseUrl}/users/confirm?token=${encodeURIComponent(token)}`;
}

export function buildCollectionUrl(collectionId: number): string {
  const baseUrl = (
    process.env.FRONTEND_URL ?? 'http://localhost:5173'
  ).replace(/\/+$/, '');
  return `${baseUrl}/collections/${collectionId}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function tryParseHttpUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function sendMail(message: MailMessage): Promise<{ id: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey) {
    throw new Error('RESEND_API_KEY is required to send email');
  }
  if (!from) {
    throw new Error('RESEND_FROM_EMAIL is required to send email');
  }

  const resend = new Resend(apiKey);
  const email = {
    from,
    to: message.to,
    subject: message.subject,
    ...(message.html !== undefined
      ? {
          html: message.html,
          ...(message.text !== undefined ? { text: message.text } : {}),
        }
      : { text: message.text }),
  };
  const { data, error } = await resend.emails.send(email);

  if (error) {
    throw new Error(`Failed to send email: ${error.message}`);
  }
  if (!data) {
    throw new Error('Resend did not return an email ID');
  }

  return data;
}

export async function sendUserConfirmationEmail(params: {
  to: string;
  userId: number;
}): Promise<{ id: string }> {
  const token = createUserConfirmationToken({
    userId: params.userId,
    email: params.to,
  });
  const confirmationUrl = buildUserConfirmationUrl(token);

  return sendMail({
    to: params.to,
    subject: 'Confirma tu cuenta en RemindMe',
    html: [
      '<div style="font-family:sans-serif;line-height:1.5;color:#0f172a;">',
      '<h2>Bienvenido a RemindMe</h2>',
      '<p>Para completar tu registro y poder iniciar sesión, confirma tu cuenta haciendo clic en el siguiente enlace:</p>',
      `<p><a href="${confirmationUrl}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Confirmar cuenta</a></p>`,
      `<p>Si el botón no funciona, copia y pega este enlace en tu navegador:<br/><a href="${confirmationUrl}">${confirmationUrl}</a></p>`,
      '<p>Este enlace vence en 24 horas.</p>',
      '</div>',
    ].join(''),
    text: `Bienvenido a RemindMe. Confirma tu cuenta abriendo este enlace (válido por 24 horas): ${confirmationUrl}`,
  });
}

export async function sendQuickReminderEmail(params: {
  to: string;
  title: string;
  content: string;
}): Promise<{ id: string }> {
  const link = tryParseHttpUrl(params.content);
  const safeTitle = escapeHtml(params.title);
  const contentHtml = link
    ? `<p><a href="${escapeHtml(link)}" style="color:#4f46e5;word-break:break-all;">${escapeHtml(params.content)}</a></p>`
    : `<p style="white-space:pre-wrap;">${escapeHtml(params.content)}</p>`;

  return sendMail({
    to: params.to,
    subject: `Recordatorio: ${params.title}`,
    html: [
      '<div style="font-family:sans-serif;line-height:1.5;color:#0f172a;">',
      `<h2>${safeTitle}</h2>`,
      contentHtml,
      '</div>',
    ].join(''),
    text: `${params.title}\n\n${params.content}`,
  });
}

export async function sendCollectionReminderEmail(params: {
  to: string;
  title: string;
  description?: string;
  collectionId: number;
}): Promise<{ id: string }> {
  const collectionUrl = buildCollectionUrl(params.collectionId);
  const safeTitle = escapeHtml(params.title);
  const safeUrl = escapeHtml(collectionUrl);
  const trimmedDescription = params.description?.trim() ?? '';
  const descriptionHtml = trimmedDescription
    ? `<p>${escapeHtml(trimmedDescription)}</p>`
    : '';
  const descriptionText = trimmedDescription ? `\n${trimmedDescription}` : '';

  return sendMail({
    to: params.to,
    subject: `Recordatorio de colección: ${params.title}`,
    html: [
      '<div style="font-family:sans-serif;line-height:1.5;color:#0f172a;">',
      `<h2>Colección: ${safeTitle}</h2>`,
      descriptionHtml,
      '<p>Es hora de revisar tu colección en RemindMe:</p>',
      `<p><a href="${safeUrl}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Ver colección</a></p>`,
      `<p>Enlace directo: <a href="${safeUrl}">${safeUrl}</a></p>`,
      '</div>',
    ].join(''),
    text: `Colección: ${params.title}${descriptionText}\n\nVer colección: ${collectionUrl}`,
  });
}
