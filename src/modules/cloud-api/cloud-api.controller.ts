import { Body, Controller, DefaultValuePipe, Get, HttpCode, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Capability, RequireRole, RequireUnscopedKey } from '../auth/decorators/auth.decorators';
import { ApiKeyCapability } from '../auth/api-key-permissions';
import { ApiKeyRole } from '../auth/entities/api-key.entity';
import { CloudApiService } from './cloud-api.service';
import { CloudSendTemplateDto, CloudSendTextDto } from './dto/cloud-api.dto';

/**
 * Official WhatsApp Cloud API routes. Session-scoped keys are refused: the official number is not a
 * WhatsApp Web session, so a key fenced to one session must not reach it.
 */
@ApiTags('cloud-api')
@RequireUnscopedKey()
@Controller('cloud-api')
export class CloudApiController {
  constructor(private readonly cloud: CloudApiService) {}

  @Capability(ApiKeyCapability.MESSAGES_SEND)
  @Get('status')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Show how the official API connector is configured (no secrets)' })
  status() {
    return this.cloud.status();
  }

  @Capability(ApiKeyCapability.MESSAGES_SEND)
  @Post('messages/text')
  @HttpCode(201)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Send a text message (only inside the 24 h window after the contact wrote)' })
  @ApiResponse({ status: 201, description: 'Accepted by Meta; messageId returned' })
  @ApiResponse({ status: 502, description: 'Meta refused the message; its error is returned' })
  sendText(@Body() dto: CloudSendTextDto) {
    return this.cloud.sendText(dto.to, dto.body, dto.previewUrl ?? false);
  }

  @Capability(ApiKeyCapability.MESSAGES_SEND)
  @Post('messages/template')
  @HttpCode(201)
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Send an approved template (needed to start a conversation)' })
  @ApiResponse({ status: 201, description: 'Accepted by Meta; messageId returned' })
  @ApiResponse({ status: 502, description: 'Meta refused the message; its error is returned' })
  sendTemplate(@Body() dto: CloudSendTemplateDto) {
    return this.cloud.sendTemplate(dto.to, dto.name, dto.language, dto.bodyParams ?? []);
  }

  @Capability(ApiKeyCapability.TEMPLATES_READ)
  @Get('templates')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'List the templates of the WhatsApp Business Account' })
  listTemplates() {
    return this.cloud.listTemplates();
  }

  @Capability(ApiKeyCapability.MESSAGES_READ)
  @Get('inbox')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Recent inbound messages and delivery statuses received by the webhook' })
  @ApiQuery({ name: 'limit', required: false, example: 50 })
  inbox(@Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number) {
    return this.cloud.recentInbox(limit);
  }
}
