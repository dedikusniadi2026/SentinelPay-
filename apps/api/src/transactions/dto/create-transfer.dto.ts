import { ApiProperty } from "@nestjs/swagger";
import { IsUUID, Matches } from "class-validator";

export class CreateTransferDto {
  @ApiProperty({
    description: "Source wallet UUID",
    format: "uuid",
  })
  @IsUUID()
  fromWalletId!: string;

  @ApiProperty({
    description: "Destination wallet UUID",
    format: "uuid",
  })
  @IsUUID()
  toWalletId!: string;

  @ApiProperty({
    description: "Positive transfer amount, maximum 2 decimal places",
    example: "100000.00",
  })
  @Matches(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/, {
    message:
      "Amount must be a positive decimal with up to 2 decimal places",
  })
  amount!: string;

  @ApiProperty({
    description: "Unique UUID for this transfer request",
    format: "uuid",
  })
  @IsUUID()
  idempotencyKey!: string;
}
