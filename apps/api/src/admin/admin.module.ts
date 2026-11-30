import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { SecurityModule } from "../security/security.module.js";
import { TransactionsModule } from "../transactions/transactions.module.js";
import { AdminController } from "./admin.controller.js";
import { AdminReportsService } from "./admin-reports.service.js";
import { AdminService } from "./admin.service.js";

@Module({
  imports: [
    AuditModule,
    AuthModule,
    NotificationsModule,
    SecurityModule,
    TransactionsModule,
  ],
  controllers: [AdminController],
  providers: [AdminService, AdminReportsService],
})
export class AdminModule {}
