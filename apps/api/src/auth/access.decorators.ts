import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { userRole } from '../db/schema';
import type { AuthenticatedRequest, CurrentUserData } from './auth.types';

export type Role = (typeof userRole.enumValues)[number];
export type Access = 'public' | 'signed-in' | readonly Role[];
export const ACCESS = 'access';

/**
 * Every route must state who may call it with one of these three decorators. The guard refuses
 * any route that does not, so a forgotten decorator closes a route instead of opening it.
 */
export const Public = () => SetMetadata<string, Access>(ACCESS, 'public');

export const SignedIn = () =>
  applyDecorators(
    SetMetadata<string, Access>(ACCESS, 'signed-in'),
    ApiCookieAuth(),
    ApiUnauthorizedResponse({ description: 'Not signed in' }),
  );

export const Roles = (...roles: [Role, ...Role[]]) =>
  applyDecorators(
    SetMetadata<string, Access>(ACCESS, roles),
    ApiCookieAuth(),
    ApiUnauthorizedResponse({ description: 'Not signed in' }),
    ApiForbiddenResponse({ description: `Allowed roles: ${roles.join(', ')}` }),
  );

export const ApiLoginLimit = () =>
  ApiTooManyRequestsResponse({
    description: 'Too many sign-in attempts for this email or address',
  });

/** The signed-in user. Only use it on routes that are not public. */
export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): CurrentUserData => {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) throw new Error('@CurrentUser() was used on a public route');
    return user;
  },
);
