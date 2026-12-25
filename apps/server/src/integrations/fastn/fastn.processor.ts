import { Logger } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import slugify from '@sindresorhus/slugify';
import { QueueJob, QueueName } from '../queue/constants';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { EnvironmentService } from '../environment/environment.service';
import { DomainService } from '../environment/domain.service';
import { ExportService } from '../export/export.service';
import { ExportFormat } from '../export/dto/export-dto';
import { FastnService } from './fastn.service';
import { buildFastnEvent, FastnEventName, fastnEndOrgId } from './fastn-event';
import { FastnPageJob } from './fastn.listener';

const EVENT_BY_JOB: Record<string, FastnEventName> = {
  [QueueJob.FASTN_PAGE_CREATED]: 'page.created',
  [QueueJob.FASTN_PAGE_UPDATED]: 'page.updated',
  [QueueJob.FASTN_PAGE_DELETED]: 'page.deleted',
};

// At most 10 deliveries a second, so a large import cannot flood fastn.
@Processor(QueueName.FASTN_QUEUE, { limiter: { max: 10, duration: 1000 } })
export class FastnProcessor extends WorkerHost {
  private readonly logger = new Logger(FastnProcessor.name);

  constructor(
    private readonly fastnService: FastnService,
    private readonly environmentService: EnvironmentService,
    private readonly domainService: DomainService,
    private readonly pageRepo: PageRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly exportService: ExportService,
  ) {
    super();
  }

  async process(job: Job<FastnPageJob>): Promise<void> {
    const event = EVENT_BY_JOB[job.name];
    if (!event || !job.data?.pageId) return;
    if (!this.fastnService.canSendEvents()) return;

    const isDelete = event === 'page.deleted';
    const sendContent =
      !isDelete && this.environmentService.isFastnPageContentEnabled();

    const page = await this.pageRepo.findById(job.data.pageId, {
      includeContent: sendContent,
      includeSpace: true,
      includeLastUpdatedBy: true,
    });
    if (!page) return;

    // The page changed state while the job waited (restored, or trashed).
    if (isDelete !== !!page.deletedAt) return;

    // Never send pages with page-level restrictions (on the page or an ancestor).
    if (await this.pagePermissionRepo.hasRestrictedAncestor(page.id)) return;

    const workspace = await this.workspaceRepo.findById(page.workspaceId);
    if (!workspace) return;

    const baseUrl = this.domainService.getUrl(workspace.hostname);
    const space = (page as any).space;
    const pageSlug = `${slugify((page.title || 'untitled').substring(0, 70))}-${page.slugId}`;
    const url = space?.slug
      ? `${baseUrl}/s/${space.slug}/p/${pageSlug}`
      : `${baseUrl}/p/${pageSlug}`;

    const markdown = sendContent
      ? await this.exportService.exportPage(ExportFormat.Markdown, page)
      : undefined;

    const body = buildFastnEvent(event, page as any, {
      customer: { id: fastnEndOrgId(workspace.id), name: workspace.name },
      url,
      markdown,
    });

    const result = await this.fastnService.sendEvent(workspace.id, body);
    if (result === 'retry') {
      throw new Error(`fastn delivery of ${event} will be retried`);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job) {
    this.logger.warn(
      `${job.name} failed (attempt ${job.attemptsMade}): ${job.failedReason}`,
    );
  }
}
