import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export const RULE_SCOPES = ["GLOBAL", "CURRENCY", "TYPE"] as const;
export const RULE_TRANSACTION_TYPES = [
  "TRANSFER",
  "DEPOSIT",
  "WITHDRAWAL",
] as const;

const MONEY_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/;
const CLEARABLE_MONEY_PATTERN =
  /^(?:$|(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?)$/;

export class TransactionRuleQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: RULE_SCOPES })
  @IsOptional()
  @IsIn(RULE_SCOPES)
  scope?: (typeof RULE_SCOPES)[number];

  @ApiPropertyOptional({ enum: ["IDR", "USD"] })
  @IsOptional()
  @IsIn(["IDR", "USD"])
  currency?: "IDR" | "USD";

  @ApiPropertyOptional({ enum: RULE_TRANSACTION_TYPES })
  @IsOptional()
  @IsIn(RULE_TRANSACTION_TYPES)
  transactionType?: (typeof RULE_TRANSACTION_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class CreateTransactionRuleDto {
  @ApiProperty()
  @IsString()
  @Length(3, 120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: RULE_SCOPES })
  @IsIn(RULE_SCOPES)
  scope!: (typeof RULE_SCOPES)[number];

  @ApiPropertyOptional({ enum: ["IDR", "USD"] })
  @IsOptional()
  @IsIn(["IDR", "USD"])
  currency?: "IDR" | "USD";

  @ApiPropertyOptional({ enum: RULE_TRANSACTION_TYPES })
  @IsOptional()
  @IsIn(RULE_TRANSACTION_TYPES)
  transactionType?: (typeof RULE_TRANSACTION_TYPES)[number];

  @ApiPropertyOptional({ description: "Minimum amount per transaction" })
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "minAmount must be a decimal string" })
  minAmount?: string;

  @ApiPropertyOptional({ description: "Maximum amount per transaction" })
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "maxAmount must be a decimal string" })
  maxAmount?: string;

  @ApiPropertyOptional({ description: "Platform-wide daily volume ceiling" })
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "dailyLimit must be a decimal string" })
  dailyLimit?: string;

  @ApiPropertyOptional({ description: "Platform-wide monthly volume ceiling" })
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "monthlyLimit must be a decimal string" })
  monthlyLimit?: string;

  @ApiPropertyOptional({ description: "Per-customer daily volume ceiling" })
  @IsOptional()
  @Matches(MONEY_PATTERN, {
    message: "perUserDailyLimit must be a decimal string",
  })
  perUserDailyLimit?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ description: "ISO 8601 timestamp", default: "now" })
  @IsOptional()
  @IsISO8601()
  effectiveFrom?: string;

  @ApiPropertyOptional({ description: "ISO 8601 timestamp, exclusive" })
  @IsOptional()
  @IsISO8601()
  effectiveTo?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 1000, default: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  priority?: number;
}

export class UpdateTransactionRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(3, 120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: RULE_SCOPES })
  @IsOptional()
  @IsIn(RULE_SCOPES)
  scope?: (typeof RULE_SCOPES)[number];

  @ApiPropertyOptional({ enum: ["IDR", "USD"] })
  @IsOptional()
  @IsIn(["IDR", "USD"])
  currency?: "IDR" | "USD";

  @ApiPropertyOptional({ enum: RULE_TRANSACTION_TYPES })
  @IsOptional()
  @IsIn(RULE_TRANSACTION_TYPES)
  transactionType?: (typeof RULE_TRANSACTION_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(CLEARABLE_MONEY_PATTERN, {
    message: "minAmount must be a decimal string",
  })
  minAmount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(CLEARABLE_MONEY_PATTERN, {
    message: "maxAmount must be a decimal string",
  })
  maxAmount?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(CLEARABLE_MONEY_PATTERN, {
    message: "dailyLimit must be a decimal string",
  })
  dailyLimit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(CLEARABLE_MONEY_PATTERN, {
    message: "monthlyLimit must be a decimal string",
  })
  monthlyLimit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(CLEARABLE_MONEY_PATTERN, {
    message: "perUserDailyLimit must be a decimal string",
  })
  perUserDailyLimit?: string;

  @ApiPropertyOptional({ description: "ISO 8601 timestamp" })
  @IsOptional()
  @IsISO8601()
  effectiveFrom?: string;

  @ApiPropertyOptional({ description: "ISO 8601 timestamp, exclusive" })
  @IsOptional()
  @IsISO8601()
  effectiveTo?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 1000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  priority?: number;
}

export class SetRuleActiveDto {
  @ApiProperty()
  @IsBoolean()
  active!: boolean;
}
