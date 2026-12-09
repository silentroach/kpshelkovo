import winterDay from '@/assets/home/home-hero-day-winter.png';
import summerDay from '@/assets/home/home-hero-day.png';
import winterNight from '@/assets/home/home-hero-night-winter.png';
import summerNight from '@/assets/home/home-hero-night.png';

export const homePanoramas = {
  winter: { day: winterDay, night: winterNight },
  summer: { day: summerDay, night: summerNight }
} as const;
