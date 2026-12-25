import type { Database } from '@bookly/db';
import {
  createService,
  createServiceCategory,
  deleteServiceCategory,
  listServices,
  moveService,
  moveServiceCategory,
  renameServiceCategory,
  setServiceActive,
  updateService,
  type Actor,
} from '@bookly/domain';
import type {
  MoveDirection,
  SaveServiceInput,
  ServiceCategoryResponse,
  ServiceListResponse,
  ServiceResponse,
} from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

/** What a business offers, and the categories it is grouped into. */
@Injectable()
export class ServicesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list(tenantId: string): Promise<ServiceListResponse> {
    return listServices(this.db, tenantId);
  }

  create(actor: Actor, input: SaveServiceInput): Promise<ServiceResponse> {
    return createService(this.db, actor, input);
  }

  update(actor: Actor, id: string, input: SaveServiceInput): Promise<ServiceResponse> {
    return updateService(this.db, actor, id, input);
  }

  move(actor: Actor, id: string, direction: MoveDirection): Promise<void> {
    return moveService(this.db, actor, id, direction);
  }

  archive(actor: Actor, id: string): Promise<void> {
    return setServiceActive(this.db, actor, id, false);
  }

  restore(actor: Actor, id: string): Promise<void> {
    return setServiceActive(this.db, actor, id, true);
  }

  createCategory(actor: Actor, name: string): Promise<ServiceCategoryResponse> {
    return createServiceCategory(this.db, actor, name);
  }

  renameCategory(actor: Actor, id: string, name: string): Promise<ServiceCategoryResponse> {
    return renameServiceCategory(this.db, actor, id, name);
  }

  moveCategory(actor: Actor, id: string, direction: MoveDirection): Promise<void> {
    return moveServiceCategory(this.db, actor, id, direction);
  }

  removeCategory(actor: Actor, id: string): Promise<void> {
    return deleteServiceCategory(this.db, actor, id);
  }
}
