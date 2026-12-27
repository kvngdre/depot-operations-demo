import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, Roles, SignedIn } from '../auth/access.decorators';
import { CurrentUserData } from '../auth/auth.types';
import { ApiErrorBody } from '../common/api-error';
import { OrderDetail, OrderPage, OrdersQuery, PlaceOrderRequest } from './orders.dto';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Customers get only their own company's orders. */
  @Get()
  @SignedIn()
  @ApiOkResponse({ type: OrderPage })
  list(@CurrentUser() user: CurrentUserData, @Query() query: OrdersQuery) {
    return this.orders.list(user, query);
  }

  @Get(':id')
  @SignedIn()
  @ApiOkResponse({ type: OrderDetail })
  @ApiNotFoundResponse({ description: 'No such order, or it belongs to another customer' })
  get(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(user, id);
  }

  @Post()
  @Roles('CUSTOMER')
  @ApiCreatedResponse({ type: OrderDetail })
  @ApiConflictResponse({ type: ApiErrorBody })
  place(@CurrentUser() user: CurrentUserData, @Body() body: PlaceOrderRequest) {
    return this.orders.place(user, body);
  }

  @Post(':id/confirm-payment')
  @Roles('FINANCE')
  @HttpCode(200)
  @ApiOkResponse({ type: OrderDetail })
  @ApiConflictResponse({ type: ApiErrorBody })
  confirmPayment(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirmPayment(user, id);
  }

  @Post(':id/approve')
  @Roles('OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: OrderDetail })
  @ApiConflictResponse({ type: ApiErrorBody })
  approve(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.approve(user, id);
  }

  @Post(':id/cancel')
  @Roles('CUSTOMER', 'OPERATIONS')
  @HttpCode(200)
  @ApiOkResponse({ type: OrderDetail })
  @ApiNotFoundResponse({ description: 'No such order, or it belongs to another customer' })
  @ApiConflictResponse({ type: ApiErrorBody })
  cancel(@CurrentUser() user: CurrentUserData, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(user, id);
  }
}
