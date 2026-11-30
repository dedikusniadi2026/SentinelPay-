import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { ALL_ROLES } from "../../auth/permissions.js";
import type { UserRole } from "../../auth/authenticated-user.js";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class AdminUserQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(254)
  q?: string;

  @ApiPropertyOptional({ enum: ALL_ROLES })
  @IsOptional()
  @IsIn(ALL_ROLES)
  role?: UserRole;

  @ApiPropertyOptional({ enum: ["ACTIVE", "SUSPENDED", "CLOSED"] })
  @IsOptional()
  @IsIn(["ACTIVE", "SUSPENDED", "CLOSED"])
  status?: "ACTIVE" | "SUSPENDED" | "CLOSED";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class AdminWalletQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ["ACTIVE", "FROZEN", "CLOSED"] })
  @IsOptional()
  @IsIn(["ACTIVE", "FROZEN", "CLOSED"])
  status?: "ACTIVE" | "FROZEN" | "CLOSED";

  @ApiPropertyOptional({ enum: ["IDR", "USD"] })
  @IsOptional()
  @IsIn(["IDR", "USD"])
  currency?: "IDR" | "USD";

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: ["ACTIVE", "SUSPENDED", "CLOSED"] })
  @IsIn(["ACTIVE", "SUSPENDED", "CLOSED"])
  status!: "ACTIVE" | "SUSPENDED" | "CLOSED";

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @Matches(/^[\s\S]{0,500}$/)
  reason?: string;
}

export class UpdateUserRoleDto {
  @ApiProperty({ enum: ALL_ROLES })
  @IsIn(ALL_ROLES)
  role!: UserRole;
}

export class UpdateWalletStatusDto {
  @ApiProperty({ enum: ["ACTIVE", "FROZEN", "CLOSED"] })
  @IsIn(["ACTIVE", "FROZEN", "CLOSED"])
  status!: "ACTIVE" | "FROZEN" | "CLOSED";

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @Matches(/^[\s\S]{0,500}$/)
  reason?: string;
}
