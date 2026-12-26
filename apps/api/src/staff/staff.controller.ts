import {
  idSchema,
  imageLimits,
  moveSchema,
  ownStaffResponseSchema,
  saveStaffSchema,
  setBookableSchema,
  staffListResponseSchema,
  staffResponseSchema,
  type MoveInput,
  type OwnStaffResponse,
  type SaveStaffInput,
  type SetBookableInput,
  type StaffListResponse,
  type StaffResponse,
} from '@bookly/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { InvalidInputError } from '../errors/errors.filter.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { StaffService } from './staff.service.js';

/** The people customers can book. Who may sign in is up to the members. */
@Controller('businesses/:tenantId/staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @Endpoint({
    summary: 'List the staff with their services, including archived people',
    roles: ['owner', 'admin'],
    response: staffListResponseSchema,
  })
  async list(@Param('tenantId') tenantId: string): Promise<StaffListResponse> {
    return { staff: await this.staff.list(tenantId) };
  }

  @Get('me')
  @Endpoint({
    summary: 'Your own staff profile, or null if your login has none',
    roles: ['owner', 'admin', 'staff'],
    response: ownStaffResponseSchema,
  })
  async findOwn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<OwnStaffResponse> {
    return { staff: await this.staff.findOwn({ tenantId, userId: user.id }) };
  }

  @Post()
  @Endpoint({
    summary: 'Add someone, at the end of the list',
    roles: ['owner', 'admin'],
    status: HttpStatus.CREATED,
    response: staffResponseSchema,
    hasInput: true,
    errors: ['MEMBER_NOT_FOUND', 'LOGIN_TAKEN', 'SERVICE_NOT_FOUND'],
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: saveStaffSchema }) input: SaveStaffInput,
  ): Promise<StaffResponse> {
    return this.staff.create({ tenantId, userId: user.id }, input);
  }

  @Patch(':staffId')
  @Endpoint({
    summary: 'Change the profile, login and services of someone',
    roles: ['owner', 'admin'],
    response: staffResponseSchema,
    hasInput: true,
    errors: ['STAFF_NOT_FOUND', 'MEMBER_NOT_FOUND', 'LOGIN_TAKEN', 'SERVICE_NOT_FOUND'],
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Body({ schema: saveStaffSchema }) input: SaveStaffInput,
  ): Promise<StaffResponse> {
    return this.staff.update({ tenantId, userId: user.id }, staffId, input);
  }

  @Put(':staffId/bookable')
  @Endpoint({
    summary: 'Decide whether customers can book someone online',
    roles: ['owner', 'admin'],
    response: staffResponseSchema,
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  setBookable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Body({ schema: setBookableSchema }) { bookable }: SetBookableInput,
  ): Promise<StaffResponse> {
    return this.staff.setBookable({ tenantId, userId: user.id }, staffId, bookable);
  }

  @Put(':staffId/photo')
  @Endpoint({
    summary: 'Upload a photo: a PNG or JPEG of up to 900 KB',
    roles: ['owner', 'admin'],
    response: staffResponseSchema,
    hasInput: true,
    errors: ['STAFF_NOT_FOUND', 'IMAGE_NOT_VALID'],
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  // Kept in memory. Runs after the guards, so strangers cannot upload anything.
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: imageLimits.bytes, files: 1, fields: 0 } }),
  )
  savePhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<StaffResponse> {
    if (!file) throw new InvalidInputError(['file: is missing']);
    return this.staff.savePhoto({ tenantId, userId: user.id }, staffId, file.buffer);
  }

  @Delete(':staffId/photo')
  @Endpoint({
    summary: 'Remove the photo',
    roles: ['owner', 'admin'],
    response: staffResponseSchema,
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  removePhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
  ): Promise<StaffResponse> {
    return this.staff.removePhoto({ tenantId, userId: user.id }, staffId);
  }

  @Post(':staffId/move')
  @Endpoint({
    summary: 'Move someone up or down in the list and the calendar',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Body({ schema: moveSchema }) { direction }: MoveInput,
  ): Promise<void> {
    return this.staff.move({ tenantId, userId: user.id }, staffId, direction);
  }

  @Post(':staffId/archive')
  @Endpoint({
    summary: 'Archive someone, so that they can no longer be booked, and free their login',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
  ): Promise<void> {
    return this.staff.archive({ tenantId, userId: user.id }, staffId);
  }

  @Post(':staffId/restore')
  @Endpoint({
    summary: 'Restore someone, at the end of the list and without a login',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
  ): Promise<void> {
    return this.staff.restore({ tenantId, userId: user.id }, staffId);
  }

  @Delete(':staffId')
  @Endpoint({
    summary: 'Delete someone for good: only archived people who never had an appointment',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['STAFF_NOT_FOUND', 'STAFF_NOT_ARCHIVED', 'STAFF_HAS_APPOINTMENTS'],
  })
  delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
  ): Promise<void> {
    return this.staff.delete({ tenantId, userId: user.id }, staffId);
  }
}
