import { createMarkdownDocument, md, serializeMarkdownDocument } from '@shelkovo/markdown';

import { transformContentEmphasis } from '@/lib/markdown/content-emphasis';
import { parseTelegramCompanionFragment } from '@/lib/markdown/telegram-embeds-companion';
import { newsMarkdownUrl } from '@/lib/news/routes';
import type { NewsArticle } from '@/lib/news/types';
import { formatNewsDate } from '@/lib/news/view';
import { absoluteUrl } from '@/lib/site';

import { storiesMarkdownUrl, storiesUrl } from './routes';
import type { NewsStoryPage } from './types';
import { storyStatusLabel } from './view';

const storyLine = ({ story, latestPublishedIso }: NewsStoryPage) =>
  md.listItem([
    md.paragraph([
      md.link(absoluteUrl(story.markdownUrl), story.title),
      md.text(`. ${storyStatusLabel(story.status)}.`)
    ]),
    md.paragraph(story.summary),
    md.paragraph(`Последняя новость: ${formatNewsDate(latestPublishedIso)}.`)
  ]);

const articleLine = (article: NewsArticle) =>
  md.listItem([
    md.paragraph([
      md.link(absoluteUrl(article.markdownUrl), article.title),
      md.text(
        `. ${formatNewsDate(article.publishedIso)}${article.time ? `, ${article.time}` : ''}.`
      )
    ]),
    md.paragraph(article.summary)
  ]);

export const buildStoriesMarkdown = (pages: readonly NewsStoryPage[]): string =>
  serializeMarkdownDocument(
    createMarkdownDocument({
      frontmatter: {
        title: 'Истории новостей',
        url: absoluteUrl(storiesUrl()),
        markdownUrl: absoluteUrl(storiesMarkdownUrl())
      },
      children: [
        md.heading(1, 'Истории новостей'),
        md.paragraph('Редакционные сводки и полная хронология связанных новостей.'),
        md.list(
          pages.length > 0 ? pages.map(storyLine) : [md.listItem('Истории пока не опубликованы.')]
        ),
        md.paragraph([md.link(absoluteUrl(newsMarkdownUrl()), 'Новости')])
      ]
    })
  );

export const buildStoryMarkdown = ({ story, articles }: NewsStoryPage): string =>
  serializeMarkdownDocument(
    createMarkdownDocument({
      frontmatter: {
        id: story.id,
        title: story.title,
        summary: story.summary,
        status: story.status,
        asOf: story.asOf,
        url: absoluteUrl(story.url),
        markdownUrl: absoluteUrl(story.markdownUrl)
      },
      children: [
        md.heading(1, story.title),
        md.paragraph(story.summary),
        md.paragraph(`Статус: ${storyStatusLabel(story.status)}.`),
        md.heading(2, 'Что известно'),
        md.paragraph(`По состоянию на ${formatNewsDate(story.asOf)}.`),
        ...transformContentEmphasis(
          parseTelegramCompanionFragment(story.body, `story "${story.id}" body`),
          'markdown'
        ),
        md.heading(2, 'Новости истории'),
        md.list(articles.map(articleLine)),
        md.list([
          md.listItem([md.paragraph([md.link(absoluteUrl(storiesMarkdownUrl()), 'Все истории')])]),
          md.listItem([md.paragraph([md.link(absoluteUrl(newsMarkdownUrl()), 'Новости')])])
        ])
      ]
    })
  );
