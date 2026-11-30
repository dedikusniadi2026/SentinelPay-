import {Injectable, NotFoundException} from '@nestjs/common';

@Injectable()
export class ResourceOwnershipService {
    assertOwner(
        resourceOwnerId: string,
        authenticatedUserId: string,
    ): void {
        if(resourceOwnerId !== authenticatedUserId) {
            throw new NotFoundException("Resource not found");
        }
    }
}