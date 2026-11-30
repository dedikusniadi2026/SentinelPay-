import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { AdminGovernanceController } from "./admin-governance.controller.js";
import { GovernanceService } from "./governance.service.js";

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [AdminGovernanceController],
  providers: [GovernanceService],
})
export class GovernanceModule {}
