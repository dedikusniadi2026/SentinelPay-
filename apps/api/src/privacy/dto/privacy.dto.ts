import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const CONSENT_TYPES = [
  "TERMS_OF_SERVICE",
  "PRIVACY_POLICY",
  "MARKETING",
  "ANALYTICS",
  "DATA_SHARING",
] as const;

export const PRIVACY_REQUEST_TYPES = ["EXPORT", "ERASURE"] as const;

export const PRIVACY_REQUEST_STATUSES = [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;

export const RETENTION_CATEGORIES = [
  "NOTIFICATIONS",
  "SESSION_TOKENS",
  "OUTBOX_EVENTS",
  "WEBHOOK_DELIVERIES",
  "SECURITY_EVENTS",
  "AUDIT_LOGS",
  "RISK_ASSESSMENTS",
  "PRIVACY_REQUESTS",
] as const;

export type ConsentType = (typeof CONSENT_TYPES)[number];
export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];
export type PrivacyRequestStatus =
  (typeof PRIVACY_REQUEST_STATUSES)[number];
export type RetentionCategory = (typeof RETENTION_CATEGORIES)[number];

export class RecordConsentDto {
  @ApiProperty({ enum: CONSENT_TYPES })
  @IsIn(CONSENT_TYPES)
  consentType!: ConsentType;

  @ApiProperty({ example: "2026-11" })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  documentVersion!: string;

  @ApiProperty()
  @IsBoolean()
  granted!: boolean;
}

export class ErasureRequestDto {
  @ApiProperty({ minLength: 10, maxLength: 500 })
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

export class PrivacyRequestQueryDto {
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

  @ApiPropertyOptional({ enum: PRIVACY_REQUEST_STATUSES })
  @IsOptional()
  @IsIn(PRIVACY_REQUEST_STATUSES)
  status?: PrivacyRequestStatus;

  @ApiPropertyOptional({ enum: PRIVACY_REQUEST_TYPES })
  @IsOptional()
  @IsIn(PRIVACY_REQUEST_TYPES)
  type?: PrivacyRequestType;
}

export class PrivacyDecisionDto {
  @ApiProperty({ enum: ["PROCESS", "REJECT"] })
  @IsIn(["PROCESS", "REJECT"])
  action!: "PROCESS" | "REJECT";

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  note!: string;
}

export class RetentionRunDto {
  @ApiProperty({ description: "False performs a dry run only" })
  @IsBoolean()
  execute!: boolean;

  @ApiPropertyOptional({ enum: RETENTION_CATEGORIES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(RETENTION_CATEGORIES.length)
  @IsIn(RETENTION_CATEGORIES, { each: true })
  categories?: RetentionCategory[];
}
