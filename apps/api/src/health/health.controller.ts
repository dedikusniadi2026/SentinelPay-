import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { HealthService } from "./health.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get("live")
  live() {
    return {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
  }

  @Get("ready")
  async ready() {
    const result = await this.healthService.checkDependencies();

    if (result.status !== "ok") {
      throw new ServiceUnavailableException(result);
    }

    return result;
  }
}