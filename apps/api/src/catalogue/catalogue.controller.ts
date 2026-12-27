import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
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
import {
  BayResponse,
  CreateProductRequest,
  CreateTankRequest,
  CreateTruckRequest,
  ProductResponse,
  TankResponse,
  TruckResponse,
  UpdateProductRequest,
  UpdateTankRequest,
  UpdateTruckRequest,
} from './catalogue.dto';
import { CatalogueService } from './catalogue.service';

@ApiTags('catalogue')
@Controller()
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  /** Everyone needs these: customers choose one when they order. */
  @Get('products')
  @SignedIn()
  @ApiOkResponse({ type: [ProductResponse] })
  products() {
    return this.catalogue.products();
  }

  @Post('products')
  @Roles('ADMIN')
  @ApiCreatedResponse({ type: ProductResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  createProduct(@CurrentUser() user: CurrentUserData, @Body() body: CreateProductRequest) {
    return this.catalogue.createProduct(user.id, body);
  }

  @Patch('products/:id')
  @Roles('ADMIN')
  @ApiOkResponse({ type: ProductResponse })
  @ApiNotFoundResponse({ description: 'Product not found' })
  updateProduct(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateProductRequest,
  ) {
    return this.catalogue.updateProduct(user.id, id, body);
  }

  @Get('tanks')
  @Roles('ADMIN', 'OPERATIONS', 'FINANCE')
  @ApiOkResponse({ type: [TankResponse] })
  tanks() {
    return this.catalogue.tanks();
  }

  @Post('tanks')
  @Roles('ADMIN')
  @ApiCreatedResponse({ type: TankResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  createTank(@CurrentUser() user: CurrentUserData, @Body() body: CreateTankRequest) {
    return this.catalogue.createTank(user.id, body);
  }

  @Patch('tanks/:id')
  @Roles('ADMIN')
  @ApiOkResponse({ type: TankResponse })
  @ApiNotFoundResponse({ description: 'Tank not found' })
  @ApiConflictResponse({ type: ApiErrorBody })
  updateTank(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTankRequest,
  ) {
    return this.catalogue.updateTank(user.id, id, body);
  }

  @Get('trucks')
  @Roles('ADMIN', 'OPERATIONS')
  @ApiOkResponse({ type: [TruckResponse] })
  trucks() {
    return this.catalogue.trucks();
  }

  @Post('trucks')
  @Roles('ADMIN')
  @ApiCreatedResponse({ type: TruckResponse })
  @ApiConflictResponse({ type: ApiErrorBody })
  createTruck(@CurrentUser() user: CurrentUserData, @Body() body: CreateTruckRequest) {
    return this.catalogue.createTruck(user.id, body);
  }

  @Patch('trucks/:id')
  @Roles('ADMIN')
  @ApiOkResponse({ type: TruckResponse })
  @ApiNotFoundResponse({ description: 'Truck not found' })
  @ApiConflictResponse({ type: ApiErrorBody })
  updateTruck(
    @CurrentUser() user: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTruckRequest,
  ) {
    return this.catalogue.updateTruck(user.id, id, body);
  }

  @Get('bays')
  @Roles('ADMIN', 'OPERATIONS')
  @ApiOkResponse({ type: [BayResponse] })
  bays() {
    return this.catalogue.bays();
  }
}
