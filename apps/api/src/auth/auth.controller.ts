import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiEnv } from '../config/env';
import { ApiLoginLimit, CurrentUser, Public, SignedIn } from './access.decorators';
import { DemoLoginRequest, LoginRequest } from './auth.dto';
import { AuthService } from './auth.service';
import { CurrentUserData } from './auth.types';
import { readSessionToken, SESSION_COOKIE, sessionCookieOptions } from './session-cookie';
import { SessionsService } from './sessions.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly env: ApiEnv,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Signed in. The session cookie is set.' })
  @ApiUnauthorizedResponse({ description: 'Email or password is incorrect' })
  @ApiLoginLimit()
  async login(
    @Body() body: LoginRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.setCookie(response, await this.auth.login(body.email, body.password, request.ip));
  }

  @Post('demo-login')
  @Public()
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Signed in as the demo account for the role' })
  @ApiNotFoundResponse({ description: 'Demo mode is off' })
  @ApiLoginLimit()
  async demoLogin(
    @Body() body: DemoLoginRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.setCookie(response, await this.auth.demoLogin(body.role, request.ip));
  }

  /** Public, so signing out twice or after the session expired still works. */
  @Post('logout')
  @Public()
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Signed out' })
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = readSessionToken(request);
    if (token) await this.sessions.end(token);
    // Express ignores maxAge here and expires the cookie at once.
    response.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.secure));
  }

  @Get('me')
  @SignedIn()
  @ApiOkResponse({ type: CurrentUserData })
  me(@CurrentUser() user: CurrentUserData): CurrentUserData {
    return user;
  }

  private get secure(): boolean {
    return this.env.COOKIE_SECURE === 'true';
  }

  private setCookie(response: Response, token: string): void {
    response.cookie(SESSION_COOKIE, token, sessionCookieOptions(this.secure));
  }
}
