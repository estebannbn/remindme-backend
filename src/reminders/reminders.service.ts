import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AuthenticationContext } from '@nestjs/authentication';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TurnstileService } from '../turnstile/turnstile.service.js';
import type { UserResponse } from '../users/users.service.js';
import type { QuickReminderDto, StandardReminderDto } from './reminders.schemas.js';

export interface PageTitleResponse {
  title: string | null;
}

const MAX_PAGE_TITLE_LENGTH = 100;
const MAX_HTML_BYTES = 64 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 4000;

function isPrivateIpv4(ip: string): boolean {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) {
    return true;
  }
  const [a, b] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    return isPrivateIpv4(normalized.slice(7));
  }
  const version = isIP(normalized);
  if (version === 4) {
    return isPrivateIpv4(normalized);
  }
  if (version === 6) {
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    );
  }
  return true;
}

function decodeHtmlEntities(input: string): string {
  const namedEntities: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  return input.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return namedEntities[lower] ?? match;
  });
}

function extractTitleFromHtml(html: string): string | null {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match?.[1]) return null;

  const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  return cleaned.length <= MAX_PAGE_TITLE_LENGTH
    ? cleaned
    : cleaned.slice(0, MAX_PAGE_TITLE_LENGTH).trimEnd();
}

export interface QuickReminderResponse {
  id: number;
  title: string;
  content: string;
  scheduledAt: Date | null;
  quickReminderEmail: string | null;
  quickReminderConfirm: boolean;
  createdAt: Date;
}

export interface StandardReminderResponse {
  id: number;
  title: string;
  content: string;
  collectionId: number | null;
  createdAt: Date;
}

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authenticationContext: AuthenticationContext<UserResponse>,
    private readonly turnstileService: TurnstileService,
  ) {}

  async getPageTitle(rawUrl: string): Promise<PageTitleResponse> {
    let currentUrl = await this.validatePublicHttpUrl(rawUrl);
    if (!currentUrl) {
      return { title: null };
    }

    try {
      for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
        const response = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            Accept: 'text/html,application/xhtml+xml',
            'User-Agent': 'RemindMeBot/1.0',
          },
        });

        if (response.status >= 300 && response.status < 400) {
          await response.body?.cancel();
          const location = response.headers.get('location');
          if (!location || redirects === MAX_REDIRECTS) {
            return { title: null };
          }
          const resolved = new URL(location, currentUrl).toString();
          const nextUrl = await this.validatePublicHttpUrl(resolved);
          if (!nextUrl) {
            return { title: null };
          }
          currentUrl = nextUrl;
          continue;
        }

        const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
        if (
          !response.ok ||
          (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml'))
        ) {
          await response.body?.cancel();
          return { title: null };
        }

        const html = await this.readHtmlHead(response);
        return { title: extractTitleFromHtml(html) };
      }
      return { title: null };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      return { title: null };
    }
  }

  private async validatePublicHttpUrl(rawUrl: string): Promise<URL | null> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new BadRequestException('Invalid URL');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('URL must use http or https protocol');
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      throw new BadRequestException('URL host is not allowed');
    }

    if (isIP(hostname) !== 0) {
      if (isPrivateOrReservedIp(hostname)) {
        throw new BadRequestException('URL host is not allowed');
      }
      return parsed;
    }

    let records: { address: string }[];
    try {
      records = await lookup(hostname, { all: true });
    } catch {
      return null;
    }

    if (records.length === 0 || records.some((record) => isPrivateOrReservedIp(record.address))) {
      throw new BadRequestException('URL host is not allowed');
    }

    return parsed;
  }

  private async readHtmlHead(response: Response): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) {
      return response.text();
    }

    const decoder = new TextDecoder();
    let html = '';
    let totalBytes = 0;

    try {
      while (totalBytes < MAX_HTML_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (/<\/title>/i.test(html) || /<\/head>/i.test(html)) {
          break;
        }
      }
      html += decoder.decode();
    } finally {
      await reader.cancel().catch(() => undefined);
    }

    return html;
  }

  getRemindersByCollectionId(collectionId: number): Promise<(StandardReminderResponse)[]> {
    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'collectionId',
        'createdAt',
      )
      .where({ collectionId })
      .all()
      .toArray();
  }

  getRemindersByEmail(): Promise<QuickReminderResponse[]> {
    const { email } = this.authenticationContext.requireUser();

    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'scheduledAt',
        'quickReminderEmail',
        'quickReminderConfirm',
        'createdAt',
      )
      .where({ quickReminderEmail: email })
      .all()
      .toArray();
  }

  async createQuickReminder(
    dto: QuickReminderDto,
    remoteIp?: string,
  ): Promise<QuickReminderResponse> {
    const sessionUser = this.authenticationContext.user;
    if (!sessionUser) {
      if (!dto.turnstileToken) {
        throw this.turnstileService.createVerificationFailedException(
          'Turnstile verification token is required',
        );
      }
      await this.turnstileService.verifyToken(dto.turnstileToken, {
        remoteIp,
        expectedAction: 'quick_reminder',
      });
    }

    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'scheduledAt',
        'quickReminderEmail',
        'quickReminderConfirm',
        'createdAt',
      )
      .create({
        title: dto.title,
        content: dto.content,
        scheduledAt: new Date(dto.scheduledAt),
        quickReminderEmail: sessionUser ? sessionUser.email : dto.quickReminderEmail,
      });
  }

  async createStandardReminder(
    collectionId: number,
    dto: StandardReminderDto,
  ): Promise<StandardReminderResponse> {
    const { id: userId } = this.authenticationContext.requireUser();
    const collection = await this.prisma.orm.public.Collection
      .select('id')
      .where({ id: collectionId, userId })
      .first();

    if (!collection) {
      throw new NotFoundException(`Collection with id ${collectionId} not found`);
    }

    return this.prisma.orm.public.Reminder
      .select(
        'id',
        'title',
        'content',
        'collectionId',
        'createdAt',
      )
      .create({
        title: dto.title,
        content: dto.content,
        collectionId,
      });
  }

  async deleteReminder(id: number): Promise<void> {
    const deleted = await this.prisma.orm.public.Reminder
      .where({ id })
      .delete();

    if (deleted === null) {
      throw new NotFoundException(`Reminder with id ${id} not found`);
    }
  }
}
