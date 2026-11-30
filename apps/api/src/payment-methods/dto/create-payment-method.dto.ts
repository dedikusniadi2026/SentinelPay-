import { ApiProperty } from "@nestjs/swagger";
import {
  IsIn,
  IsString,
  Length,
  Matches,
} from "class-validator";

export const PAYMENT_METHOD_KINDS = ["BANK_ACCOUNT", "CARD"] as const;
export const PAYMENT_METHOD_CURRENCIES = ["IDR", "USD"] as const;

export class CreatePaymentMethodDto {
  @ApiProperty({ enum: PAYMENT_METHOD_KINDS })
  @IsIn(PAYMENT_METHOD_KINDS)
  kind!: (typeof PAYMENT_METHOD_KINDS)[number];

  @ApiProperty({ minLength: 2, maxLength: 50 })
  @IsString()
  @Length(2, 50)
  label!: string;

  @ApiProperty({ minLength: 2, maxLength: 100 })
  @IsString()
  @Length(2, 100)
  institution!: string;

  @ApiProperty({ description: "Last four digits only", pattern: "^[0-9]{4}$" })
  @IsString()
  @Matches(/^[0-9]{4}$/, {
    message: "accountLast4 must contain exactly four digits",
  })
  accountLast4!: string;

  @ApiProperty({ enum: PAYMENT_METHOD_CURRENCIES })
  @IsIn(PAYMENT_METHOD_CURRENCIES)
  currency!: (typeof PAYMENT_METHOD_CURRENCIES)[number];
}
