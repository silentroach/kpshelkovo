import { describe, expect, it } from 'vitest';

import { createSiteMentionRegistry } from '@/lib/mentions';
import { createPersonMentionTarget } from '@/lib/people/mentions';
import { createPlaceMentionTarget } from '@/lib/places/mentions';

import { mapRawNewsStory } from '../mapper';
import { storySourceId } from '../source';
import { newsStoryEntry } from './story.test-helper';

describe('news story mapping', () => {
  it('maps editorial data and the source slug to a readonly domain snapshot', () => {
    expect(mapRawNewsStory(newsStoryEntry('road-works', 'completed'), new Map()))
      .toMatchInlineSnapshot(`
        {
          "asOf": "2026-12-08",
          "body": "Работы продолжаются. [Первое сообщение](/news/2026/05/road/).",
          "id": "road-works",
          "markdownUrl": "/stories/road-works/index.md",
          "status": "completed",
          "summary": "Ход ремонта и сроки работ.",
          "title": "Ремонт дороги",
          "url": "/stories/road-works/",
        }
      `);
  });

  it('expands people and place mentions with the shared registry', () => {
    const registry = createSiteMentionRegistry([
      createPersonMentionTarget('editor', 'Редактор'),
      createPlaceMentionTarget('road', 'Дорога')
    ]);
    const story = mapRawNewsStory(
      { ...newsStoryEntry(), body: '@editor проверил [участок дороги](@road).' },
      registry
    );

    expect(story.body).toBe('[Редактор](/people/editor/) проверил [участок дороги](/map/road/).');
  });

  it('reports an unknown mention with story context', () => {
    expect(() =>
      mapRawNewsStory({ ...newsStoryEntry(), body: 'Сообщил @unknown.' }, new Map())
    ).toThrow('news story "road-works" body contains unknown entity mention "@unknown"');
  });

  it.each([undefined, '', ' \n '])('requires a nonblank body (%j)', (body) => {
    expect(() =>
      mapRawNewsStory({ ...newsStoryEntry(), body }, new Map())
    ).toThrowErrorMatchingInlineSnapshot(`[Error: news story "road-works" body is required]`);
  });

  it.each(['Uppercase', 'nested/story', 'story.md', ' story', 'story--name', '../story'])(
    'validates the source ID before processing mentions: %s',
    (id) => {
      expect(() => mapRawNewsStory({ ...newsStoryEntry(id), body: '@unknown' }, new Map())).toThrow(
        `news story path "${id}.md"`
      );
    }
  );
});

describe('news story source identity', () => {
  it('uses the Markdown filename as the stable story ID', () => {
    expect(storySourceId('road-works-2026.md')).toBe('road-works-2026');
  });

  it.each(['story.yaml', 'story.MD', 'nested/story.md', 'Story.md', 'story name.md', '.md'])(
    'rejects invalid source paths: %s',
    (entry) => {
      expect(() => storySourceId(entry)).toThrow(`news story path "${entry}"`);
    }
  );
});
