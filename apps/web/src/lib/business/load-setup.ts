import 'server-only';
import { setupResponseSchema, type SetupResponse } from '@bookly/shared';
import { api } from '@/lib/auth/session';

export const loadSetup = (businessId: string): Promise<SetupResponse> =>
  api(`/businesses/${businessId}/setup`, { response: setupResponseSchema });
