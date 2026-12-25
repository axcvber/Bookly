import type { RefObject } from 'react';
import type { ServiceCategoryResponse, ServiceResponse } from '@bookly/shared';

export interface Service extends ServiceResponse {
  /** For example "45 min · 10 min after" */
  time: string;
  /** For example "€85" */
  price: string;
  /** The price as its form shows it, such as "85.50" */
  typedPrice: string;
  /** Who offers it, without archived people */
  staffIds: string[];
  /** There are staff, but no bookable one offers it. */
  isUnoffered: boolean;
}

export interface StaffChoice {
  id: string;
  name: string;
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
