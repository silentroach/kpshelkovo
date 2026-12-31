export const isNewYear = (now: Date): boolean => {
  const date = now.toLocaleDateString('en-GB', {
    timeZone: 'Europe/Moscow',
    day: '2-digit',
    month: '2-digit'
  });
  return date === '31/12' || date === '01/01';
};

export const pickHeroScene = (
  weights: readonly number[],
  staticChance: number,
  roll: number,
  newYearFireworkIndex = -1
): number => {
  if (newYearFireworkIndex >= 0) {
    if (roll < 0.5) {
      return newYearFireworkIndex;
    }
    // Удваиваем долю снимка в оставшейся половине, чтобы сохранить общие 30%.
    const remaining = weights.map((weight, i) => (i === newYearFireworkIndex ? 0 : weight));
    return pickHeroScene(remaining, staticChance * 2, roll * 2 - 1);
  }

  if (roll < staticChance) {
    return -1;
  }

  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cumulative = 0;
  return weights.findIndex((weight) => {
    cumulative += weight;
    return roll < staticChance + ((1 - staticChance) * cumulative) / total;
  });
};

export const mountHeroScene = (
  host: HTMLElement,
  template: HTMLTemplateElement,
  image: HTMLImageElement,
  signal: AbortSignal
): void => {
  const contents = template.content.cloneNode(true);
  if (!(contents instanceof DocumentFragment)) {
    return;
  }
  const svg = contents.querySelector('svg');
  const source = svg?.querySelector('[data-scene-image]');
  if (!svg || !source) {
    return;
  }

  const wide = matchMedia('(min-width: 48rem)');
  const resize = (): void => {
    svg.setAttribute('preserveAspectRatio', wide.matches ? 'xMidYMid slice' : 'xMinYMid slice');
  };
  const syncImage = (): void => {
    source.setAttribute('href', image.currentSrc);
  };
  signal.addEventListener('abort', () => svg.remove(), { once: true });
  wide.addEventListener('change', resize, { signal });
  image.addEventListener('load', syncImage, { signal });

  syncImage();
  resize();
  host.append(contents);
};

const considered = new WeakSet<HTMLElement>();

const hydrate = async (): Promise<void> => {
  const hero = document.querySelector<HTMLElement>('[data-home-hero-mode="night"]');
  if (!hero) {
    return;
  }

  const host = hero.querySelector<HTMLElement>('[data-home-hero-scenes]');
  if (!host || considered.has(host)) {
    return;
  }
  considered.add(host);

  const image = hero.querySelector<HTMLImageElement>('[data-home-hero-image]');
  const summary = hero.querySelector<HTMLElement>('[data-home-service-summary]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!image || !summary || motion.matches) {
    return;
  }

  try {
    await image.decode();
  } catch {
    return;
  }

  if (
    !host.isConnected ||
    hero.dataset.homeHeroMode !== 'night' ||
    !summary.hidden ||
    motion.matches
  ) {
    return;
  }

  const templates = [
    ...host.querySelectorAll<HTMLTemplateElement>('template[data-home-hero-scene]')
  ];
  const weights = templates.map((template) => Number(template.dataset.weight));
  const fireworkIndex = isNewYear(new Date())
    ? templates.findIndex((template) => template.dataset.homeHeroScene === 'firework')
    : -1;
  const index = pickHeroScene(
    weights,
    Number(host.dataset.homeHeroScenes),
    Math.random(),
    fireworkIndex
  );
  const template = templates[index];
  if (!template) {
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  const stop = (): void => {
    if (motion.matches || !summary.hidden) {
      controller.abort();
    }
  };
  const watcher = new MutationObserver(stop);
  watcher.observe(summary, { attributeFilter: ['hidden'] });
  signal.addEventListener('abort', () => watcher.disconnect(), { once: true });
  document.addEventListener('astro:before-swap', () => controller.abort(), { signal });
  motion.addEventListener('change', stop, { signal });
  mountHeroScene(host, template, image, signal);
};

const run = (): void => {
  void hydrate();
};

export const installHomeHeroScenes = (): void => {
  document.addEventListener('astro:page-load', run);
  run();
};
