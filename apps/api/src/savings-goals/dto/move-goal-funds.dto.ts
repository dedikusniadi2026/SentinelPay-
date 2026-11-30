import { ApiProperty } from "@nestjs/swagger";
import { IsUUID, Matches } from "class-validator";

export class ContributeToGoalDto {
  @ApiProperty({
    description: "Wallet the contribution is debited from",
    format: "uuid",
  })
  @IsUUID()
  fromWalletId!: string;

  @ApiProperty({ example: "500000.00" })
  @Matches(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/, {
    message:
      "Amount must be a positive decimal with up to 2 decimal places",
  })
  amount!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  idempotencyKey!: string;
}

export class WithdrawFromGoalDto {
  @ApiProperty({
    description: "Wallet the withdrawal is credited to",
    format: "uuid",
  })
  @IsUUID()
  toWalletId!: string;

  @ApiProperty({ example: "250000.00" })
  @Matches(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/, {
    message:
      "Amount must be a positive decimal with up to 2 decimal places",
  })
  amount!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  idempotencyKey!: string;
}
