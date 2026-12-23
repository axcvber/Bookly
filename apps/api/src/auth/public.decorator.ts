import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Opens a route to everyone. Without it, every route needs a login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
