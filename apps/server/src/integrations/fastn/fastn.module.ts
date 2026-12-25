import { Module } from '@nestjs/common';
import { ExportModule } from '../export/export.module';
import { FastnController } from './fastn.controller';
import { FastnService } from './fastn.service';
import { FastnListener } from './fastn.listener';
import { FastnProcessor } from './fastn.processor';

@Module({
  imports: [ExportModule],
  controllers: [FastnController],
  providers: [FastnService, FastnListener, FastnProcessor],
})
export class FastnModule {}
