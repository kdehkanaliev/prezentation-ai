import { PDFParse } from 'pdf-parse';
import {
  PdfExtractionResult,
  PdfTextExtractor,
} from '../types/content-extractors.interface';

export class PdfParseTextExtractor implements PdfTextExtractor {
  async extract(buffer: Buffer): Promise<PdfExtractionResult> {
    const parser = new PDFParse({
      data: new Uint8Array(buffer),
      verbosity: 0,
    });

    try {
      const result = await parser.getText({ pageJoiner: '\n' });

      return {
        text: result.text.trim(),
        pages: result.pages
          .map((page) => ({ pageNumber: page.num, text: page.text.trim() }))
          .filter((page) => page.text.length > 0),
      };
    } finally {
      await parser.destroy();
    }
  }
}
