import { count } from '@shelkovo/format';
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

const storyLine = ({ story, articles, latestPublishedIso }: NewsStoryPage) =>
  md.listItem([
    md.paragraph([
      md.link(absoluteUrl(story.markdownUrl), story.title),
      md.text(`. ${storyStatusLabel(story.status)}.`)
    ]),
    md.paragraph(story.summary),
    md.paragraph(
      `${formatNewsDate(latestPublishedIso)}. ${count(articles.length, ['новость', 'новости', 'новостей'])}.`
    )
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
        title: 'Ход событий',
        url: absoluteUrl(storiesUrl()),
        markdownUrl: absoluteUrl(storiesMarkdownUrl())
      },
      children: [
        md.heading(1, 'Ход событий'),
        md.list(
          pages.length > 0 ? pages.map(storyLine) : [md.listItem('Подборки пока не опубликованы.')]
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
        url: absoluteUrl(story.url),
        markdownUrl: absoluteUrl(story.markdownUrl)
      },
      children: [
        md.heading(1, story.title),
        md.paragraph(story.summary),
        md.heading(2, 'Вкратце'),
        ...transformContentEmphasis(
          parseTelegramCompanionFragment(story.body, `story "${story.id}" body`),
          'markdown'
        ),
        md.heading(2, 'Публикации'),
        md.list(articles.map(articleLine)),
        md.list([
          md.listItem([md.paragraph([md.link(absoluteUrl(storiesMarkdownUrl()), 'Ход событий')])]),
          md.listItem([md.paragraph([md.link(absoluteUrl(newsMarkdownUrl()), 'Новости')])])
        ])
      ]
    })
  );
