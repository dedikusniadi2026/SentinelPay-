import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean } from "class-validator";

export class UpdateFavoriteDto {
  @ApiProperty()
  @IsBoolean()
  favorite!: boolean;
}
