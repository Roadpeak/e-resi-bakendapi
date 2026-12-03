import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber,
  IsOptional, IsString, MaxLength, Min,
} from 'class-validator';

export class PublishMeshDto {
  @ApiProperty({ description: 'Where the .glb was stored by /media/parts' })
  @IsString() @IsNotEmpty() @MaxLength(1000)
  url: string;

  @ApiPropertyOptional({ description: 'Replace this model instead of adding another' })
  @IsOptional() @IsString() @MaxLength(60)
  twinId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80)
  label?: string;

  @ApiPropertyOptional({ enum: ['BUILDING', 'UNIT', 'AMENITY', 'ROOM'] })
  @IsOptional() @IsIn(['BUILDING', 'UNIT', 'AMENITY', 'ROOM'])
  twinKind?: string;
}

export class UpsertTwinDto {
  @ApiPropertyOptional({ example: '2 Bed Show Unit' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @ApiPropertyOptional({ enum: ['BUILDING', 'UNIT', 'AMENITY', 'ROOM'] })
  @IsOptional()
  @IsIn(['BUILDING', 'UNIT', 'AMENITY', 'ROOM'])
  kind?: string;

  @ApiPropertyOptional({ description: 'Still shown on the switcher tile' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  posterUrl?: string;

  @ApiPropertyOptional({ description: 'Which model the viewer opens on' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  @ApiPropertyOptional({ example: 1, description: 'Metres per model unit' })
  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  scale?: number;

  @ApiPropertyOptional({ description: 'Checked on site against a known dimension' })
  @IsOptional()
  @IsBoolean()
  scaleVerified?: boolean;

  @ApiPropertyOptional({ example: ['Ground', 'First', 'Roof'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  floors?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  originX?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  originY?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  originZ?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  capturedAt?: string;
}

export class CreateWaypointDto {
  @ApiProperty({ example: 'Living & Dining' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  label: string;

  @ApiPropertyOptional({ example: 'Full-height glazing onto the balcony.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  caption?: string;

  @ApiPropertyOptional({ example: 'Kitchen', description: 'Which route this stop belongs to' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  route?: string;

  @ApiProperty() @IsNumber() posX: number;
  @ApiProperty() @IsNumber() posY: number;
  @ApiProperty() @IsNumber() posZ: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber() lookX?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() lookY?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() lookZ?: number;

  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) floor?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) order?: number;
}

/**
 * Everything about a stop is editable, and every field is optional.
 *
 * Editing exists so that re-aiming a stop does not mean deleting and recreating
 * it: a stop carries a baked panorama, and destroying the row to change its
 * caption would throw away a render and break the "Inside" mode until someone
 * noticed and re-baked. Partial by design — the authoring UI sends position and
 * look together when the camera moves, and the label alone when it is renamed.
 */
export class UpdateWaypointDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) label?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) caption?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) route?: string;

  @ApiPropertyOptional() @IsOptional() @IsNumber() posX?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() posY?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() posZ?: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber() lookX?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() lookY?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() lookZ?: number;

  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) floor?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) order?: number;
}

export class CreateTagDto {
  @ApiProperty({ example: 'Fitted kitchen' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  body?: string;

  @ApiProperty() @IsNumber() posX: number;
  @ApiProperty() @IsNumber() posY: number;
  @ApiProperty() @IsNumber() posZ: number;

  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) floor?: number;
}
