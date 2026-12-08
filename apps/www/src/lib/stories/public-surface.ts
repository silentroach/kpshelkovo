import type { PublicSurfaceSlice } from '@/lib/public-surface/types';

import { storiesMarkdownUrl, storiesUrl, storyMarkdownUrl, storyUrl } from './routes';

export const storiesPublicSurfaceSlice = {
  owner: {
    id: 'stories',
    label: 'Ход событий',
    entryPath: storiesUrl()
  },
  surfaces: [
    {
      id: 'stories:index',
      label: 'Ход событий',
      path: storiesUrl(),
      mediaType: 'text/html',
      cacheClass: 'html',
      discoveryRoles: ['section-entry'],
      catalogRole: 'anchor'
    },
    {
      id: 'stories:index-markdown',
      label: 'Ход событий в Markdown',
      path: storiesMarkdownUrl(),
      mediaType: 'text/markdown',
      cacheClass: 'markdown',
      discoveryRoles: ['markdown-companion'],
      catalogRole: 'item'
    },
    {
      id: 'stories:detail',
      label: 'Подборка публикаций',
      routePattern: storyUrl(':id'),
      mediaType: 'text/html',
      cacheClass: 'html',
      discoveryRoles: ['detail-page']
    },
    {
      id: 'stories:detail-markdown',
      label: 'Подборка публикаций в Markdown',
      routePattern: storyMarkdownUrl(':id'),
      mediaType: 'text/markdown',
      cacheClass: 'markdown',
      discoveryRoles: ['markdown-companion']
    }
  ]
} satisfies PublicSurfaceSlice;
