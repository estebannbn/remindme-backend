import {
  buildCollectionUrl,
  buildUserConfirmationUrl,
  createUserConfirmationToken,
  InvalidConfirmationTokenError,
  sendCollectionReminderEmail,
  sendMail,
  sendQuickReminderEmail,
  sendUserConfirmationEmail,
  verifyUserConfirmationToken,
} from './mailServices.js';

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
}));

vi.mock('resend', () => ({
  Resend: vi.fn(
    class {
      emails = { send: sendMock };
    },
  ),
}));

describe('sendMail', () => {
  beforeEach(() => {
    vi.stubEnv('RESEND_API_KEY', 'test-api-key');
    vi.stubEnv('RESEND_FROM_EMAIL', 'RemindMe <mail@example.com>');
    sendMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends an email through Resend and returns its ID', async () => {
    sendMock.mockResolvedValue({ data: { id: 'email-id' }, error: null });

    await expect(
      sendMail({
        to: 'user@example.com',
        subject: 'Reminder',
        html: '<p>Your reminder is due</p>',
      }),
    ).resolves.toEqual({ id: 'email-id' });

    expect(sendMock).toHaveBeenCalledWith({
      from: 'RemindMe <mail@example.com>',
      to: 'user@example.com',
      subject: 'Reminder',
      html: '<p>Your reminder is due</p>',
    });
  });

  it('fails with an explicit error when the API key is missing', async () => {
    vi.stubEnv('RESEND_API_KEY', '');

    await expect(
      sendMail({ to: 'user@example.com', subject: 'Reminder', text: 'Reminder text' }),
    ).rejects.toThrow('RESEND_API_KEY is required to send email');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('propagates Resend API errors', async () => {
    sendMock.mockResolvedValue({
      data: null,
      error: { message: 'Invalid sender' },
    });

    await expect(
      sendMail({ to: 'user@example.com', subject: 'Reminder', text: 'Reminder text' }),
    ).rejects.toThrow('Failed to send email: Invalid sender');
  });
});

describe('user confirmation email and tokens', () => {
  beforeEach(() => {
    vi.stubEnv('RESEND_API_KEY', 'test-api-key');
    vi.stubEnv('RESEND_FROM_EMAIL', 'RemindMe <mail@example.com>');
    vi.stubEnv('USER_CONFIRM_SECRET', 'test-confirmation-secret');
    vi.stubEnv('APP_URL', 'https://api.remindme.test/');
    sendMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates and verifies a signed confirmation token', () => {
    const now = 1_700_000_000_000;
    const token = createUserConfirmationToken(
      { userId: 42, email: 'alice@example.com' },
      now,
    );

    expect(verifyUserConfirmationToken(token, now + 1000)).toEqual({
      userId: 42,
      email: 'alice@example.com',
    });
  });

  it('rejects tampered or expired confirmation tokens', () => {
    const now = 1_700_000_000_000;
    const token = createUserConfirmationToken(
      { userId: 42, email: 'alice@example.com' },
      now,
    );

    expect(() =>
      verifyUserConfirmationToken(`${token}tampered`, now + 1000),
    ).toThrow(InvalidConfirmationTokenError);
    expect(() =>
      verifyUserConfirmationToken(token, now + 25 * 60 * 60 * 1000),
    ).toThrow(InvalidConfirmationTokenError);
  });

  it('builds a confirmation url and sends the confirmation email via Resend', async () => {
    sendMock.mockResolvedValue({ data: { id: 'confirm-email-id' }, error: null });

    await expect(
      sendUserConfirmationEmail({ to: 'alice@example.com', userId: 7 }),
    ).resolves.toEqual({ id: 'confirm-email-id' });

    expect(sendMock).toHaveBeenCalledOnce();
    const sentPayload = sendMock.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(sentPayload.to).toBe('alice@example.com');
    expect(sentPayload.subject).toBe('Confirma tu cuenta en RemindMe');
    expect(sentPayload.html).toContain('https://api.remindme.test/users/confirm?token=');
    expect(sentPayload.text).toContain('https://api.remindme.test/users/confirm?token=');

    const match = /token=([^"&\s<]+)/.exec(sentPayload.text);
    expect(match?.[1]).toBeDefined();
    const decodedToken = decodeURIComponent(match![1]);
    expect(verifyUserConfirmationToken(decodedToken)).toEqual({
      userId: 7,
      email: 'alice@example.com',
    });
    expect(buildUserConfirmationUrl(decodedToken)).toBe(
      `https://api.remindme.test/users/confirm?token=${encodeURIComponent(decodedToken)}`,
    );
  });
});

describe('scheduled reminder emails', () => {
  beforeEach(() => {
    vi.stubEnv('RESEND_API_KEY', 'test-api-key');
    vi.stubEnv('RESEND_FROM_EMAIL', 'RemindMe <mail@example.com>');
    vi.stubEnv('FRONTEND_URL', 'https://app.remindme.test/');
    sendMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends quick reminder email with escaped content and clickable link when content is a URL', async () => {
    sendMock.mockResolvedValue({ data: { id: 'quick-1' }, error: null });

    await expect(
      sendQuickReminderEmail({
        to: 'user@example.com',
        title: 'Leer artículo <hoy>',
        content: 'https://example.com/docs?a=1&b=2',
      }),
    ).resolves.toEqual({ id: 'quick-1' });

    const sent = sendMock.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(sent.to).toBe('user@example.com');
    expect(sent.subject).toBe('Recordatorio: Leer artículo <hoy>');
    expect(sent.html).toContain('Leer artículo &lt;hoy&gt;');
    expect(sent.html).toContain('href="https://example.com/docs?a=1&amp;b=2"');
    expect(sent.text).toContain('https://example.com/docs?a=1&b=2');
  });

  it('sends collection reminder email with a link to the collection page', async () => {
    sendMock.mockResolvedValue({ data: { id: 'col-1' }, error: null });

    await expect(
      sendCollectionReminderEmail({
        to: 'owner@example.com',
        title: 'Estudio',
        description: 'Repasar parcial',
        collectionId: 12,
      }),
    ).resolves.toEqual({ id: 'col-1' });

    const expectedUrl = buildCollectionUrl(12);
    expect(expectedUrl).toBe('https://app.remindme.test/collections/12');
    const sent = sendMock.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(sent.to).toBe('owner@example.com');
    expect(sent.subject).toBe('Recordatorio de colección: Estudio');
    expect(sent.html).toContain(`href="${expectedUrl}"`);
    expect(sent.text).toContain(expectedUrl);
  });
});
