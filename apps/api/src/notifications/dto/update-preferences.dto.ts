import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsBoolean, IsOptional } from "class-validator";

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  transferInApp?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  securityInApp?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  loginAlerts?: boolean;
}
