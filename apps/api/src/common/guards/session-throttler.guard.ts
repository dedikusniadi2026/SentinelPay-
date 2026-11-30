import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

@Injectable()
export class SessionThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(
    request: Record<string, unknown>,
  ): Promise<string> {
    const session = request.session as
      | { userId?: string }
      | undefined;
    const ip =
      typeof request.ip === "string" ? request.ip : "unknown";

    return session?.userId ? `user:${session.userId}` : `ip:${ip}`;
  }
}
