import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { TransactionsModule } from "../transactions/transactions.module.js";
import { SavingsGoalsController } from "./savings-goals.controller.js";
import { SavingsGoalsService } from "./savings-goals.service.js";

@Module({
  imports: [AuthModule, TransactionsModule],
  controllers: [SavingsGoalsController],
  providers: [SavingsGoalsService],
})
export class SavingsGoalsModule {}
