import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { catalog } from '@/lib/discovery';
import { build as buildRootLlms } from '@/lib/llms';
import { openapi, schema } from '@/lib/news/discovery';
import { build as buildNewsLlms } from '@/lib/news/llms';
import * as news from '@/lib/news/load';
import { newsArticleEntry, newsArchiveSummaryEntries } from '@/lib/news/load.test-helper';
import { toNewsPublicPayload } from '@/lib/news/public-dto';
import { newsPublicPayloadSchema } from '@/lib/news/public-schema';
import { llmsPathForPage, publicSurfaceRegistry } from '@/lib/public-surface';
import { absoluteUrl } from '@/lib/site';
import { GET as getStoryMarkdown, getStaticPaths } from '@/pages/stories/[id]/index.md';
import { GET as getStoriesMarkdown } from '@/pages/stories/index.md';

import { buildStoriesMarkdown, buildStoryMarkdown } from '../markdown';
import type { NewsStory } from '../types';

const story: NewsStory = {
  id: 'water',
  title: 'Водоснабжение',
  summary: 'Проверка нового источника.',
  status: 'ongoing',
  body: 'Проверка продолжается.',
  url: '/stories/water/',
  markdownUrl: '/stories/water/index.md'
};
const entries = [
  newsArticleEntry({
    id: '2024/05/start',
    title: 'Начало проверки',
    summary: 'Взяли пробы воды.',
    date: '01.05.2024 12:00',
    stories: [story.id]
  }),
  newsArticleEntry({
    id: '2024/05/update',
    title: 'Продолжение проверки',
    summary: 'Получили результаты.',
    date: '02.05.2024 10:00',
    stories: [story.id]
  }),
  newsArticleEntry({
    id: '2024/05/other',
    title: 'Другая новость',
    summary: 'Без связи с историей.',
    date: '02.05.2024 12:00'
  })
];
const data = news.buildNewsDataset(
  [{ id: 'ig', data: { name: 'Редакция', kind: 'editorial' } }],
  entries,
  newsArchiveSummaryEntries(entries),
  { stories: [story] }
);

afterEach(() => vi.restoreAllMocks());

