import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ACCESS, type Access } from './access.decorators';
import type { AuthenticatedRequest } from './auth.types';
import { readSessionToken } from './session-cookie';
import { SessionsService } from './sessions.service';

/** Runs before every route in the API. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.get<Access | undefined>(ACCESS, context.getHandler());
    if (access === 'public') return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readSessionToken(request);
    const user = token ? await this.sessions.findUser(token) : undefined;
    if (!user) throw new UnauthorizedException('Sign in to continue');
    request.user = user;

    if (access === 'signed-in') return true;
    // A route with no access decorator also ends here, and is refused.
    if (!access?.includes(user.role)) {
      throw new ForbiddenException('Your role does not allow this');
    }
    return true;
  }
}
