import { ApiProperty } from "@nestjs/swagger";
import { IsUUID, Matches } from "class-validator";

export class CreateFundingDto {
  @ApiProperty({
    description: "Wallet UUID",
    format: "uuid",
  })
  @IsUUID()
  walletId!: string;

  @ApiProperty({
    description: "Positive amount, maximum 2 decimal places",
    example: "250000.00",
  })
  @Matches(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/, {
    message:
      "Amount must be a positive decimal with up to 2 decimal places",
  })
  amount!: string;

  @ApiProperty({
    description: "Unique UUID for this funding request",
    format: "uuid",
  })
  @IsUUID()
  idempotencyKey!: string;
}
