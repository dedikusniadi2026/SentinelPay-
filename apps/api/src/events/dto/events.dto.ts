import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

import { EVENT_TYPES } from "../outbox.service.js";

const EVENT_TYPE_VALUES = Object.values(EVENT_TYPES);

export const OUTBOX_STATUSES = [
  "PENDING",
  "PUBLISHING",
  "PUBLISHED",
  "FAILED",
  "DEAD_LETTER",
] as const;

export const DELIVERY_STATUSES = [
  "PENDING",
  "DELIVERING",
  "DELIVERED",
  "FAILED",
  "DEAD_LETTER",
] as const;

export class CreateWebhookDto {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  label!: string;

  @ApiProperty({ example: "https://integrations.example.com/sentinelpay" })
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  url!: string;

  @ApiPropertyOptional({
    enum: EVENT_TYPE_VALUES,
    isArray: true,
    description: "Empty means every event type",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsIn(EVENT_TYPE_VALUES, { each: true })
  eventTypes?: string[];
}

export class UpdateWebhookDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  label?: string;

  @ApiPropertyOptional({ example: "https://integrations.example.com/sentinelpay" })
  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  url?: string;

  @ApiPropertyOptional({ enum: EVENT_TYPE_VALUES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsIn(EVENT_TYPE_VALUES, { each: true })
  eventTypes?: string[];

  @ApiPropertyOptional({ enum: ["ACTIVE", "DISABLED"] })
  @IsOptional()
  @IsIn(["ACTIVE", "DISABLED"])
  status?: "ACTIVE" | "DISABLED";
}

export class EventQueryDto {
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

  @ApiPropertyOptional({ enum: OUTBOX_STATUSES })
  @IsOptional()
  @IsIn(OUTBOX_STATUSES)
  status?: (typeof OUTBOX_STATUSES)[number];

  @ApiPropertyOptional({ enum: EVENT_TYPE_VALUES })
  @IsOptional()
  @IsIn(EVENT_TYPE_VALUES)
  eventType?: string;
}

export class DeliveryQueryDto {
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

  @ApiPropertyOptional({ enum: DELIVERY_STATUSES })
  @IsOptional()
  @IsIn(DELIVERY_STATUSES)
  status?: (typeof DELIVERY_STATUSES)[number];

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsString()
  endpointId?: string;
}
