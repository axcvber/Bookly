import type { RefObject } from 'react';
import type { ServiceCategoryResponse, ServiceResponse } from '@bookly/shared';

export interface Service extends ServiceResponse {
  /** For example "45 min · 10 min after" */
  time: string;
  /** For example "€85" */
  price: string;
  /** The price as its form shows it, such as "85.50" */
  typedPrice: string;
  /** For example "Deposit €20". Empty when everything is paid at the appointment */
  payment: string;
  /** The deposit as its form shows it. Empty without one */
  typedDeposit: string;
  /** Customers have to pay online, but the business cannot take payments. */
  isUnpayable: boolean;
  /** Who offers it, without archived people */
  staffIds: string[];
  /** There are staff, but no bookable one offers it. */
  isUnoffered: boolean;
}

export interface StaffChoice {
  id: string;
  name: string;
}

/** What the form needs to know about paying online. */
export interface PaymentSetup {
  canTakePayments: boolean;
  /** Only owners can connect Stripe. */
  isOwner: boolean;
}

export interface Category extends ServiceCategoryResponse {
  services: Service[];
}

/** What every row and block needs. */
export interface ListContext {
  businessId: string;
  /** Gets the focus when the part with the button is gone. */
  heading: RefObject<HTMLHeadingElement | null>;
  onEdit: (service: Service) => void;
  /** Tells screen readers what changed. */
  announce: (message: string) => void;
}
