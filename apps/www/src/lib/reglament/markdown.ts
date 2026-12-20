import {
  createMarkdownDocument,
  md,
  serializeMarkdownDocument,
  type MarkdownPhrasingInput
} from '@shelkovo/markdown';

import { absoluteUrl } from '../site';
import { buildReglamentPayload } from './discovery';
import { formatReglamentAnnualMoney, formatReglamentNumber, formatReglamentTariff } from './format';
import {
  reglamentApiCatalogUrl,
  reglamentEstimate2026DataUrl,
  reglamentEstimate2026OpenApiUrl,
  reglamentEstimate2026SchemaUrl,
  reglamentFullMarkdownUrl,
  reglamentLlmsUrl,
  reglamentScenariosMarkdownUrl,
  reglamentScenariosUrl,
  reglamentUrl
} from './routes';
import type { Estimate } from './schema';

type MarkdownNode = Parameters<typeof createMarkdownDocument>[0]['children'][number];
type MarkdownListItem = ReturnType<typeof md.listItem>;
type MarkdownPhrasingNodes = Exclude<MarkdownPhrasingInput, string>;

const serialize = (children: readonly MarkdownNode[]): string =>
  serializeMarkdownDocument(createMarkdownDocument({ children }));

const phrase = (value: MarkdownPhrasingInput): MarkdownPhrasingNodes =>
  typeof value === 'string' ? [md.text(value)] : value;

const row = (label: string, value: MarkdownPhrasingInput): MarkdownListItem =>
  md.listItem([md.paragraph([md.text(`${label}: `), ...phrase(value)])]);

const linkedUrlRow = (label: string, url: string): MarkdownListItem => {
  const href = absoluteUrl(url);

  return md.listItem([md.paragraph([md.link(href, label)])]);
};

const source = (
  ref: ReturnType<typeof buildReglamentPayload>['source_refs'][number]
): ReturnType<typeof md.link> => {
  const fragment = ref.fragment ? `, ${ref.fragment}` : '';

  return md.link(absoluteUrl(ref.pdf_url), `${ref.pdf}.pdf, стр. ${ref.page}${fragment}`, ref.note);
};

const sourcePhrasing = (
  refs: readonly ReturnType<typeof buildReglamentPayload>['source_refs'][number][]
): MarkdownPhrasingNodes =>
  refs.flatMap((ref, index) => [...(index > 0 ? [md.text('; ')] : []), source(ref)]);

const reglamentRow = (
  row: ReturnType<typeof buildReglamentPayload>['sections'][number]['rows'][number]
): MarkdownListItem =>
  md.listItem([
    md.paragraph([
      md.text(
        `${row.title} — ${formatReglamentTariff(row.baseline.tariff_per_sotka_month)}; ${formatReglamentAnnualMoney(row.baseline.annual_gross)}; источник: `
      ),
      ...sourcePhrasing(row.source_refs)
    ]),
    ...(row.description ? [md.paragraph(row.description)] : []),
    ...(row.tags && row.tags.length > 0
      ? [
          md.paragraph(
            row.tags.flatMap((tag, index) => [
              md.text(index === 0 ? 'Теги: ' : ', '),
              md.inlineCode(tag)
            ])
          )
        ]
      : [])
  ]);

export function buildReglamentMarkdown(estimate: Estimate): string {
  const payload = buildReglamentPayload(estimate);

  return serialize([
    md.heading(1, payload.title),
    md.paragraph([
      md.text('Здесь и в поле '),
      md.inlineCode('tariff_per_sotka_month'),
      md.text(' в JSON тариф указан в рублях за сотку в месяц.')
    ]),
    md.heading(2, 'Главные URL'),
    md.list([
      linkedUrlRow('Обзор регламента', reglamentUrl()),
      linkedUrlRow('Полный регламент', reglamentFullMarkdownUrl()),
      linkedUrlRow('Аномалии сметы: калькулятор тарифа', reglamentScenariosUrl()),
      linkedUrlRow('Условия расчёта и источники в Markdown', reglamentScenariosMarkdownUrl()),
      linkedUrlRow('JSON сметы', reglamentEstimate2026DataUrl()),
      linkedUrlRow('JSON Schema', reglamentEstimate2026SchemaUrl()),
      linkedUrlRow('OpenAPI', reglamentEstimate2026OpenApiUrl()),
      linkedUrlRow('Каталог API', reglamentApiCatalogUrl()),
      linkedUrlRow('llms.txt', reglamentLlmsUrl()),
      ...payload.sources.map((item) => linkedUrlRow(`Исходный PDF ${item.pdf}.pdf`, item.pdf_url))
    ]),
    md.heading(2, 'Итог'),
    md.paragraph([
      md.inlineCode('official'),
      md.text(' хранит значения исходной сметы. В разделе '),
      md.inlineCode('computed'),
      md.text(
        ' приведён расчёт без изменений. Он сохраняет исходные суммы и округлённый тариф. Выбор условий в калькуляторе не меняет JSON.'
      )
    ]),
    md.paragraph(
      'Калькулятор делит разницу в годовых затратах на площадь участков в сотках и на 12 месяцев. Результат прибавляет к исходному тарифу. Если разделить весь годовой итог на площадь и на 12, из-за округления тариф может отличаться на копейку.'
    ),
    md.list([
      row('Официальный годовой итог', formatReglamentAnnualMoney(payload.official.annual_gross)),
      row('Официальный тариф', formatReglamentTariff(payload.official.tariff_per_sotka_month)),
      row(
        'Расчетная база в JSON',
        `${formatReglamentAnnualMoney(payload.computed.annual_gross)}; ${formatReglamentTariff(payload.computed.tariff_per_sotka_month)}`
      ),
      row('Тарифицируемая площадь', `${formatReglamentNumber(payload.tariff_area_sotki)} сотки`)
    ]),
    md.heading(2, 'Формулы'),
    md.list([
      row('Тариф', [md.inlineCode(payload.formulas.tariff_per_sotka_month)]),
      row('ФОТ', [md.inlineCode(payload.formulas.row_breakdown.fot)]),
      row('Доходы всего', [md.inlineCode(payload.formulas.row_breakdown.income)]),
      row('Сумма с НДС', [md.inlineCode(payload.formulas.row_breakdown.gross)])
    ]),
    md.heading(2, 'Ограничения'),
    md.list(payload.caveats.map((item) => md.listItem(item))),
    ...payload.sections.flatMap((section) => [
      md.heading(2, section.title),
      md.list([
        row(
          'Итог раздела',
          `${formatReglamentAnnualMoney(section.official.annual_gross)}; ${formatReglamentTariff(section.official.tariff_per_sotka_month)}`
        ),
        ...section.rows.map(reglamentRow)
      ])
    ])
  ]);
}
