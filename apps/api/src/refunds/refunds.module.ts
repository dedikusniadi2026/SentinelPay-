import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { EventsModule } from "../events/events.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { TransactionsModule } from "../transactions/transactions.module.js";
import { AdminRefundsController } from "./admin-refunds.controller.js";
import { RefundsController } from "./refunds.controller.js";
import { RefundsService } from "./refunds.service.js";

@Module({
  imports: [
    AuditModule,
    AuthModule,
    EventsModule,
    NotificationsModule,
    TransactionsModule,
  ],
  controllers: [RefundsController, AdminRefundsController],
  providers: [RefundsService],
})
export class RefundsModule {}
