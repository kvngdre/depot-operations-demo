import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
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
import {
  RecordLoadingRequest,
  ScheduleVisitRequest,
  VisitResponse,
  VisitsQuery,
} from './visits.dto';
import { VisitsService } from './visits.service';

@ApiTags('visits')
@Controller('visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @Get()
  @Roles('ADMIN', 'OPERATIONS')
  @ApiOkResponse({ type: [VisitResponse] })
  list(@Query() query: VisitsQuery) {
    return this.visits.list(query);
  }

  /** Assigns a truck, bay, tank and slot to an approved order. */
  @Post()
  @Roles('OPERATIONS')
  @ApiCreatedResponse({ type: VisitResponse })
  @ApiNotFoundResponse({ description: 'Order not found' })
  @ApiConflictResponse({ type: ApiErrorBody })
  schedule(@CurrentUser() user: CurrentUserData, @Body() body: ScheduleVisitRequest) {
    return this.visits.schedule(user.id, body);
  }

  @Post(':id/arrive')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: VisitResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  arrive(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.visits.arrive(user.id, id);
  }

  /** Occupies the bay and reserves the stock. */
  @Post(':id/start-loading')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: VisitResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  startLoading(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.visits.startLoading(user.id, id);
  }

  /** Reduces the tank's book stock. */
  @Post(':id/record-loading')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: VisitResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  recordLoading(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RecordLoadingRequest,
  ) {
    return this.visits.recordLoading(user.id, id, body.loadedLitres);
  }

  /** Frees the bay and fulfils the order. */
  @Post(':id/dispatch')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: VisitResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  dispatch(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.visits.dispatch(user.id, id);
  }

  /** The order goes back to APPROVED. Refused once loading has begun. */
  @Post(':id/cancel')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: VisitResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  cancel(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.visits.cancel(user.id, id);
  }
}
