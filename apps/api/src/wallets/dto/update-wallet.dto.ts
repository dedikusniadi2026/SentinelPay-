import {IsString, Length, Matches} from 'class-validator';

export class UpdateWalletDto {
    @IsString()
    @Length(1, 50)
    @Matches(/\S/, {
        message: 'Wallet name must not be empty',
    })
    name!: string;
}