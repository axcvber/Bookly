import type { Database } from '@bookly/db';
import { createBusiness, listBusinesses, type Business } from '@bookly/domain';
import type { BusinessResponse, CreateBusinessInput } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.constants.js';
import { FilesService } from '../files/files.service.js';

@Injectable()
export class BusinessesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly files: FilesService,
  ) {}

  async create(user: AuthenticatedUser, input: CreateBusinessInput): Promise<BusinessResponse> {
    return this.toResponse(await createBusiness(this.db, user, input));
  }

  async listFor(user: AuthenticatedUser): Promise<BusinessResponse[]> {
    const businesses = await listBusinesses(this.db, user.id);
    return businesses.map((business) => this.toResponse(business));
  }

  private toResponse({ logoKey, ...business }: Business): BusinessResponse {
    return { ...business, logoUrl: this.files.urlOf(logoKey) };
  }
}
