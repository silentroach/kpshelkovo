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
  TARIFF_ORDER_2026_URL,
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
import type { Estimate, EstimateDisplayValue } from './schema';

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

  return md.link(absoluteUrl(ref.pdf_url), `${ref.pdf}.pdf, стр. ${ref.page}${fragment}`);
};

const sourcePhrasing = (
  refs: readonly ReturnType<typeof buildReglamentPayload>['source_refs'][number][]
): MarkdownPhrasingNodes =>
  refs.flatMap((ref, index) => [
    ...(index > 0 ? [md.text('; ')] : []),
    source(ref),
    ...(ref.note ? [md.text(` (${ref.note})`)] : [])
  ]);

const measure = (label: string, item?: EstimateDisplayValue): string =>
  item ? `; ${item.label ?? label}, ${item.unit}: ${formatReglamentNumber(item.value)}` : '';

const percent = (rate: number): string => `${formatReglamentNumber(rate * 100)}%`;

const reglamentRow = (
  row: ReturnType<typeof buildReglamentPayload>['sections'][number]['rows'][number]
): MarkdownListItem => {
  const { base, frequency, price } = row.baseline;

  return md.listItem([
    md.paragraph([
      md.text(
        `${row.title}: ${formatReglamentTariff(row.baseline.tariff_per_sotka_month)}; ${formatReglamentAnnualMoney(row.baseline.annual_gross)}`
      ),
      md.text(
        measure('объём', base) + measure('периодичность', frequency) + measure('цена', price)
      ),
      md.text('; источники: '),
      ...sourcePhrasing(row.source_refs)
    ]),
    ...(row.description ? [md.paragraph(row.description)] : []),
    ...(row.children?.length ? [md.list(row.children.map(reglamentRow))] : [])
  ]);
};

export function buildReglamentMarkdown(estimate: Estimate): string {
  const payload = buildReglamentPayload(estimate);

  return serialize([
    md.heading(1, payload.title),
    md.paragraph([
      md.text('С 1 марта 2026 года ОК Комфорт начисляет жителям '),
      md.link(absoluteUrl('/815/compare/settlements/shelkovo/'), 'Шелково'),
      md.text(' 815 ₽ за сотку в месяц по '),
      md.link(TARIFF_ORDER_2026_URL, 'приказу № SH-1/2026 (PDF)'),
      md.text('.')
    ]),
    md.paragraph([
      md.text('Здесь и в поле '),
      md.inlineCode('tariff_per_sotka_month'),
      md.text(' в JSON тариф указан в рублях за сотку в месяц.')
    ]),
    md.heading(2, 'Главные URL'),
    md.list([
      linkedUrlRow('Обзор регламента', reglamentUrl()),
      linkedUrlRow('Полный регламент', reglamentFullMarkdownUrl()),
      linkedUrlRow('Услуги по договору', '/kb/ok/service-list/'),
      linkedUrlRow('Аномалии сметы: калькулятор тарифа', reglamentScenariosUrl()),
      linkedUrlRow('Условия расчёта и источники в Markdown', reglamentScenariosMarkdownUrl()),
      linkedUrlRow('JSON сметы', reglamentEstimate2026DataUrl()),
      linkedUrlRow('JSON Schema', reglamentEstimate2026SchemaUrl()),
      linkedUrlRow('OpenAPI', reglamentEstimate2026OpenApiUrl()),
      linkedUrlRow('Каталог API', reglamentApiCatalogUrl()),
      linkedUrlRow('llms.txt', reglamentLlmsUrl()),
      ...payload.sources.map((item) => linkedUrlRow(`Исходный PDF ${item.pdf}.pdf`, item.pdf_url))
    ]),
    md.heading(2, 'Итоги сметы'),
    md.paragraph(
      'Тариф по смете складывается из месячных ставок по семи разделам. В приказе ОК не объяснила, почему начисляет меньше, чем получилось по смете.'
    ),
    md.paragraph([
      md.text('В JSON итоги сметы и её разделов записаны в поле '),
      md.inlineCode('official'),
      md.text(', исходные значения каждой строки в поле '),
      md.inlineCode('baseline'),
      md.text('.')
    ]),
    md.list([
      row('Затраты за год', formatReglamentAnnualMoney(payload.official.annual_gross)),
      row('Тариф по смете', formatReglamentTariff(payload.official.tariff_per_sotka_month)),
      row('Тарифицируемая площадь', `${formatReglamentNumber(payload.tariff_area_sotki)} сотки`),
      row('Источники', sourcePhrasing(payload.source_refs))
    ]),
    md.heading(2, 'Коэффициенты сметы'),
    md.list([
      row('Страховые взносы', percent(payload.coefficients.insurance_rate)),
      row('Накладные расходы', percent(payload.coefficients.overhead_rate)),
      row('Плановая прибыль', percent(payload.coefficients.profit_rate)),
      row('Надбавка по УСН', percent(payload.coefficients.usn_rate)),
      row('НДС', percent(payload.coefficients.vat_rate))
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
        row('Источники раздела', sourcePhrasing(section.source_refs)),
        ...section.rows.map(reglamentRow)
      ])
    ])
  ]);
}
