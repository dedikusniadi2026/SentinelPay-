import { ApiProperty } from "@nestjs/swagger";
import {
  IsIn,
  IsString,
  Length,
  Matches,
} from "class-validator";

export class CreateWalletDto {
  @ApiProperty({
    description: "Wallet display name",
    example: "Main Wallet",
    minLength: 1,
    maxLength: 50,
  })
  @IsString()
  @Length(1, 50)
  @Matches(/\S/, {
    message: "Wallet name cannot be empty",
  })
  name!: string;

  @ApiProperty({
    description: "Wallet currency",
    example: "IDR",
    enum: ["IDR", "USD"],
  })
  @IsString()
  @IsIn(["IDR", "USD"])
  currency!: "IDR" | "USD";
}