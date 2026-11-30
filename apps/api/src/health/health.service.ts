import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../common/database/database.service.js";
import { AppRedisService } from "../common/redis/redis.service.js";

@Injectable()
export class HealthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redisService: AppRedisService,
  ) {}

  async checkDependencies() {
    const checks = {
      postgres: "error",
      redis: "error",
    };

    try {
      await this.db.query("SELECT 1");
      checks.postgres = "ok";
    } catch {
      // Reported through the checks map.
    }

    try {
      const response = await this.redisService.client.ping();
      checks.redis = response === "PONG" ? "ok" : "error";
    } catch {
      // Reported through the checks map.
    }

    const status =
      checks.postgres === "ok" && checks.redis === "ok"
        ? "ok"
        : "error";

    return {
      status,
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
