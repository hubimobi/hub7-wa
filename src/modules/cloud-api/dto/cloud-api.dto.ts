import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ToStrictArray, ToStrictBoolean, ToStrictString } from '../../../common/utils/strict-boolean';

const PHONE = /^\d{8,15}$/;
const PHONE_MSG = 'to must be the number with country code, digits only (e.g. 5547999999999)';

export class CloudSendTextDto {
  @ApiProperty({ example: '5547999999999', description: 'Recipient with country code, digits only' })
  @ToStrictString()
  @Matches(PHONE, { message: PHONE_MSG })
  to!: string;

  @ApiProperty({ example: 'Olá! Tudo bem?' })
  @ToStrictString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  body!: string;

  @ApiPropertyOptional({ description: 'Show a link preview when the body has a URL' })
  @IsOptional()
  @ToStrictBoolean()
  @IsBoolean()
  previewUrl?: boolean;
}

export class CloudSendTemplateDto {
  @ApiProperty({ example: '5547999999999' })
  @ToStrictString()
  @Matches(PHONE, { message: PHONE_MSG })
  to!: string;

  @ApiProperty({ example: 'hello_world', description: 'Approved template name' })
  @ToStrictString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  @Matches(/^[a-z0-9_]+$/, { message: 'name must be the template name as approved (a-z, 0-9, _)' })
  name!: string;

  @ApiProperty({ example: 'pt_BR' })
  @ToStrictString()
  @IsString()
  @Matches(/^[a-z]{2,3}(_[A-Z]{2})?$/, { message: 'language must look like pt_BR or en_US' })
  language!: string;

  @ApiPropertyOptional({ type: [String], description: 'Values for {{1}}, {{2}}… in the template body, in order' })
  @IsOptional()
  @ToStrictArray()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(1024, { each: true })
  bodyParams?: string[];
}
