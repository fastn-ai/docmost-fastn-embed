import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { EnvironmentService } from '../environment/environment.service';
import { FastnEventBody, fastnEndOrgId } from './fastn-event';
import { signDelivery } from './fastn-signature';

const REQUEST_TIMEOUT_MS = 5000;

export interface FastnEmbedToken {
  token: string;
  baseUrl: string;
  configId: string | null;
  expiresIn: number | null;
}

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

  async mintToken(workspace: Workspace, user: User): Promise<FastnEmbedToken> {
    if (!this.isEnabled()) {
      throw new ServiceUnavailableException('fastn is not configured');
    }

    const baseUrl = this.environmentService.getFastnBaseUrl();
    const endOrgId = fastnEndOrgId(workspace.id);
    const payload = {
      endOrgId,
      createIfMissing: true,
      customerName: workspace.name,
      userId: `docmost-user-${user.id}`,
      userEmail: user.email,
      userName: user.name,
    };

    let res = await this.post(`${baseUrl}/v1/embed/token`, payload);

    // Older fastn deployments do not create the customer on the fly.
    if (res?.status === 404) {
      await this.post(`${baseUrl}/v1/orgs`, {
        name: workspace.name,
        orgId: endOrgId,
      });
      res = await this.post(`${baseUrl}/v1/embed/token`, payload);
    }

    if (!res || !res.ok) {
      const detail = res ? await res.text().catch(() => '') : 'no response';
      this.logger.warn(
        `fastn token request failed (${res?.status ?? 'network'}): ${detail.slice(0, 300)}`,
      );
      throw new BadGatewayException('Could not open fastn integrations');
    }

    const json = (await res.json().catch(() => null)) as {
      data?: { token?: string; expiresIn?: number };
    } | null;
    const token = json?.data?.token;
    if (!token) {
      this.logger.warn('fastn token response did not contain data.token');
      throw new BadGatewayException('Could not open fastn integrations');
    }

    return {
      token,
      baseUrl,
      configId: this.environmentService.getFastnIframeConfigId() || null,
      expiresIn: json.data.expiresIn ?? null,
    };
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

  private async post(url: string, payload: unknown): Promise<Response | null> {
    try {
      return await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.environmentService.getFastnApiKey()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(
        `fastn request to ${url} failed: ${(err as Error)?.message}`,
      );
      return null;
    }
  }
}
