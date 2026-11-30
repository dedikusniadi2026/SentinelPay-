import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const REFUND_STATUSES = [
  "REQUESTED",
  "AWAITING_SECOND_APPROVAL",
  "APPROVED",
  "REJECTED",
  "PROCESSING",
  "PROCESSED",
  "CANCELLED",
  "EXPIRED",
] as const;

export const REFUND_DECISIONS = ["APPROVED", "REJECTED"] as const;

export type RefundStatus = (typeof REFUND_STATUSES)[number];
export type RefundDecision = (typeof REFUND_DECISIONS)[number];

export class CreateRefundDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  transactionId!: string;

  @ApiProperty({ minLength: 10, maxLength: 500 })
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

export class RefundDecisionDto {
  @ApiProperty({ enum: REFUND_DECISIONS })
  @IsIn(REFUND_DECISIONS)
  decision!: RefundDecision;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Active approval delegation the actor is acting under",
  })
  @IsOptional()
  @IsUUID()
  delegationId?: string;
}

export class CreateRefundDelegationDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  delegateId!: string;

  @ApiProperty({ example: "2026-11-20T23:59:59.000Z" })
  @IsDateString()
  endsAt!: string;

  @ApiProperty({ minLength: 10, maxLength: 300 })
  @IsString()
  @MinLength(10)
  @MaxLength(300)
  reason!: string;
}

export class RefundListQueryDto {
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

  @ApiPropertyOptional({ enum: REFUND_STATUSES })
  @IsOptional()
  @IsIn(REFUND_STATUSES)
  status?: RefundStatus;

  @ApiPropertyOptional({ maxLength: 140 })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  q?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  transactionId?: string;
}
