export const storiesUrl = (): string => '/stories/';
export const storiesMarkdownUrl = (): string => '/stories/index.md';
export const storyUrl = (id: string): string => `/stories/${id}/`;
export const storyMarkdownUrl = (id: string): string => `${storyUrl(id)}index.md`;
