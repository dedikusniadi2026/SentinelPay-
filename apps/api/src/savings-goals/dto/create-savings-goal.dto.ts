import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
} from "class-validator";

export class CreateSavingsGoalDto {
  @ApiProperty({
    description: "Goal name, also used for the dedicated wallet",
    example: "Emergency fund",
    minLength: 1,
    maxLength: 50,
  })
  @IsString()
  @Length(1, 50)
  @Matches(/\S/, { message: "Goal name cannot be empty" })
  name!: string;

  @ApiProperty({
    description: "Target amount with up to 2 decimal places",
    example: "10000000.00",
  })
  @Matches(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/, {
    message:
      "Target amount must be a positive decimal with up to 2 decimal places",
  })
  targetAmount!: string;

  @ApiProperty({ enum: ["IDR", "USD"], example: "IDR" })
  @IsString()
  @IsIn(["IDR", "USD"])
  currency!: "IDR" | "USD";

  @ApiPropertyOptional({
    description: "Optional target date (YYYY-MM-DD)",
    example: "2027-06-30",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "Target date must use YYYY-MM-DD",
  })
  targetDate?: string;
}
