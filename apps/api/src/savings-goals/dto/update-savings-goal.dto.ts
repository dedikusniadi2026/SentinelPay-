import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, Length, Matches } from "class-validator";

export class UpdateSavingsGoalDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 50 })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  @Matches(/\S/, { message: "Goal name cannot be empty" })
  name?: string;

  @ApiPropertyOptional({ example: "15000000.00" })
  @IsOptional()
  @Matches(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/, {
    message:
      "Target amount must be a positive decimal with up to 2 decimal places",
  })
  targetAmount?: string;

  @ApiPropertyOptional({
    description: "Target date (YYYY-MM-DD) or null to clear it",
    example: "2027-12-31",
    nullable: true,
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "Target date must use YYYY-MM-DD",
  })
  targetDate?: string | null;
}
