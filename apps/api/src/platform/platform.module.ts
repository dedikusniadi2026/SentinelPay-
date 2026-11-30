import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { EventsModule } from "../events/events.module.js";
import { InfrastructureController } from "./infrastructure.controller.js";
import { InfrastructureService } from "./infrastructure.service.js";
import { IntegrationsController } from "./integrations.controller.js";
import { JobsController } from "./jobs.controller.js";
import { JobsService } from "./jobs.service.js";
import { ProvidersService } from "./providers.service.js";

@Module({
  imports: [AuthModule, AuditModule, EventsModule],
  controllers: [
    InfrastructureController,
    JobsController,
    IntegrationsController,
  ],
  providers: [InfrastructureService, JobsService, ProvidersService],
})
export class PlatformModule {}
