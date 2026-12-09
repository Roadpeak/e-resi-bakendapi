import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { MAX_UPLOAD_BYTES, PART_BYTES } from '../storage.service.js';

export class StartPartsDto {
  @IsString() @IsNotEmpty() @MaxLength(300) fileName: string;
  @IsInt() @Min(1) @Max(MAX_UPLOAD_BYTES, { message: 'Files can be up to 3 GB' }) size: number;
  @IsOptional() @IsIn(['properties', 'rentals', 'documents', 'tours', 'apps']) folder?: string;
}

export class PartDto {
  @IsInt() @Min(1) part: number;
  @IsString() @MaxLength(200) etag: string;
}

export class FinishPartsDto {
  @IsString() @MaxLength(4000) ticket: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(Math.ceil(MAX_UPLOAD_BYTES / PART_BYTES))
  @ValidateNested({ each: true }) @Type(() => PartDto) parts: PartDto[];
}

export class TicketDto {
  @IsString() @MaxLength(4000) ticket: string;
}

export class OptimiseModelDto {
  @IsString() @IsNotEmpty() @MaxLength(1000) url: string;
}
