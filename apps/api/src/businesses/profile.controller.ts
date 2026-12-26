import {
  imageKindSchema,
  imageLimits,
  profileResponseSchema,
  updateProfileSchema,
  type ImageKind,
  type ProfileResponse,
  type UpdateProfileInput,
} from '@bookly/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { InvalidInputError } from '../errors/errors.filter.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { ProfileService } from './profile.service.js';

@Controller('businesses/:tenantId')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get('profile')
  @Endpoint({
    summary: 'Get the profile of the business',
    roles: ['owner', 'admin'],
    response: profileResponseSchema,
  })
  get(@Param('tenantId') tenantId: string): Promise<ProfileResponse> {
    return this.profile.get(tenantId);
  }

  @Patch('profile')
  @Endpoint({
    summary: 'Change the profile of the business',
    roles: ['owner', 'admin'],
    response: profileResponseSchema,
    hasInput: true,
    errors: ['SLUG_TAKEN', 'PRICE_TOO_HIGH', 'HAS_UPCOMING_APPOINTMENTS'],
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: updateProfileSchema }) input: UpdateProfileInput,
  ): Promise<ProfileResponse> {
    return this.profile.update({ tenantId, userId: user.id }, input);
  }

  @Put('images/:kind')
  @Endpoint({
    summary: 'Upload the logo or cover photo: a PNG or JPEG of up to 900 KB',
    roles: ['owner', 'admin'],
    response: profileResponseSchema,
    hasInput: true,
    errors: ['IMAGE_NOT_VALID'],
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  // Kept in memory. Runs after the guards, so strangers cannot upload anything.
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: imageLimits.bytes, files: 1, fields: 0 } }),
  )
  saveImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('kind', { schema: imageKindSchema }) kind: ImageKind,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ProfileResponse> {
    if (!file) throw new InvalidInputError(['file: is missing']);
    return this.profile.saveImage({ tenantId, userId: user.id }, kind, file.buffer);
  }

  @Delete('images/:kind')
  @Endpoint({
    summary: 'Remove the logo or cover photo',
    roles: ['owner', 'admin'],
    response: profileResponseSchema,
    hasInput: true,
  })
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('kind', { schema: imageKindSchema }) kind: ImageKind,
  ): Promise<ProfileResponse> {
    return this.profile.removeImage({ tenantId, userId: user.id }, kind);
  }
}
