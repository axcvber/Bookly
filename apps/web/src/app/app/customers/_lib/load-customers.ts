import 'server-only';
import {
  customerListResponseSchema,
  customerResponseSchema,
  type CustomerListInput,
} from '@bookly/shared';
import { notFound } from 'next/navigation';
import { ApiError } from '@/lib/api/client';
import { api } from '@/lib/auth/session';
import { toCustomerDetails, toCustomerPage } from './to-texts';
import type { CustomerDetails, CustomerPage } from './types';

export async function loadCustomers(
  businessId: string,
  input: CustomerListInput,
): Promise<CustomerPage> {
  return toCustomerPage(
    await api(`/businesses/${businessId}/customers/list`, {
      ...{ method: 'POST', body: input, response: customerListResponseSchema },
    }),
  );
}

/** Someone who was erased or belongs to another business is not found. */
export async function loadCustomer(businessId: string, id: string): Promise<CustomerDetails> {
  try {
    return toCustomerDetails(
      await api(`/businesses/${businessId}/customers/${encodeURIComponent(id)}`, {
        response: customerResponseSchema,
      }),
    );
  } catch (error) {
    // Also an ID that cannot exist.
    if (error instanceof ApiError && ['CUSTOMER_NOT_FOUND', 'INVALID_INPUT'].includes(error.code)) {
      notFound();
    }
    throw error;
  }
}
