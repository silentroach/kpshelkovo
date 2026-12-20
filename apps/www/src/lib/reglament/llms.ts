import { md } from '@shelkovo/markdown';

import { compareLlmsPath } from '@/compare/lib/public-surface';
import { llmsSection, markdownLinkItem, serializeLlmsDocument } from '@/lib/markdown/llms-document';

import { absoluteUrl } from '../site';
import {
  reglamentApiCatalogUrl,
  reglamentEstimateDetails2026DataUrl,
  reglamentEstimateDetailsMarkdownUrl,
  reglamentEstimate2026DataUrl,
  reglamentFull2026DataUrl,
  reglamentFullMarkdownUrl,
  reglamentMarkdownUrl,
  reglamentScenariosMarkdownUrl,
  reglamentScenariosUrl,
  reglamentServicesMarkdownUrl
} from './routes';

export const build = (): string =>
  serializeLlmsDocument({
    title: 'Регламент и смета Шелково',
    summary:
      'Обоснование тарифа по смете 2026: услуги, имущество, ресурсы и расчет с подтверждающими документами.',
    introduction: [
      md.paragraph(
        'ОК Комфорт начисляет 815 ₽ за сотку в месяц. По смете получается 902,07 ₽. Калькулятор показывает, как меняется расчёт по смете при разных условиях. Начисления жителям он не пересчитывает.'
      )
    ],
    sections: [
      llmsSection('Разобраться в расчете', [
        md.list([
          markdownLinkItem(
            'Смета в Markdown',
            absoluteUrl(reglamentMarkdownUrl()),
            'официальные и пересчитанные итоги, формулы, строки и источники. Здесь объяснены различия итогов и ограничения расчета.'
          ),
          markdownLinkItem(
            'Полный регламент',
            absoluteUrl(reglamentFullMarkdownUrl()),
            'индекс имущества, услуг, периодичности, сопоставлений со сметой и проверок; подробности в тематических Markdown-файлах.'
          ),
          markdownLinkItem(
            'Детальная смета',
            absoluteUrl(reglamentEstimateDetailsMarkdownUrl()),
            'индекс работ, материалов, машин, труда и контрольных итогов со ссылками на документы.'
          ),
          markdownLinkItem(
            'Услуги регламента',
            absoluteUrl(reglamentServicesMarkdownUrl()),
            'перечень работ и их периодичность.'
          ),
          markdownLinkItem(
            'Аномалии сметы',
            absoluteUrl(reglamentScenariosUrl()),
            'калькулятор тарифа в браузере. Можно изменить площадь и частоту полива, ставки оплаты труда и учёт прибыли.'
          ),
          markdownLinkItem(
            'Аномалии сметы в Markdown',
            absoluteUrl(reglamentScenariosMarkdownUrl()),
            'исходные условия, пояснения и источники для проверки расчёта.'
          ),
          markdownLinkItem(
            'Сравнение тарифов поселков',
            absoluteUrl(compareLlmsPath()),
            'исходные поселковые платежи и их нормализация; у этих чисел другое назначение, чем у расчетных затрат сметы.'
          )
        ])
      ]),
      llmsSection('Обработать данные и проверить связи', [
        md.list([
          markdownLinkItem(
            'JSON агрегированной сметы',
            absoluteUrl(reglamentEstimate2026DataUrl()),
            [
              md.text('все разделы и строки; '),
              md.inlineCode('official'),
              md.text(' хранит итоги из документа, '),
              md.inlineCode('computed'),
              md.text(' хранит расчёт без изменений, '),
              md.inlineCode('formulas'),
              md.text(' и '),
              md.inlineCode('caveats'),
              md.text(' объясняют расчет.')
            ]
          ),
          markdownLinkItem(
            'JSON полного регламента',
            absoluteUrl(reglamentFull2026DataUrl()),
            'имущество, услуги, сопоставления со строками сметы и расчетные допущения.'
          ),
          markdownLinkItem(
            'JSON детальной сметы',
            absoluteUrl(reglamentEstimateDetails2026DataUrl()),
            [
              md.text(
                'работы и ресурсы, источники, контрольные итоги и вопросы для проверки. Связи со строками и услугами объяснены в '
              ),
              md.link(
                absoluteUrl(reglamentEstimateDetailsMarkdownUrl()),
                'индексе детальной сметы'
              ),
              md.text('.')
            ]
          ),
          markdownLinkItem(
            'Каталог API регламента',
            absoluteUrl(reglamentApiCatalogUrl()),
            'контракты лент, схемы и OpenAPI.'
          ),
          markdownLinkItem(
            'Как выбрать источник на сайте',
            absoluteUrl('/.well-known/agent-skills/site-sections/SKILL.md'),
            'когда обращаться к смете, сравнению, документам и другим разделам.'
          )
        ])
      ])
    ]
  });
