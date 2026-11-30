import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { OperationsController } from "./operations.controller.js";
import { OperationsService } from "./operations.service.js";
import { SettingsService } from "./settings.service.js";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [OperationsController],
  providers: [SettingsService, OperationsService],
})
export class OperationsModule {}
