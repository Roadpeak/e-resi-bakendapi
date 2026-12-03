import { PartialType, PickType } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsString } from 'class-validator';
import { CreateCinematicSceneDto } from './create-cinematic-scene.dto.js';
import { CreateTourSceneDto } from './create-tour-section.dto.js';

export class UpdateCinematicSceneDto extends PartialType(PickType(CreateCinematicSceneDto, ['label', 'sublabel', 'category', 'thumbnailUrl'] as const)) {}

export class UpdateVRSceneDto extends PartialType(PickType(CreateTourSceneDto, ['label', 'description', 'thumbnailUrl'] as const)) {}

export class OrderDto {
  @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) ids: string[];
}
