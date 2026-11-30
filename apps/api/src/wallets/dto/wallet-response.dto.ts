import { ApiProperty } from "@nestjs/swagger";

export class WalletResponseDto {
  @ApiProperty({
    example: "550e8400-e29b-41d4-a716-446655440000",
    format: "uuid",
  })
  id!: string;

  @ApiProperty({
    example: "Main Wallet",
  })
  name!: string;

  @ApiProperty({
    example: "IDR",
    enum: ["IDR", "USD"],
  })
  currency!: "IDR" | "USD";

  @ApiProperty({
    example: "0.00",
    description: "Wallet balance represented as a decimal string",
  })
  balance!: string;

  @ApiProperty({
    example: "ACTIVE",
    enum: ["ACTIVE", "FROZEN", "CLOSED"],
  })
  status!: "ACTIVE" | "FROZEN" | "CLOSED";

  @ApiProperty({
    example: "2026-11-02T05:00:00.000Z",
    format: "date-time",
  })
  createdAt!: string;

  @ApiProperty({
    example: "2026-11-02T05:00:00.000Z",
    format: "date-time",
  })
  updatedAt!: string;
}