import type { NewsStoryStatus } from './types';

const STATUS_LABELS: Readonly<Record<NewsStoryStatus, string>> = {
  ongoing: 'Продолжается',
  completed: 'Завершена'
};

export const storyStatusLabel = (status: NewsStoryStatus): string => STATUS_LABELS[status];
