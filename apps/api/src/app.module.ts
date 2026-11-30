import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { ThrottlerModule } from "@nestjs/throttler";
import { RedisModule, RedisToken } from "@nestjs-redis/client";
import { RedisThrottlerStorage } from "@nestjs-redis/throttler-storage";

import { AdminModule } from "./admin/admin.module.js";
import { AuditModule } from "./audit/audit.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { BiModule } from "./bi/bi.module.js";
import { DatabaseModule } from "./common/database/database.module.js";
import { SessionThrottlerGuard } from "./common/guards/session-throttler.guard.js";
import { AppRedisModule } from "./common/redis/redis.module.js";
import { EventsModule } from "./events/events.module.js";
import { GovernanceModule } from "./governance/governance.module.js";
import { HealthModule } from "./health/health.module.js";
import { InsightsModule } from "./insights/insights.module.js";
import { LedgerModule } from "./ledger/ledger.module.js";
import { OperationsModule } from "./operations/operations.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";
import { PaymentMethodsModule } from "./payment-methods/payment-methods.module.js";
import { PlatformModule } from "./platform/platform.module.js";
import { PrivacyModule } from "./privacy/privacy.module.js";
import { RiskModule } from "./risk/risk.module.js";
import { SecurityModule } from "./security/security.module.js";
import { SettlementsModule } from "./settlements/settlements.module.js";
import { RefundsModule } from "./refunds/refunds.module.js";
import { ReleasesModule } from "./releases/releases.module.js";
import { SavingsGoalsModule } from "./savings-goals/savings-goals.module.js";
import { SupportModule } from "./support/support.module.js";
import { TransactionRulesModule } from "./transaction-rules/transaction-rules.module.js";
import { TransactionsModule } from "./transactions/transactions.module.js";
import { TransferTemplatesModule } from "./transfer-templates/transfer-templates.module.js";
import { UsersModule } from "./users/users.module.js";
import { WalletsModule } from "./wallets/wallets.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: "../../.env",
      cache: true,
    }),

    ThrottlerModule.forRootAsync({
      imports: [
        RedisModule.forRootAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            options: {
              url: config.getOrThrow<string>("REDIS_URL"),
            },
          }),
        }),
      ],
      inject: [RedisToken()],
      useFactory: (redis) => ({
        throttlers: [
          {
            name: "default",
            ttl: 60000,
            limit: Number(process.env.THROTTLE_DEFAULT_LIMIT ?? "30"),
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),

    DatabaseModule,
    AppRedisModule,
    AuthModule,
    UsersModule,
    HealthModule,
    WalletsModule,
    LedgerModule,
    TransactionsModule,
    TransactionRulesModule,
    NotificationsModule,
    PaymentMethodsModule,
    AuditModule,
    SecurityModule,
    RiskModule,
    SupportModule,
    RefundsModule,
    SavingsGoalsModule,
    TransferTemplatesModule,
    InsightsModule,
    OperationsModule,
    PrivacyModule,
    EventsModule,
    AdminModule,
    SettlementsModule,
    PlatformModule,
    BiModule,
    GovernanceModule,
    ReleasesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: SessionThrottlerGuard,
    },
  ],
})
export class AppModule {}
