import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { LANGUAGES } from '../../translate/translate.service.js';

class GuideTurnDto {
  @IsString() @MaxLength(600) q!: string;
  @IsString() @MaxLength(1500) a!: string;
}

/** A question to the spoken guide on a personal page (claim link, invite). */
export class GuideAskDto {
  @IsString() @MinLength(1) @MaxLength(600) question!: string;
  @IsOptional() @IsIn(['en', ...Object.keys(LANGUAGES)]) lang?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => GuideTurnDto) history?: GuideTurnDto[];
}
