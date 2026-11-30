import { Global, Module } from "@nestjs/common";
import { AppRedisService } from "./redis.service.js";

@Global()
@Module({
  providers: [AppRedisService],
  exports: [AppRedisService],
})
export class AppRedisModule {}
