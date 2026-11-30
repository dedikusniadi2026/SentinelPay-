import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from "class-validator";

export class TransactionQueryDto {
  @ApiPropertyOptional({ enum: ["TRANSFER", "DEPOSIT", "WITHDRAWAL", "REVERSAL"] })
  @IsOptional()
  @IsIn(["TRANSFER", "DEPOSIT", "WITHDRAWAL", "REVERSAL"])
  type?: "TRANSFER" | "DEPOSIT" | "WITHDRAWAL" | "REVERSAL";

  @ApiPropertyOptional({ enum: ["PENDING", "COMPLETED", "FAILED", "REVERSED"] })
  @IsOptional()
  @IsIn(["PENDING", "COMPLETED", "FAILED", "REVERSED"])
  status?: "PENDING" | "COMPLETED" | "FAILED" | "REVERSED";

  @ApiPropertyOptional({ enum: ["IN", "OUT"] })
  @IsOptional()
  @IsIn(["IN", "OUT"])
  direction?: "IN" | "OUT";

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  walletId?: string;

  @ApiPropertyOptional({ example: "2026-01-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateFrom?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateTo?: string;

  @ApiPropertyOptional({ description: "Reference or description search" })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class AdminTransactionQueryDto extends TransactionQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ enum: ["UNREVIEWED", "CLEARED", "FLAGGED"] })
  @IsOptional()
  @IsIn(["UNREVIEWED", "CLEARED", "FLAGGED"])
  reviewStatus?: "UNREVIEWED" | "CLEARED" | "FLAGGED";
}

export class ReviewTransactionDto {
  @ApiPropertyOptional({ enum: ["CLEARED", "FLAGGED"] })
  @IsIn(["CLEARED", "FLAGGED"])
  reviewStatus!: "CLEARED" | "FLAGGED";

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @Matches(/^[\s\S]{0,500}$/)
  note?: string;
}
