import { Controller, Get, Headers, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../auth/decorators/auth.decorators';
import { CloudApiService } from './cloud-api.service';

/**
 * Webhook Meta calls. @Public because Meta cannot present an API key: GET is protected by the verify
 * token, POST by the X-Hub-Signature-256 HMAC of the raw body with the app secret (checked before any
 * parsing). The global per-IP throttle is skipped because Meta delivers every event from shared IPs.
 */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller('cloud-api/webhook')
export class CloudApiWebhookController {
  constructor(private readonly cloud: CloudApiService) {}

  @Get()
  verify(@Query() query: Record<string, unknown>, @Res() res: Response) {
    const challenge = this.cloud.verifyWebhook(query);
    res.status(200).type('text/plain').send(challenge);
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature: string | undefined,
  ): Promise<{ ok: true }> {
    await this.cloud.receiveWebhook(req.rawBody, signature);
    return { ok: true };
  }
}
