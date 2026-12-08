import type { PublicSurfaceSlice } from '@/lib/public-surface/types';

import { storiesMarkdownUrl, storiesUrl, storyMarkdownUrl, storyUrl } from './routes';

export const storiesPublicSurfaceSlice = {
  owner: {
    id: 'stories',
    label: 'Истории',
    entryPath: storiesUrl()
  },
  surfaces: [
    {
      id: 'stories:index',
      label: 'Истории новостей',
      path: storiesUrl(),
      mediaType: 'text/html',
      cacheClass: 'html',
      discoveryRoles: ['section-entry'],
      catalogRole: 'anchor'
    },
    {
      id: 'stories:index-markdown',
      label: 'Истории новостей в Markdown',
      path: storiesMarkdownUrl(),
      mediaType: 'text/markdown',
      cacheClass: 'markdown',
      discoveryRoles: ['markdown-companion'],
      catalogRole: 'item'
    },
    {
      id: 'stories:detail',
      label: 'История новостей',
      routePattern: storyUrl(':id'),
      mediaType: 'text/html',
      cacheClass: 'html',
      discoveryRoles: ['detail-page']
    },
    {
      id: 'stories:detail-markdown',
      label: 'История новостей в Markdown',
      routePattern: storyMarkdownUrl(':id'),
      mediaType: 'text/markdown',
      cacheClass: 'markdown',
      discoveryRoles: ['markdown-companion']
    }
  ]
} satisfies PublicSurfaceSlice;
