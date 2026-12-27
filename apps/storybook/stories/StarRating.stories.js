import StarRating from './StarRating.astro';

const example = (usage) => `---
import StarRating from '@shelkovo/ui/StarRating.astro';
---
<div class="rating">
  ${usage}
</div>
<style>
  .rating {
    --color-star: oklch(69% 0.12 84);
    --color-border-strong: oklch(62.72% 0.023 140.9);
  }
</style>`;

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
          'Показывает оценку от 1 до 5. Собственных событий нет. Между звёздами всегда 2 px. Тема задаёт цвет пустых звёзд через `--color-border-strong` и цвет заполненных в обычном варианте через `--color-star`.'
      },
      source: {
        language: 'html',
        code: example('<StarRating rating={2} />')
      }
    }
  },
  args: { rating: 3, compact: false },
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
      description: 'Уменьшает звёзды с 1.25rem до 0.875rem и приглушает цвет заполнения.',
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

export const Standard = { name: 'Обычный', args: { rating: 2 } };
export const Compact = {
  name: 'Компактный',
  args: { compact: true },
  parameters: { docs: { source: { code: example('<StarRating rating={3} compact />') } } }
};
