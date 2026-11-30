import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export const PROVIDER_KINDS = ["BANK", "EWALLET", "CARD", "AGGREGATOR"] as const;
export const PROVIDER_ENVIRONMENTS = ["SANDBOX", "PRODUCTION"] as const;
export const PROVIDER_STATUSES = [
  "NOT_CONFIGURED",
  "ACTIVE",
  "DEGRADED",
  "DISABLED",
] as const;

const ENV_REFERENCE_PATTERN = /^(?:PROVIDER|INTEGRATION)_[A-Z0-9_]{2,70}$/;
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,39}$/;

export class CreateProviderDto {
  @ApiProperty({ description: "Uppercase provider code" })
  @Matches(CODE_PATTERN, {
    message: "code must be uppercase letters, digits and underscores",
  })
  code!: string;

  @ApiProperty()
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiProperty({ enum: PROVIDER_KINDS })
  @IsIn(PROVIDER_KINDS)
  kind!: (typeof PROVIDER_KINDS)[number];

  @ApiProperty({ enum: PROVIDER_ENVIRONMENTS })
  @IsIn(PROVIDER_ENVIRONMENTS)
  environment!: (typeof PROVIDER_ENVIRONMENTS)[number];

  @ApiPropertyOptional({
    description:
      "Environment variable name (PROVIDER_* or INTEGRATION_*) that holds the credential. Values are never persisted.",
  })
  @IsOptional()
  @Matches(ENV_REFERENCE_PATTERN, {
    message: "credentialReference must be an environment variable name",
  })
  credentialReference?: string;

  @ApiPropertyOptional({ description: "Webhook path, e.g. /webhooks/provider" })
  @IsOptional()
  @IsString()
  @Matches(/^\/[A-Za-z0-9/_-]{1,199}$/, {
    message: "webhookPath must start with /",
  })
  webhookPath?: string;
}

export class UpdateProviderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional({ enum: PROVIDER_ENVIRONMENTS })
  @IsOptional()
  @IsIn(PROVIDER_ENVIRONMENTS)
  environment?: (typeof PROVIDER_ENVIRONMENTS)[number];

  @ApiPropertyOptional({ enum: PROVIDER_STATUSES })
  @IsOptional()
  @IsIn(PROVIDER_STATUSES)
  status?: (typeof PROVIDER_STATUSES)[number];

  @ApiPropertyOptional({
    description: "Environment variable name; passing an empty string clears it",
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  credentialReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^$|^\/[A-Za-z0-9/_-]{1,199}$/, {
    message: "webhookPath must start with /",
  })
  webhookPath?: string;
}

export class ProviderEventQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ApiPropertyOptional({ enum: ["RECEIVED", "PROCESSED", "IGNORED", "FAILED"] })
  @IsOptional()
  @IsIn(["RECEIVED", "PROCESSED", "IGNORED", "FAILED"])
  status?: "RECEIVED" | "PROCESSED" | "IGNORED" | "FAILED";
}
