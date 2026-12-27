import StarRating from '@shelkovo/ui/StarRating.astro';

export default {
  title: 'StarRating',
  component: StarRating,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      story: { height: 'auto' },
      description: {
        component:
          'Показывает оценку от 1 до 5. Собственных событий нет. Цвета уже заданы в компоненте. [Как их изменить](?path=/docs/theme--docs).'
      },
      source: {
        language: 'html',
        code: `---
import StarRating from '@shelkovo/ui/StarRating.astro';
---
<StarRating rating={2} />`
      }
    }
  },
  args: { rating: 2, compact: false },
  argTypes: {
    rating: {
      type: { name: 'number', required: true },
      control: { type: 'range', min: 1, max: 5, step: 1 },
      description:
        'Число заполненных звёзд. Компонент сам задаёт доступное имя, например «Оценка 3 из 5».',
      table: { category: 'Свойства' }
    },
    compact: {
      type: 'boolean',
      control: 'boolean',
      description:
        'Уменьшает звёзды с 1.25rem до 0.875rem, сокращает промежуток с 2 до 1 px и приглушает заливку.',
      table: { category: 'Свойства', defaultValue: { summary: 'false' } }
    },
    class: {
      type: 'string',
      control: false,
      description: 'Дополнительный CSS-класс на корневом элементе.',
      table: { category: 'Свойства' }
    }
  }
};

export const Playground = {};
