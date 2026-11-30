import {
  IsIn,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

export class PasswordConfirmationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class MfaSetupConfirmDto {
  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class MfaDisableDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code!: string;
}

export class MfaChallengeDto {
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code!: string;
}

export class TransactionPinDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  pin!: string;
}

export class StepUpDto {
  @IsIn(["PIN", "TOTP"])
  method!: "PIN" | "TOTP";

  @IsString()
  @MinLength(4)
  @MaxLength(20)
  credential!: string;
}