describe('stories public contract', () => {
  it('omits a single-article draft from the feed and Markdown routes', async () => {
    const draftEntries = entries.slice(0, 1);
    const draft = news.buildNewsDataset(
      [{ id: 'ig', data: { name: 'Редакция', kind: 'editorial' } }],
      draftEntries,
      newsArchiveSummaryEntries(draftEntries),
      { stories: [story] }
    );
    vi.spyOn(news, 'loadNewsData').mockResolvedValue(draft);

    expect(await getStaticPaths()).toEqual([]);
    expect(await (await getStoriesMarkdown({} as never)).text()).not.toContain(story.markdownUrl);
    const payload = newsPublicPayloadSchema.parse(
      JSON.parse(JSON.stringify(toNewsPublicPayload(draft)))
    );
    expect(payload.articles[0]).not.toHaveProperty('stories');
  });

  it('publishes compact absolute refs, omits absent refs and keeps news publication freshness', () => {
    const payload = newsPublicPayloadSchema.parse(
      JSON.parse(JSON.stringify(toNewsPublicPayload(data)))
    );
    expect({
      stories: payload.articles.find((article) => article.id === '2024/05/start')?.stories,
      updatedAt: payload.updated_at
    }).toMatchInlineSnapshot(`
      {
        "stories": [
          {
            "id": "water",
            "markdownUrl": "https://kpshelkovo.online/stories/water/index.md",
            "status": "ongoing",
            "title": "Водоснабжение",
            "url": "https://kpshelkovo.online/stories/water/",
          },
        ],
        "updatedAt": "2024-05-02T12:00:00+03:00",
      }
    `);
    expect(payload.articles.find((article) => article.id === '2024/05/other')).not.toHaveProperty(
      'stories'
    );
    expect(JSON.stringify(payload)).not.toMatch(/apps\/www|src\/data/u);
  });

  it('exposes the same story schema in standalone JSON Schema and OpenAPI', () => {
    const definitions = z.object({
      article: z.object({
        required: z.array(z.string()),
        properties: z.object({
          stories: z.object({
            type: z.literal('array'),
            items: z.object({ $ref: z.string() })
          })
        })
      }),
      storyRef: z
        .object({
          required: z.array(z.string()),
          properties: z
            .object({
              status: z.object({ enum: z.array(z.string()) }),
              url: z.object({ format: z.literal('uri') }),
              markdownUrl: z.object({ format: z.literal('uri') })
            })
            .passthrough()
        })
        .passthrough()
    });
    const standalone = z.object({ $defs: definitions }).parse(schema('https://example.com'));
    const api = z
      .object({
        components: z.object({
          schemas: z.object({ NewsArticlesPayload: z.object({ $defs: definitions }) })
        })
      })
      .parse(openapi('https://example.com'));
    expect(standalone.$defs.article.required).not.toContain('stories');
    expect(standalone.$defs.article.properties.stories.items.$ref).toBe('#/$defs/storyRef');
    expect(
      api.components.schemas.NewsArticlesPayload.$defs.article.properties.stories.items.$ref
    ).toBe('#/components/schemas/NewsArticlesPayload/$defs/storyRef');
    expect(api.components.schemas.NewsArticlesPayload.$defs.storyRef).toEqual(
      standalone.$defs.storyRef
    );
    expect(standalone.$defs.storyRef.required).toEqual([
      'id',
      'title',
      'status',
      'url',
      'markdownUrl'
    ]);
  });

  it('registers only HTML and Markdown pairs and discovers them through the root guide', () => {
    const surfaces = publicSurfaceRegistry.surfacesByOwner('stories');
    expect(
      surfaces.map((surface) => [
        surface.id,
        surface.path ?? surface.routePattern,
        surface.mediaType
      ])
    ).toMatchInlineSnapshot(`
        [
          [
            "stories:index",
            "/stories/",
            "text/html",
          ],
          [
            "stories:index-markdown",
            "/stories/index.md",
            "text/markdown",
          ],
          [
            "stories:detail",
            "/stories/:id/",
            "text/html",
          ],
          [
            "stories:detail-markdown",
            "/stories/:id/index.md",
            "text/markdown",
          ],
        ]
      `);
    for (const path of ['/stories/', '/stories/water/', '/stories/water/index.md']) {
      expect(llmsPathForPage(path)).toBe('/llms.txt');
    }
    for (const document of [
      buildRootLlms(),
      buildNewsLlms(),
      JSON.stringify(catalog(absoluteUrl('/')))
    ]) {
      expect(document).toContain(absoluteUrl('/stories/index.md'));
      expect(document).not.toMatch(/\/stories\/(?:llms\.txt|stories\.json)|apps\/www|src\/data/u);
    }
  });

  it('renders both endpoints from the aggregate dataset with the resolved chronology', async () => {
    vi.spyOn(news, 'loadNewsData').mockResolvedValue(data);
    const paths = await getStaticPaths();
    const [path] = paths;
    if (!path) {
      throw new Error('static story path missing');
    }
    expect(paths.map((entry) => entry.params)).toEqual([{ id: story.id }]);
    const response = await getStoryMarkdown({ props: path.props } as never);
    const index = await getStoriesMarkdown({} as never);
    expect(await response.text()).toBe(buildStoryMarkdown(path.props.page));
    expect(await index.text()).toBe(buildStoriesMarkdown(paths.map((entry) => entry.props.page)));
    for (const result of [response, index]) {
      expect({
        contentType: result.headers.get('Content-Type'),
        robots: result.headers.get('X-Robots-Tag')
      }).toMatchInlineSnapshot(`
        {
          "contentType": "text/markdown; charset=utf-8",
          "robots": "noindex, follow",
        }
      `);
    }
  });
});
