import {
  createMarkdownDocument,
  md,
  parseMarkdownFragment,
  serializeMarkdownDocument
} from '@shelkovo/markdown';
import type { APIRoute } from 'astro';

import { preprocessSiteMarkdownContent } from '@/lib/markdown/render';
import { createMarkdownResponse } from '@/lib/markdown/response';
import { loadSiteMentionRegistry } from '@/lib/mentions/registry';
import { reglamentScenariosPath, reglamentUrl } from '@/lib/reglament/routes';
import {
  calculatorTitle,
  examplesNote,
  examplesTitle,
  initialResult,
  instructions,
  introduction,
  scenarioRows,
  scenarioTitle
} from '@/lib/reglament/scenario-content';
import { absoluteUrl } from '@/lib/site';

export const prerender = true;

const resolveLinks = (node: ReturnType<typeof parseMarkdownFragment>[number]): void => {
  if (node.type === 'link') {
    node.url = absoluteUrl(node.url);
  }
  if ('children' in node) {
    node.children.forEach(resolveLinks);
  }
};

export const GET: APIRoute = async () => {
  const registry = await loadSiteMentionRegistry();
  const fragment = (body: string) => {
    const prepared = preprocessSiteMarkdownContent(body, reglamentScenariosPath(), registry);
    const nodes = parseMarkdownFragment(prepared.markdown);
    nodes.forEach(resolveLinks);
    return nodes;
  };
  const document = createMarkdownDocument({
    children: [
      md.heading(1, scenarioTitle),
      md.paragraph(introduction),
      md.paragraph([md.link(absoluteUrl(reglamentUrl()), 'Регламент ОК Комфорт')]),
      md.heading(2, [md.link(absoluteUrl(reglamentScenariosPath()), calculatorTitle)]),
      md.paragraph(instructions),
      md.paragraph(
        `В исходном расчёте все галочки стоят. Разница со сметой: ${initialResult.difference} за сотку в месяц.`
      ),
      ...scenarioRows.flatMap((row) => [
        ...(row.id === 'time' ? [md.heading(2, examplesTitle), md.paragraph(examplesNote)] : []),
        md.heading(3, row.title),
        ...('checked' in row
          ? [md.paragraph(`В смете: ${row.checked}. Без галочки: ${row.unchecked}.`)]
          : []),
        ...fragment(row.body)
      ])
    ]
  });
  return createMarkdownResponse(serializeMarkdownDocument(document));
};
