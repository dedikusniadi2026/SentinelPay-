import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/;

export class CreateTransferTemplateDto {
  @ApiProperty({ minLength: 2, maxLength: 60 })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  fromWalletId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  toWalletId!: string;

  @ApiPropertyOptional({
    description: "Optional preset amount with up to 2 decimals",
    example: "250000.00",
  })
  @IsOptional()
  @Matches(AMOUNT_PATTERN, {
    message:
      "Amount must be a positive decimal with up to 2 decimal places",
  })
  amount?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;
}

export class UpdateTransferTemplateDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 60 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  fromWalletId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  toWalletId?: string;

  @ApiPropertyOptional({ description: "Preset amount or null to clear" })
  @IsOptional()
  @Matches(AMOUNT_PATTERN, {
    message:
      "Amount must be a positive decimal with up to 2 decimal places",
  })
  amount?: string | null;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string | null;
}
