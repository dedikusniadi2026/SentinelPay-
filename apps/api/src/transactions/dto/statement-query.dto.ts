import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, Matches } from "class-validator";

export class StatementQueryDto {
  @ApiPropertyOptional({
    description: "First day of the statement (YYYY-MM-DD)",
    example: "2026-11-01",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "dateFrom must use YYYY-MM-DD",
  })
  dateFrom?: string;

  @ApiPropertyOptional({
    description: "Last day of the statement (YYYY-MM-DD)",
    example: "2026-11-30",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "dateTo must use YYYY-MM-DD",
  })
  dateTo?: string;
}
