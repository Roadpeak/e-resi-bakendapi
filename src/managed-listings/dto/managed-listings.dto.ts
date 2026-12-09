import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength, ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';

/** Blank form fields arrive as ''; they mean "none", not "an invalid email". */
const filled = (key: string) => ValidateIf((o: Record<string, unknown>) => o[key] !== undefined && o[key] !== null && o[key] !== '');

/** Who an e-resi-run listing belongs to: a developer, or a landlord with one home. */
export class ManagedContactDto {
  @ApiPropertyOptional({ enum: ['DEVELOPER', 'AGENCY', 'AGENT', 'LANDLORD'], description: 'Agencies and agents take it into an agent account' })
  @IsOptional() @IsIn(['DEVELOPER', 'AGENCY', 'AGENT', 'LANDLORD'])
  ownerKind?: 'DEVELOPER' | 'AGENCY' | 'AGENT' | 'LANDLORD';

  @ApiProperty({ example: 'Pristine Developments Ltd' })
  @IsString() @MinLength(2) @MaxLength(120)
  ownerName: string;

  @ApiPropertyOptional({ example: 'Asha Mwangi' })
  @IsOptional() @IsString() @MaxLength(80)
  contactName?: string;

  @ApiPropertyOptional({ description: 'Listing and performance emails go here. Never public.' })
  @filled('email') @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(30)
  whatsapp?: string;

  @ApiPropertyOptional()
  @filled('website') @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Website must start with http:// or https://' }) @MaxLength(300)
  website?: string;

  @ApiPropertyOptional()
  @filled('logoUrl') @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false }) @MaxLength(1000)
  logoUrl?: string;

  @ApiPropertyOptional({ description: 'Short public description of the developer' })
  @IsOptional() @IsString() @MaxLength(1200)
  about?: string;

  @ApiPropertyOptional({ description: 'Team only' })
  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ description: 'Show phone and WhatsApp on the public listing' })
  @IsOptional() @IsBoolean()
  showContact?: boolean;

  @ApiPropertyOptional({ description: 'Send the listing and performance emails' })
  @IsOptional() @IsBoolean()
  emailsEnabled?: boolean;
}

export class UpdateManagedContactDto extends PartialType(ManagedContactDto) {}

export class ListManagedDto extends PaginationDto {
  @IsOptional() @IsIn(['SALE', 'RENT'])
  type?: 'SALE' | 'RENT';

  @IsOptional() @IsIn(['MANAGED', 'TRANSFERRED'])
  status?: 'MANAGED' | 'TRANSFERRED';

  @IsOptional() @IsString() @MaxLength(100)
  q?: string;
}

export class SendOwnerEmailDto {
  @ApiProperty({ enum: ['LISTED', 'WEEKLY'] })
  @IsIn(['LISTED', 'WEEKLY'])
  kind: 'LISTED' | 'WEEKLY';
}

export class TransferDto {
  @ApiPropertyOptional({ description: 'DeveloperProfile id of the account taking the listing over' })
  @IsOptional() @IsString() @MaxLength(60)
  developerId?: string;

  @ApiPropertyOptional({ description: 'AgentProfile id, when an agency or agent takes it over' })
  @IsOptional() @IsString() @MaxLength(60)
  agentId?: string;
}

/** New account created from a claim link. */
export class ClaimSignupDto {
  @IsString() @MinLength(2) @MaxLength(50)
  firstName: string;

  @IsString() @MinLength(2) @MaxLength(50)
  lastName: string;

  @IsEmail()
  email: string;

  @IsString() @MinLength(8) @MaxLength(72)
  password: string;

  @IsOptional() @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'Invalid phone number format' })
  phone?: string;

  /** Company or landlord name, prefilled from the listing. */
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120)
  name?: string;
}
