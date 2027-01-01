import { markdownPath } from '@shelkovo/url';
export const storiesUrl = (): string => '/stories';
export const storiesMarkdownUrl = (): string => '/stories.md';
export const storyUrl = (id: string): string => `/stories/${id}`;
export const storyMarkdownUrl = (id: string): string => markdownPath(storyUrl(id));
