/** The stable codes that clients can switch on. */
export type DomainErrorCode =
  | 'BUSINESS_NOT_FOUND'
  | 'ROLE_NOT_ALLOWED'
  | 'MEMBER_NOT_FOUND'
  | 'LAST_OWNER'
  | 'INVITATION_NOT_FOUND'
  | 'INVITATION_WRONG_EMAIL'
  | 'INVITATION_EXPIRED'
  | 'INVITATION_USED'
  | 'ALREADY_MEMBER'
  | 'SLUG_TAKEN'
  | 'IMAGE_NOT_VALID';

/** A rule was broken. The message is safe to show to the user. */
export class DomainError extends Error {
  override name = 'DomainError';

  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
  }
}
