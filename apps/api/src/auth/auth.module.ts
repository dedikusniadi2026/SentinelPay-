import { Global, Module } from "@nestjs/common";
import { MailModule } from "../mail/mail.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { SecurityModule } from "../security/security.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { CsrfGuard } from "./csrf.guard.js";
import { PermissionsGuard } from "./permissions.guard.js";
import { RolesGuard } from "./roles.guard.js";

@Global()
@Module({
  imports: [SecurityModule, NotificationsModule, MailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthGuard,
    CsrfGuard,
    RolesGuard,
    PermissionsGuard,
  ],
  exports: [
    AuthService,
    AuthGuard,
    CsrfGuard,
    RolesGuard,
    PermissionsGuard,
    SecurityModule,
  ],
})
export class AuthModule {}
