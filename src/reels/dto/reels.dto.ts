import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateReelDto {
  @ApiProperty() @IsUrl() videoUrl: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl() thumbnailUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(90) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(600) caption?: string;
  @ApiPropertyOptional({ description: 'Without the #' }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(40, { each: true }) hashtags?: string[];
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(3600) durationSec?: number;
  @ApiPropertyOptional({ description: 'Where the 45-second reel starts in the uploaded video, in seconds' }) @IsOptional() @IsNumber() @Min(0) @Max(3600) trimStartSec?: number;
  @ApiPropertyOptional({ description: 'A property for sale the owner can market' }) @IsOptional() @IsString() propertyId?: string;
  @ApiPropertyOptional({ description: 'A rental the owner manages' }) @IsOptional() @IsString() rentListingId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) neighborhood?: string;
}

export class UpdateReelDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(90) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(600) caption?: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(40, { each: true }) hashtags?: string[];
  /** '' unlinks. */
  @ApiPropertyOptional() @IsOptional() @IsString() propertyId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rentListingId?: string;
  @ApiPropertyOptional({ enum: ['PUBLISHED', 'HIDDEN'] }) @IsOptional() @IsIn(['PUBLISHED', 'HIDDEN']) status?: 'PUBLISHED' | 'HIDDEN';
}

export class FeedQueryDto {
  @ApiPropertyOptional({ enum: ['SALE', 'RENT'] }) @IsOptional() @IsIn(['SALE', 'RENT']) deal?: 'SALE' | 'RENT';
  @ApiPropertyOptional({ enum: ['SALE', 'RENT'], description: 'Only reels linked to this kind of listing. `deal` merely prefers them.' })
  @IsOptional() @IsIn(['SALE', 'RENT']) only?: 'SALE' | 'RENT';
  @ApiPropertyOptional() @IsOptional() @IsString() agentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() developerId?: string;
  @ApiPropertyOptional({ description: 'Areas to include, separated by |' })
  @IsOptional() @IsString() @MaxLength(600) areas?: string;
  @ApiPropertyOptional({ description: 'Lowest listing price, in shillings' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPrice?: number;
  @ApiPropertyOptional({ description: 'Highest listing price, in shillings' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) maxPrice?: number;
  @ApiPropertyOptional({ description: 'Show this reel first' }) @IsOptional() @IsString() start?: string;
  @ApiPropertyOptional({ description: 'Only reels showing all of these, separated by | (pool|gym)' }) @IsOptional() @IsString() @MaxLength(200) features?: string;
  @ApiPropertyOptional({ description: 'Areas to lean towards (a smart-journey brief), separated by |' }) @IsOptional() @IsString() @MaxLength(600) preferAreas?: string;
  @ApiPropertyOptional({ description: 'A budget to lean towards, in shillings' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) preferMax?: number;
  @ApiPropertyOptional({ description: 'Anonymous visitor id, for personalising signed-out feeds' }) @IsOptional() @IsString() @MaxLength(64) visitorId?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(30) limit?: number;
}

export class ReelFiltersQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() agentId?: string;
}

export class AdminReelLinkDto {
  /** Neither one unlinks. */
  @ApiPropertyOptional() @IsOptional() @IsString() propertyId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rentListingId?: string;
}

export class ViewReelDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) visitorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(3_600_000) watchedMs?: number;
}

export class CommentDto {
  @ApiProperty() @IsString() @MaxLength(1000) body: string;
  @ApiPropertyOptional({ description: 'Reply to this comment (reel owner only)' }) @IsOptional() @IsString() parentId?: string;
}

export class AdminReelsQueryDto {
  @ApiPropertyOptional({ enum: ['PUBLISHED', 'HIDDEN', 'REMOVED'] }) @IsOptional() @IsIn(['PUBLISHED', 'HIDDEN', 'REMOVED']) status?: 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
  @ApiPropertyOptional() @IsOptional() @IsString() q?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

export class AdminReelStatusDto {
  @ApiProperty({ enum: ['PUBLISHED', 'REMOVED'] }) @IsIn(['PUBLISHED', 'REMOVED']) status: 'PUBLISHED' | 'REMOVED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

/** Help writing a reel before it is posted. Frames are small JPEG stills taken in the browser. */
export class SuggestReelDto {
  @ApiPropertyOptional() @IsOptional() @IsString() propertyId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rentListingId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) area?: string;
  @ApiPropertyOptional({ description: 'What they have written so far' }) @IsOptional() @IsString() @MaxLength(600) draft?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(90) title?: string;
  @ApiPropertyOptional({ description: 'Up to 4 data:image/jpeg;base64 stills' })
  @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) @MaxLength(400_000, { each: true }) @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, { each: true }) frames?: string[];
}
