import { Module } from '@nestjs/common';
import { loadCloudApiConfig } from './cloud-api.config';
import { CloudApiController } from './cloud-api.controller';
import { CloudApiWebhookController } from './cloud-api-webhook.controller';
import { cloudApiProviders } from './cloud-api.service';

/** Loaded only when CLOUD_API_ENABLED=true (app.module.ts); reads and validates its env at boot. */
@Module({
  controllers: [CloudApiController, CloudApiWebhookController],
  providers: cloudApiProviders(loadCloudApiConfig()),
})
export class CloudApiModule {}
