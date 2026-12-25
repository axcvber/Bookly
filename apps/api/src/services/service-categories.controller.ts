import {
  idSchema,
  moveSchema,
  saveServiceCategorySchema,
  serviceCategoryResponseSchema,
  type MoveInput,
  type SaveServiceCategoryInput,
  type ServiceCategoryResponse,
} from '@bookly/shared';
import { Body, Controller, Delete, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { ServicesService } from './services.service.js';

@Controller('businesses/:tenantId/service-categories')
export class ServiceCategoriesController {
  constructor(private readonly services: ServicesService) {}

  @Post()
  @Endpoint({
    summary: 'Add a category for services, after the others',
    roles: ['owner', 'admin'],
    status: HttpStatus.CREATED,
    response: serviceCategoryResponseSchema,
    hasInput: true,
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: saveServiceCategorySchema }) { name }: SaveServiceCategoryInput,
  ): Promise<ServiceCategoryResponse> {
    return this.services.createCategory({ tenantId, userId: user.id }, name);
  }

  @Patch(':categoryId')
  @Endpoint({
    summary: 'Rename a category',
    roles: ['owner', 'admin'],
    response: serviceCategoryResponseSchema,
    hasInput: true,
    errors: ['CATEGORY_NOT_FOUND'],
  })
  rename(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('categoryId', { schema: idSchema }) categoryId: string,
    @Body({ schema: saveServiceCategorySchema }) { name }: SaveServiceCategoryInput,
  ): Promise<ServiceCategoryResponse> {
    return this.services.renameCategory({ tenantId, userId: user.id }, categoryId, name);
  }

  @Post(':categoryId/move')
  @Endpoint({
    summary: 'Move a category up or down',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['CATEGORY_NOT_FOUND'],
  })
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('categoryId', { schema: idSchema }) categoryId: string,
    @Body({ schema: moveSchema }) { direction }: MoveInput,
  ): Promise<void> {
    return this.services.moveCategory({ tenantId, userId: user.id }, categoryId, direction);
  }

  @Delete(':categoryId')
  @Endpoint({
    summary: 'Delete a category. Its services stay, without a category',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['CATEGORY_NOT_FOUND'],
  })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('categoryId', { schema: idSchema }) categoryId: string,
  ): Promise<void> {
    return this.services.removeCategory({ tenantId, userId: user.id }, categoryId);
  }
}
