import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { ResourceOwnershipService } from "./resource-ownership.service.js";
import { UsersController } from "./users.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [UsersController],
  providers: [ResourceOwnershipService],
})
export class UsersModule {}
