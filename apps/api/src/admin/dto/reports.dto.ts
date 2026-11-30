import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

export const REPORT_KINDS = [
  "financial",
  "transactions",
  "customers",
  "wallets",
  "transfers",
  "refunds",
  "settlements",
] as const;

export type ReportKind = (typeof REPORT_KINDS)[number];

export class ReportRangeQueryDto {
  @ApiPropertyOptional({
    description: "ISO 8601 start of the reporting window (inclusive)",
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: "ISO 8601 end of the reporting window (exclusive)",
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    description: "IANA time zone used for daily grouping (default UTC)",
    default: "UTC",
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;
}

export class ReportExportQueryDto extends ReportRangeQueryDto {
  @ApiPropertyOptional({ enum: REPORT_KINDS, default: "financial" })
  @IsIn(REPORT_KINDS)
  report: ReportKind = "financial";
}