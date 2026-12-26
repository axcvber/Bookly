import type { Database } from '@bookly/db';
import { cancelByToken, findTimesToMove, getManagedAppointment, moveByToken } from '@bookly/domain';
import type {
  AvailabilityResponse,
  ManageResponse,
  MoveAppointmentInput,
  MoveAvailabilityInput,
} from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';
import { FilesService } from '../files/files.service.js';

@Injectable()
export class ManageService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly files: FilesService,
  ) {}

  async get(token: string): Promise<ManageResponse> {
    const { staff, staffChoices, business, ...appointment } = await getManagedAppointment(
      this.db,
      token,
      new Date(),
    );
    const { logoKey, coverKey, ...details } = business;
    return {
      ...appointment,
      staff: this.withPhoto(staff),
      staffChoices: staffChoices.map((person) => this.withPhoto(person)),
      business: {
        ...details,
        logoUrl: this.files.urlOf(logoKey),
        coverUrl: this.files.urlOf(coverKey),
      },
    };
  }

  findTimes(token: string, query: MoveAvailabilityInput): Promise<AvailabilityResponse> {
    return findTimesToMove(this.db, token, query, new Date());
  }

  cancel(token: string): Promise<void> {
    return cancelByToken(this.db, token, new Date());
  }

  move(token: string, input: MoveAppointmentInput): Promise<void> {
    return moveByToken(this.db, token, input, new Date());
  }

  private withPhoto<T extends { photoKey: string | null }>({ photoKey, ...person }: T) {
    return { ...person, photoUrl: this.files.urlOf(photoKey) };
  }
}
