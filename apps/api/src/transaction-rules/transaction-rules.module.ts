import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { TransactionRulesController } from "./transaction-rules.controller.js";
import { TransactionRulesService } from "./transaction-rules.service.js";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [TransactionRulesController],
  providers: [TransactionRulesService],
  exports: [TransactionRulesService],
})
export class TransactionRulesModule {}
