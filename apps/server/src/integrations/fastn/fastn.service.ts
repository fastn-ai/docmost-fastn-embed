import { Injectable, Logger } from '@nestjs/common';
import { EnvironmentService } from '../environment/environment.service';
import { FastnEventBody, fastnEndOrgId } from './fastn-event';
import { signDelivery } from './fastn-signature';

const REQUEST_TIMEOUT_MS = 5000;

// 'sent': accepted. 'dropped': not worth retrying (e.g. the workspace is not
// a fastn customer yet). 'retry': network error or 5xx, let the queue retry.
export type FastnDeliveryResult = 'sent' | 'dropped' | 'retry';

@Injectable()
export class FastnService {
  private readonly logger = new Logger(FastnService.name);

  constructor(private readonly environmentService: EnvironmentService) {}

  isEnabled(): boolean {
    return (
      !!this.environmentService.getFastnApiKey() &&
      !!this.environmentService.getFastnBaseUrl()
    );
  }

  canSendEvents(): boolean {
    return this.isEnabled() && !!this.environmentService.getFastnWebhookUrl();
  }

  async sendEvent(
    workspaceId: string,
    event: FastnEventBody,
  ): Promise<FastnDeliveryResult> {
    if (!this.canSendEvents()) return 'dropped';

    // Serialise once; the signature covers exactly the bytes that are sent.
    const body = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-api-key': this.environmentService.getFastnApiKey(),
      'x-end-org-id': fastnEndOrgId(workspaceId),
      'webhook-id': event.id,
      'webhook-timestamp': String(timestamp),
    };

    const secret = this.environmentService.getFastnWebhookSecret();
    if (secret) {
      headers['webhook-signature'] = signDelivery(
        secret,
        event.id,
        timestamp,
        body,
      );
    }

    let res: Response;
    try {
      res = await fetch(this.environmentService.getFastnWebhookUrl(), {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(
        `fastn delivery of ${event.event} ${event.id} failed: ${(err as Error)?.message}`,
      );
      return 'retry';
    }

    if (res.ok) return 'sent';

    const detail = await res.text().catch(() => '');
    if (res.status >= 500) {
      this.logger.warn(
        `fastn delivery of ${event.event} ${event.id} got ${res.status}`,
      );
      return 'retry';
    }

    // 400 "not a customer": no admin of this workspace has opened the hub yet.
    if (res.status === 400 && /customer/i.test(detail)) {
      this.logger.debug(
        `fastn delivery of ${event.event} dropped: workspace is not a fastn customer yet`,
      );
      return 'dropped';
    }

    this.logger.warn(
      `fastn delivery of ${event.event} ${event.id} rejected (${res.status}): ${detail.slice(0, 300)}`,
    );
    return 'dropped';
  }
}
