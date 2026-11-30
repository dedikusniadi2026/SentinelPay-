import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { EventsModule } from "../events/events.module.js";
import { LedgerModule } from "../ledger/ledger.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { RiskModule } from "../risk/risk.module.js";
import { TransactionRulesModule } from "../transaction-rules/transaction-rules.module.js";
import { TransactionsController } from "./transactions.controller.js";
import { TransfersController } from "./transfers.controller.js";
import { TransactionsService } from "./transactions.service.js";

@Module({
  imports: [
    AuthModule,
    LedgerModule,
    NotificationsModule,
    RiskModule,
    EventsModule,
    TransactionRulesModule,
  ],
  controllers: [TransactionsController, TransfersController],
  providers: [TransactionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
