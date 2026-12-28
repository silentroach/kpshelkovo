import { AREAS } from '@shelkovo/data/areas';
import ShelkovoArea from '@shelkovo/ui/ShelkovoArea.astro';

export default {
  title: 'ShelkovoArea',
  component: ShelkovoArea,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      story: { height: 'auto' },
      description: {
        component:
          'Показывает иконку и короткое название части Шелково. Подпись наследует шрифт и цвет текста. Дополнительные стили не нужны. Собственных событий нет.'
      },
      source: {
        language: 'html',
        code: `---
import ShelkovoArea from '@shelkovo/ui/ShelkovoArea.astro';
---
<ShelkovoArea area="forest" />`
      }
    }
  },
  args: { area: 'forest' },
  argTypes: {
    area: {
      type: { name: 'enum', value: AREAS, required: true },
      options: AREAS,
      control: 'inline-radio',
      description: 'Часть Шелково. Выбор меняет иконку и подпись вместе.',
      table: { category: 'Свойства' }
    }
  }
};

export const Playground = {};
