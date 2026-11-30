import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { AdminReleasesController } from "./admin-releases.controller.js";
import { ReleasesService } from "./releases.service.js";

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [AdminReleasesController],
  providers: [ReleasesService],
})
export class ReleasesModule {}
