import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

export const RELEASE_ENVIRONMENTS = [
  "development",
  "staging",
  "production",
] as const;

export const RELEASE_STATUSES = [
  "PLANNED",
  "DEPLOYED",
  "ROLLED_BACK",
  "FAILED",
] as const;

export type ReleaseEnvironment = (typeof RELEASE_ENVIRONMENTS)[number];
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export class ReleaseQueryDto {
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

  @ApiPropertyOptional({ enum: RELEASE_ENVIRONMENTS })
  @IsOptional()
  @IsIn(RELEASE_ENVIRONMENTS)
  environment?: ReleaseEnvironment;

  @ApiPropertyOptional({ enum: RELEASE_STATUSES })
  @IsOptional()
  @IsIn(RELEASE_STATUSES)
  status?: ReleaseStatus;
}

export class CreateReleaseDto {
  @ApiProperty({ example: "1.8.0" })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  @Matches(/^[0-9A-Za-z][0-9A-Za-z.+-]*$/, {
    message: "version may only contain letters, digits, dots, plus and dash",
  })
  version!: string;

  @ApiPropertyOptional({ example: "a1b2c3d4e5f6" })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-fA-F]{7,64}$/, {
    message: "commitSha must be a 7-64 character hexadecimal SHA",
  })
  commitSha?: string;

  @ApiProperty({ enum: RELEASE_ENVIRONMENTS })
  @IsIn(RELEASE_ENVIRONMENTS)
  environment!: ReleaseEnvironment;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateReleaseStatusDto {
  @ApiProperty({ enum: ["DEPLOYED", "ROLLED_BACK", "FAILED"] })
  @IsIn(["DEPLOYED", "ROLLED_BACK", "FAILED"])
  status!: "DEPLOYED" | "ROLLED_BACK" | "FAILED";

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateFeatureFlagDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}
