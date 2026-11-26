import { load } from 'cheerio';
import { HtmlTextExtractor } from '../types/content-extractors.interface';

export class CheerioHtmlTextExtractor implements HtmlTextExtractor {
  extract(html: string): string {
    const $ = load(html);

    $('script, style, noscript, nav, header, footer, aside, form, button').remove();

    const normalize = (value: string): string =>
      value
        .replace(/\u00a0/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const main = normalize($('article').first().text());
    const body = normalize($('body').text());

    return main.length >= 200 ? main : body;
  }
}
