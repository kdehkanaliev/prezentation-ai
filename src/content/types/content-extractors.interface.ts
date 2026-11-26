export interface PdfExtractionResult {
  text: string;
  pages: Array<{ pageNumber: number; text: string }>;
}

export interface PdfTextExtractor {
  extract(buffer: Buffer): Promise<PdfExtractionResult>;
}

export interface HtmlTextExtractor {
  extract(html: string): string;
}
