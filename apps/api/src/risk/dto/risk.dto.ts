import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export const KYC_STATUSES = [
  "NOT_STARTED",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
] as const;

export const ALERT_STATUSES = [
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "DISMISSED",
] as const;

export const CASE_STATUSES = [
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "CLOSED",
] as const;

export class SubmitKycDto {
  @IsString()
  @MaxLength(120)
  legalName!: string;

  @IsISO8601()
  dateOfBirth!: string;

  @Matches(/^[A-Za-z]{2}$/)
  country!: string;

  @IsIn(["NATIONAL_ID", "PASSPORT", "DRIVERS_LICENSE"])
  documentType!: "NATIONAL_ID" | "PASSPORT" | "DRIVERS_LICENSE";

  @Matches(/^\d{4}$/)
  documentLast4!: string;
}

export class ReviewKycDto {
  @IsIn(["APPROVED", "REJECTED"])
  decision!: "APPROVED" | "REJECTED";

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RiskListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  severity?: string;
}

export class ReviewAlertDto {
  @IsIn(ALERT_STATUSES)
  status!: (typeof ALERT_STATUSES)[number];

  @IsOptional()
  @IsUUID()
  assignedTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  resolutionNote?: string;
}

export class CreateCaseDto {
  @IsUUID()
  userId!: string;

  @IsIn(["AML", "FRAUD", "KYC", "OTHER"])
  caseType!: "AML" | "FRAUD" | "KYC" | "OTHER";

  @IsIn(["LOW", "NORMAL", "HIGH", "URGENT"])
  priority!: "LOW" | "NORMAL" | "HIGH" | "URGENT";

  @IsString()
  @MaxLength(500)
  summary!: string;

  @IsOptional()
  @IsUUID()
  assignedTo?: string;
}

export class UpdateCaseDto {
  @IsOptional()
  @IsIn(CASE_STATUSES)
  status?: (typeof CASE_STATUSES)[number];

  @IsOptional()
  @IsIn(["LOW", "NORMAL", "HIGH", "URGENT"])
  priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";

  @IsOptional()
  @IsUUID()
  assignedTo?: string;
}

export class EscalateCaseDto {
  @IsString()
  @MaxLength(500)
  reason!: string;

  @IsIn(["HIGH", "URGENT"])
  priority!: "HIGH" | "URGENT";

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  slaHours?: number;
}

export class RiskAssessmentQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @IsIn(["LOW", "MEDIUM", "HIGH"])
  level?: "LOW" | "MEDIUM" | "HIGH";

  @IsOptional()
  @IsIn(["PENDING", "CLEARED", "FLAGGED"])
  decision?: "PENDING" | "CLEARED" | "FLAGGED";
}

export class AddCaseNoteDto {
  @IsString()
  @MaxLength(2000)
  body!: string;
}

export class FreezeAccountDto {
  @IsString()
  @MaxLength(300)
  reason!: string;
}

export class ComplianceExportQueryDto {
  @IsIn(["KYC", "ALERTS"])
  type!: "KYC" | "ALERTS";
}
