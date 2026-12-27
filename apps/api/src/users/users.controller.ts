import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, Roles } from '../auth/access.decorators';
import { CurrentUserData } from '../auth/auth.types';
import { ApiErrorBody } from '../common/api-error';
import { CreateUserRequest, UpdateUserRequest, UserResponse } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles('ADMIN')
  @ApiOkResponse({ type: [UserResponse] })
  list(): Promise<UserResponse[]> {
    return this.users.list();
  }

  @Post()
  @Roles('ADMIN')
  @ApiCreatedResponse({ type: UserResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  create(@CurrentUser() actor: CurrentUserData, @Body() body: CreateUserRequest) {
    return this.users.create(actor.id, body);
  }

  /** Users are disabled, never deleted, because the audit log refers to them. */
  @Patch(':id')
  @Roles('ADMIN')
  @ApiOkResponse({ type: UserResponse })
  @ApiNotFoundResponse({ description: 'User not found' })
  @ApiConflictResponse({ type: ApiErrorBody })
  update(
    @CurrentUser() actor: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateUserRequest,
  ) {
    return this.users.update(actor.id, id, body);
  }
}
