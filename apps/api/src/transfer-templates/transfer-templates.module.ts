import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { TransferTemplatesController } from "./transfer-templates.controller.js";
import { TransferTemplatesService } from "./transfer-templates.service.js";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [TransferTemplatesController],
  providers: [TransferTemplatesService],
})
export class TransferTemplatesModule {}
