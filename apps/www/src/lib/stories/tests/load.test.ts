import { describe, expect, it, vi } from 'vitest';

import { createSiteMentionRegistry } from '@/lib/mentions';
import { createPersonMentionTarget } from '@/lib/people/mentions';
import { createPlaceMentionTarget } from '@/lib/places/mentions';

import { newsStoryEntry } from './story.test-helper';

const { getCollection, loadSiteMentionRegistry } = vi.hoisted(() => ({
  getCollection: vi.fn(),
  loadSiteMentionRegistry: vi.fn()
}));
vi.mock('astro:content', () => ({ getCollection }));
vi.mock('@/lib/mentions/registry', () => ({ loadSiteMentionRegistry }));

describe('news stories leaf loader', () => {
  it('loads all stories deterministically and resolves shared mentions once', async () => {
    vi.resetModules();
    getCollection.mockResolvedValue([
      newsStoryEntry('z-story'),
      { ...newsStoryEntry('a-story'), body: '@editor посетил @road.' }
    ]);
    loadSiteMentionRegistry.mockResolvedValue(
      createSiteMentionRegistry([
        createPersonMentionTarget('editor', 'Редактор'),
        createPlaceMentionTarget('road', 'Дорога')
      ])
    );
    const { loadNewsStories } = await import('../load');
    const stories = await loadNewsStories();

    expect(stories.map(({ id, body }) => ({ id, body }))).toMatchInlineSnapshot(`
      [
        {
          "body": "[Редактор](/people/editor/) посетил [Дорога](/map/road/).",
          "id": "a-story",
        },
        {
          "body": "Работы продолжаются. [Первое сообщение](/news/2026/05/road/).",
          "id": "z-story",
        },
      ]
    `);
    expect(await loadNewsStories()).toBe(stories);
    expect(getCollection.mock.calls).toEqual([['newsStories']]);
    expect(loadSiteMentionRegistry).toHaveBeenCalledOnce();
  });
});
