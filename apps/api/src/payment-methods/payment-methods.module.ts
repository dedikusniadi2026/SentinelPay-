import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { PaymentMethodsController } from "./payment-methods.controller.js";
import { PaymentMethodsService } from "./payment-methods.service.js";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [PaymentMethodsController],
  providers: [PaymentMethodsService],
})
export class PaymentMethodsModule {}
