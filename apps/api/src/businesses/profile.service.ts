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
    return this.toResponse(await updateProfile(this.db, { ...actor, now: new Date() }, input));
  }

  async saveImage(actor: Actor, kind: ImageKind, body: Uint8Array): Promise<ProfileResponse> {
    const image = checkImage(body);
    const key = newImageKey(actor.tenantId, kind, image);
    const { profile } = await this.files.replace({ key, body, type: image.type }, () =>
      setImage(this.db, actor, kind, key),
    );
    return this.toResponse(profile);
  }

  async removeImage(actor: Actor, kind: ImageKind): Promise<ProfileResponse> {
    const { profile, unusedKey } = await setImage(this.db, actor, kind, null);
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
