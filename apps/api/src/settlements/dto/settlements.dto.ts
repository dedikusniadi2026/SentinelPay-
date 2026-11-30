import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export const SETTLEMENT_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SETTLED",
  "FAILED",
  "CANCELLED",
] as const;

export const RECONCILIATION_STATUSES = [
  "MATCHED",
  "AMOUNT_MISMATCH",
  "MISSING_INTERNAL",
  "MISSING_PROVIDER",
  "RESOLVED",
] as const;

export const EXCEPTION_STATUSES = ["OPEN", "RESOLVED", "WAIVED"] as const;
export const EXCEPTION_SEVERITIES = ["LOW", "MEDIUM", "HIGH"] as const;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/;

export class SettlementQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: SETTLEMENT_STATUSES })
  @IsOptional()
  @IsIn(SETTLEMENT_STATUSES)
  status?: (typeof SETTLEMENT_STATUSES)[number];

  @ApiPropertyOptional({ enum: ["IDR", "USD"] })
  @IsOptional()
  @IsIn(["IDR", "USD"])
  currency?: "IDR" | "USD";

  @ApiPropertyOptional({ enum: ["SANDBOX", "PRODUCTION"] })
  @IsOptional()
  @IsIn(["SANDBOX", "PRODUCTION"])
  environment?: "SANDBOX" | "PRODUCTION";

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  pageSize?: number;
}

export class CreateSettlementBatchDto {
  @ApiProperty({ description: "Inclusive settlement period start (YYYY-MM-DD)" })
  @Matches(DATE_PATTERN, { message: "from must be YYYY-MM-DD" })
  from!: string;

  @ApiProperty({ description: "Inclusive settlement period end (YYYY-MM-DD)" })
  @Matches(DATE_PATTERN, { message: "to must be YYYY-MM-DD" })
  to!: string;

  @ApiProperty({ enum: ["IDR", "USD"] })
  @IsIn(["IDR", "USD"])
  currency!: "IDR" | "USD";

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  providerId?: string;

  @ApiProperty({
    description:
      "Caller supplied idempotency key; a repeated value returns the original batch",
  })
  @IsString()
  @Length(8, 120)
  idempotencyKey!: string;
}

export class ProviderSettlementRecordDto {
  @ApiPropertyOptional({
    description: "Internal transaction reference, when known",
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  internalReference?: string;

  @ApiProperty({ description: "Reference supplied by the settlement source" })
  @IsString()
  @Length(1, 120)
  providerReference!: string;

  @ApiProperty({ description: "Gross amount as a decimal string" })
  @Matches(MONEY_PATTERN, { message: "amount must be a positive decimal" })
  amount!: string;

  @ApiPropertyOptional({ description: "Fee amount as a decimal string" })
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "feeAmount must be a decimal string" })
  feeAmount?: string;

  @ApiPropertyOptional({ enum: ["IDR", "USD"] })
  @IsOptional()
  @IsIn(["IDR", "USD"])
  currency?: "IDR" | "USD";
}

export class ReconcileSettlementDto {
  @ApiProperty({ type: [ProviderSettlementRecordDto] })
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ProviderSettlementRecordDto)
  providerRecords!: ProviderSettlementRecordDto[];
}

export class ReconciliationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  settlementId?: string;

  @ApiPropertyOptional({ enum: RECONCILIATION_STATUSES })
  @IsOptional()
  @IsIn(RECONCILIATION_STATUSES)
  status?: (typeof RECONCILIATION_STATUSES)[number];

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  pageSize?: number;
}

export class ReconciliationExceptionQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  settlementId?: string;

  @ApiPropertyOptional({ enum: EXCEPTION_STATUSES })
  @IsOptional()
  @IsIn(EXCEPTION_STATUSES)
  status?: (typeof EXCEPTION_STATUSES)[number];

  @ApiPropertyOptional({ enum: EXCEPTION_SEVERITIES })
  @IsOptional()
  @IsIn(EXCEPTION_SEVERITIES)
  severity?: (typeof EXCEPTION_SEVERITIES)[number];

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  pageSize?: number;
}

export class ResolveExceptionDto {
  @ApiProperty({ enum: ["RESOLVED", "WAIVED"] })
  @IsIn(["RESOLVED", "WAIVED"])
  status!: "RESOLVED" | "WAIVED";

  @ApiProperty({ description: "Auditable operator note" })
  @IsString()
  @Length(10, 500)
  note!: string;
}
