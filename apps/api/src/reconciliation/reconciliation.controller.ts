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
  CloseReconciliationRequest,
  ReconciliationDetail,
  ReconciliationPage,
  ReconciliationsQuery,
  RecordDipRequest,
  ReplaceDipRequest,
  RunningVariance,
} from './reconciliation.dto';
import { ReconciliationService } from './reconciliation.service';

@ApiTags('reconciliation')
@Controller('reconciliations')
export class ReconciliationController {
  constructor(private readonly reconciliations: ReconciliationService) {}

  /** Newest dip first. */
  @Get()
  @Roles('ADMIN', 'OPERATIONS', 'FINANCE')
  @ApiOkResponse({ type: ReconciliationPage })
  list(@Query() query: ReconciliationsQuery) {
    return this.reconciliations.list(query);
  }

  /** Each tank's total variance over its last 10 periods. For information only. */
  @Get('running-variance')
  @Roles('ADMIN', 'OPERATIONS', 'FINANCE')
  @ApiOkResponse({ type: [RunningVariance] })
  runningVariance() {
    return this.reconciliations.runningVariance();
  }

  @Get(':id')
  @Roles('ADMIN', 'OPERATIONS', 'FINANCE')
  @ApiOkResponse({ type: ReconciliationDetail })
  @ApiNotFoundResponse({ description: 'Reconciliation not found' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.reconciliations.get(id);
  }

  /** Records a dip and closes the period. A variance within tolerance needs no approval. */
  @Post()
  @Roles('OPERATIONS')
  @ApiCreatedResponse({ type: ReconciliationDetail })
  @ApiConflictResponse({ type: ApiErrorBody })
  dip(@CurrentUser() user: CurrentUserData, @Body() body: RecordDipRequest) {
    return this.reconciliations.dip(user.id, body);
  }

  /** Approves a variance. Refused for anyone who recorded the dip. */
  @Post(':id/close')
  @Roles('ADMIN')
  @HttpCode(200)
  @ApiOkResponse({ type: ReconciliationDetail })
  @ApiConflictResponse({ type: ApiErrorBody })
  close(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CloseReconciliationRequest,
  ) {
    return this.reconciliations.close(user.id, id, body.reason);
  }

  /** Replaces a tank's latest reading. The new one always needs Admin's approval. */
  @Post(':id/replace')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: ReconciliationDetail, description: 'The new reading' })
  @ApiConflictResponse({ type: ApiErrorBody })
  replace(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReplaceDipRequest,
  ) {
    return this.reconciliations.replace(user.id, id, body);
  }
}
