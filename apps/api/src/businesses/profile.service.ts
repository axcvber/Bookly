import type { Database } from '@bookly/db';
import {
  checkImage,
  getProfile,
  newImageKey,
  setImage,
  updateProfile,
  type Actor,
  type Profile,
} from '@bookly/domain';
import type { ImageKind, ProfileResponse, UpdateProfileInput } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';
import { FilesService } from '../files/files.service.js';

@Injectable()
export class ProfileService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly files: FilesService,
  ) {}

  async get(tenantId: string): Promise<ProfileResponse> {
    return this.toResponse(await getProfile(this.db, tenantId));
  }

  async update(actor: Actor, input: UpdateProfileInput): Promise<ProfileResponse> {
    return this.toResponse(await updateProfile(this.db, actor, input));
  }

  /**
   * First the file, then the database, never both at once. Whatever fails, the
   * profile never shows an image that does not exist.
   */
  async saveImage(actor: Actor, kind: ImageKind, bytes: Uint8Array): Promise<ProfileResponse> {
    const image = checkImage(bytes);
    const key = newImageKey(actor.tenantId, kind, image);
    await this.files.save(key, bytes, image.type);
    try {
      return await this.setImage(actor, kind, key);
    } catch (error) {
      await this.files.remove(key);
      throw error;
    }
  }

  removeImage(actor: Actor, kind: ImageKind): Promise<ProfileResponse> {
    return this.setImage(actor, kind, null);
  }

  private async setImage(actor: Actor, kind: ImageKind, key: string | null) {
    const { profile, unusedKey } = await setImage(this.db, actor, kind, key);
    if (unusedKey) await this.files.remove(unusedKey);
    return this.toResponse(profile);
  }

  private toResponse({ logoKey, coverKey, ...profile }: Profile): ProfileResponse {
    return {
      ...profile,
      logoUrl: this.files.urlOf(logoKey),
      coverUrl: this.files.urlOf(coverKey),
    };
  }
}
