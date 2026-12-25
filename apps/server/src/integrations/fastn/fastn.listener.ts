import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { JobsOptions, Queue } from 'bullmq';
import { EventName } from '../../common/events/event.contants';
import { PageEvent } from '../../database/listeners/page.listener';
import { QueueJob, QueueName } from '../queue/constants';
import { EnvironmentService } from '../environment/environment.service';
import { FastnService } from './fastn.service';

// Page events are emitted inside the caller's transaction; a short delay lets
// it commit before the processor reads the page.
const COMMIT_DELAY_MS = 2000;

export interface FastnPageJob {
  pageId: string;
}

@Injectable()
export class FastnListener {
  private readonly logger = new Logger(FastnListener.name);

  constructor(
    private readonly fastnService: FastnService,
    private readonly environmentService: EnvironmentService,
    @InjectQueue(QueueName.FASTN_QUEUE) private readonly fastnQueue: Queue,
  ) {}

  @OnEvent(EventName.PAGE_CREATED)
  async handlePageCreated(event: PageEvent) {
    await this.enqueue(QueueJob.FASTN_PAGE_CREATED, event, () => ({
      delay: COMMIT_DELAY_MS,
    }));
  }

  // Fires on every editor autosave. Deduplicate per page so a typing session
  // becomes one job; the processor reads the page fresh when it runs.
  @OnEvent(EventName.PAGE_UPDATED)
  async handlePageUpdated(event: PageEvent) {
    const delay =
      Math.max(this.environmentService.getFastnUpdateDelaySeconds(), 0) * 1000;
    await this.enqueue(QueueJob.FASTN_PAGE_UPDATED, event, (pageId) => ({
      delay: Math.max(delay, COMMIT_DELAY_MS),
      deduplication: { id: `fastn-page-updated-${pageId}` },
    }));
  }

  @OnEvent(EventName.PAGE_SOFT_DELETED)
  async handlePageSoftDeleted(event: PageEvent) {
    await this.enqueue(QueueJob.FASTN_PAGE_DELETED, event, () => ({
      delay: COMMIT_DELAY_MS,
    }));
  }

  private async enqueue(
    name: QueueJob,
    event: PageEvent,
    options: (pageId: string) => JobsOptions,
  ) {
    if (!this.fastnService.canSendEvents()) return;
    const pageIds = event?.pageIds ?? [];
    if (pageIds.length === 0) return;

    try {
      await this.fastnQueue.addBulk(
        pageIds.map((pageId) => ({
          name,
          data: { pageId } satisfies FastnPageJob,
          opts: options(pageId),
        })),
      );
    } catch (err) {
      // Never let the integration break page operations.
      this.logger.warn(`Failed to enqueue ${name}: ${(err as Error)?.message}`);
    }
  }
}
