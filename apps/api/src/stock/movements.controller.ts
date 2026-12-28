import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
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
  CorrectReceiptRequest,
  MovementPage,
  MovementResponse,
  MovementsQuery,
  RecordAdjustmentRequest,
  RecordReceiptRequest,
} from './movements.dto';
import { MovementsService } from './movements.service';

@ApiTags('stock')
@Controller('stock')
export class MovementsController {
  constructor(private readonly movements: MovementsService) {}

  /** The ledger, newest first. */
  @Get('movements')
  @Roles('ADMIN', 'OPERATIONS', 'FINANCE')
  @ApiOkResponse({ type: MovementPage })
  list(@Query() query: MovementsQuery) {
    return this.movements.list(query);
  }

  /** A delivery that happened before the latest dip is saved with an equal and opposite offset. */
  @Post('receipts')
  @Roles('OPERATIONS')
  @ApiCreatedResponse({ type: [MovementResponse], description: 'Every movement written' })
  @ApiConflictResponse({ type: ApiErrorBody })
  recordReceipt(@CurrentUser() user: CurrentUserData, @Body() body: RecordReceiptRequest) {
    return this.movements.recordReceipt(user.id, body);
  }

  /** Adds a reversal and the right figure. The wrong receipt stays as it was. */
  @Post('receipts/:id/correct')
  @Roles('ADMIN')
  @HttpCode(200)
  @ApiOkResponse({ type: [MovementResponse], description: 'Every movement written' })
  @ApiNotFoundResponse({ description: 'Receipt not found' })
  @ApiConflictResponse({ type: ApiErrorBody })
  correctReceipt(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CorrectReceiptRequest,
  ) {
    return this.movements.correctReceipt(user.id, id, body);
  }

  /** Refused for anything before the latest dip, which has already measured it. */
  @Post('adjustments')
  @Roles('ADMIN')
  @ApiCreatedResponse({ type: MovementResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  recordAdjustment(@CurrentUser() user: CurrentUserData, @Body() body: RecordAdjustmentRequest) {
    return this.movements.recordAdjustment(user.id, body);
  }
}
