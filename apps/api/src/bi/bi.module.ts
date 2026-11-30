import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { AdminBiController } from "./admin-bi.controller.js";
import { BiService } from "./bi.service.js";

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [AdminBiController],
  providers: [BiService],
})
export class BiModule {}
