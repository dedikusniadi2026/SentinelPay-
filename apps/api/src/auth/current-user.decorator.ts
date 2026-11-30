import {
    createParamDecorator,
    ExecutionContext,
    UnauthorizedException
} from '@nestjs/common';

import type { AuthenticatedRequest } from './authenticated-request.js';

export const CurrentUser = createParamDecorator(
    (_data: unknown, context: ExecutionContext) => {
        const request = context
       .switchToHttp()
       .getRequest<AuthenticatedRequest>();
       
       if(!request.user) {
        throw new UnauthorizedException("Authentication user not found");        
       }
       return request.user;
    },
);