import type { Database } from '@bookly/db';
import {
  checkImage,
  createStaff,
  deleteStaff,
  findOwnStaff,
  listStaff,
  moveStaff,
  newImageKey,
  setStaffActive,
  setStaffBookable,
  setStaffPhoto,
  updateStaff,
  type Actor,
  type Staff,
} from '@bookly/domain';
import type { MoveDirection, SaveStaffInput, StaffResponse } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';
import { FilesService } from '../files/files.service.js';

@Injectable()
export class StaffService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly files: FilesService,
  ) {}

  async list(tenantId: string): Promise<StaffResponse[]> {
    return (await listStaff(this.db, tenantId)).map((staff) => this.toResponse(staff));
  }

  async findOwn(actor: Actor): Promise<StaffResponse | null> {
    const staff = await findOwnStaff(this.db, actor);
    return staff && this.toResponse(staff);
  }

  async create(actor: Actor, input: SaveStaffInput): Promise<StaffResponse> {
    return this.toResponse(await createStaff(this.db, actor, input));
  }

  async update(actor: Actor, id: string, input: SaveStaffInput): Promise<StaffResponse> {
    return this.toResponse(await updateStaff(this.db, actor, id, input));
  }

  async setBookable(actor: Actor, id: string, bookable: boolean): Promise<StaffResponse> {
    return this.toResponse(await setStaffBookable(this.db, actor, id, bookable));
  }

  async savePhoto(actor: Actor, id: string, body: Uint8Array): Promise<StaffResponse> {
    const image = checkImage(body);
    const key = newImageKey(actor.tenantId, 'staff', image);
    const { staff } = await this.files.replace({ key, body, type: image.type }, () =>
      setStaffPhoto(this.db, actor, id, key),
    );
    return this.toResponse(staff);
  }

  async removePhoto(actor: Actor, id: string): Promise<StaffResponse> {
    const { staff, unusedKey } = await setStaffPhoto(this.db, actor, id, null);
    if (unusedKey) await this.files.remove(unusedKey);
    return this.toResponse(staff);
  }

  move(actor: Actor, id: string, direction: MoveDirection): Promise<void> {
    return moveStaff(this.db, actor, id, direction);
  }

  archive(actor: Actor, id: string): Promise<void> {
    return setStaffActive(this.db, actor, id, false);
  }

  restore(actor: Actor, id: string): Promise<void> {
    return setStaffActive(this.db, actor, id, true);
  }

  async delete(actor: Actor, id: string): Promise<void> {
    const { unusedKey } = await deleteStaff(this.db, actor, id);
    if (unusedKey) await this.files.remove(unusedKey);
  }

  private toResponse({ photoKey, ...staff }: Staff): StaffResponse {
    return { ...staff, photoUrl: this.files.urlOf(photoKey) };
  }
}
