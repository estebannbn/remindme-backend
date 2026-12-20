import {
  AuthenticationContext,
  AuthenticationGuard,
  Authenticate,
  SessionCookieProvider,
  SignInService,
} from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Ip,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  confirmUserSchema,
  loginUserSchema,
  registerUserSchema,
  type ConfirmUserDto,
  type LoginUserDto,
  type RegisterUserDto,
} from './users.schemas.js';
import { UsersService, type UserResponse } from './users.service.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderConfirmationHtml(options: {
  title: string;
  message: string;
  isError?: boolean;
}): string {
  const frontendUrl = process.env.FRONTEND_URL?.trim();
  const actionLink = frontendUrl
    ? `<p style="margin-top:24px;"><a href="${escapeHtml(frontendUrl)}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Ir a RemindMe</a></p>`
    : '';
  const accent = options.isError ? '#f87171' : '#34d399';

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(options.title)} - RemindMe</title>
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#172d5e;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;padding:16px;">
    <main style="max-width:460px;width:100%;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.15);border-radius:16px;padding:32px;text-align:center;box-shadow:0 20px 40px rgba(0,0,0,0.35);">
      <h1 style="margin:0 0 12px;font-size:24px;color:${accent};">${escapeHtml(options.title)}</h1>
      <p style="margin:0;line-height:1.5;color:#e2e8f0;">${escapeHtml(options.message)}</p>
      ${actionLink}
    </main>
  </body>
</html>`;
}

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly signInService: SignInService,
    private readonly authenticationContext: AuthenticationContext<UserResponse>,
  ) { }

  @Get('me')
  @UseGuards(AuthenticationGuard)
  @Authenticate({ providers: [SessionCookieProvider] })
  getMe(): UserResponse {
    return this.authenticationContext.requireUser();
  }

  @Get('confirm')
  async confirmRegistration(
    @Query({ schema: confirmUserSchema }) query: ConfirmUserDto,
    @Headers('accept') accept: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const wantsHtml = accept?.includes('text/html') ?? false;

    try {
      const user = await this.usersService.confirmRegistration(query.token);
      if (wantsHtml) {
        res
          .status(200)
          .type('html')
          .send(
            renderConfirmationHtml({
              title: 'Cuenta confirmada',
              message: `La cuenta ${user.email} quedó verificada. Ya puedes iniciar sesión.`,
            }),
          );
        return;
      }

      res.status(200).json(user);
    } catch (error) {
      if (wantsHtml && error instanceof HttpException) {
        res
          .status(error.getStatus())
          .type('html')
          .send(
            renderConfirmationHtml({
              title: 'No se pudo confirmar la cuenta',
              message:
                'El enlace de confirmación no es válido o ha expirado.',
              isError: true,
            }),
          );
        return;
      }
      throw error;
    }
  }

  @Post()
  register(
    @Body({ schema: registerUserSchema }) body: RegisterUserDto,
    @Ip() ip?: string,
  ): Promise<UserResponse> {
    return this.usersService.register(body, ip);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginUserSchema }) body: LoginUserDto,
  ): Promise<UserResponse> {
    const user = await this.usersService.login(body);
    await this.signInService.signIn(String(user.id), { method: 'password' });
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(): Promise<void> {
    await this.signInService.signOut();
  }
}
