import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { SecurityModule } from "../security/security.module.js";
import { AdminRiskController } from "./admin-risk.controller.js";
import { RiskController } from "./risk.controller.js";
import { RiskService } from "./risk.service.js";

@Module({
  imports: [AuditModule, NotificationsModule, SecurityModule],
  controllers: [RiskController, AdminRiskController],
  providers: [RiskService],
  exports: [RiskService],
})
export class RiskModule {}
