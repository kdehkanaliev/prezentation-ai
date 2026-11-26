import { Module } from '@nestjs/common';
import { ContentRetrievalService } from './content-retrieval.service';
import { contentConfigProvider } from './content.config';
import {
  CONTENT_CONFIG,
  HTML_TEXT_EXTRACTOR,
  PDF_TEXT_EXTRACTOR,
} from './constants';
import { CheerioHtmlTextExtractor } from './providers/html-text.extractor';
import { PdfParseTextExtractor } from './providers/pdf-text.extractor';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [
    contentConfigProvider,
    {
      provide: PDF_TEXT_EXTRACTOR,
      useClass: PdfParseTextExtractor,
    },
    {
      provide: HTML_TEXT_EXTRACTOR,
      useClass: CheerioHtmlTextExtractor,
    },
    ContentRetrievalService,
  ],
  exports: [ContentRetrievalService, CONTENT_CONFIG],
})
export class ContentModule {}
