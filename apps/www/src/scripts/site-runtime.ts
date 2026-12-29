import { installHomeStatusHydration } from '@/lib/home/status';
import { highlightSearchTerms } from '@/lib/search/highlight';
import { installActiveVisitTracker } from '@/scripts/active-visit';
import { bindSearchDialogLoader, SEARCH_TRIGGER_SELECTOR } from '@/scripts/search-dialog-start';

interface AstroBeforePreparationEvent extends Event {
  loader: () => Promise<void>;
}

interface AstroBeforeSwapEvent extends Event {
  readonly newDocument?: Document;
}

type YandexMetrika = ((...args: readonly unknown[]) => void) & {
  a?: (readonly unknown[])[];
  l?: number;
};

declare global {
  interface Window {
    __shelkovoNavigationProgress?: boolean;
    __shelkovoSiteHeaderMenu?: boolean;
    __shelkovoSiteNavDropdowns?: boolean;
    __shelkovoSearchHighlights?: boolean;
    __shelkovoYmDeferred?: boolean;
    __shelkovoYmLoaded?: boolean;
    __shelkovoYmTransitions?: boolean;
    ym?: YandexMetrika;
  }
}

const METRIKA_SCRIPT_SRC = 'https://mc.yandex.ru/metrika/tag.js';
const HOME_HERO_FALLBACK_SELECTOR = '[data-home-hero-fallback]';
const NAVIGATION_PENDING_ATTR = 'data-site-navigation-pending';
const NAVIGATION_DELAY_MS = 50;
const SITE_HEADER_MENU_SELECTOR = 'details.site-header-menu[open]';
const SITE_NAV_DROPDOWN_SELECTOR = '[data-site-nav-dropdown]';
const SITE_NAV_DROPDOWN_BUTTON_SELECTOR = '[data-site-nav-dropdown-button]';
const SITE_NAV_DROPDOWN_MENU_SELECTOR = '[data-site-nav-dropdown-menu]';
const SITE_NAV_DESKTOP_MEDIA = '(min-width: 56rem)';

const setSiteHeaderMenuOpen = (menu: HTMLDetailsElement, isOpen: boolean): void => {
  menu.open = isOpen;
  const panel = menu.querySelector<HTMLElement>('.site-header-mobile-panel');
  if (panel) {
    panel.inert = !isOpen;
  }
};

const focusVisibleHeaderBrand = (): void => {
  document.querySelector<HTMLElement>('.site-header-brand')?.focus();
};

// A touchscreen tap can also trigger :hover when a mouse is connected.
const updateBrandHover = (event: PointerEvent): void => {
  if (event.pointerType === 'mouse' && event.currentTarget instanceof HTMLElement) {
    event.currentTarget.toggleAttribute('data-mouse-hover', event.type === 'pointerenter');
  }
};

const runWhenDocumentReady = (callback: () => void): void => {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', callback, { once: true });
    return;
  }

  callback();
};

const removeIncomingHomeHeroFallback = (event: Event): void => {
  (event as AstroBeforeSwapEvent).newDocument?.querySelector(HOME_HERO_FALLBACK_SELECTOR)?.remove();
};

const isAstroBeforePreparationEvent = (event: Event): event is AstroBeforePreparationEvent => {
  const value = event as Partial<AstroBeforePreparationEvent>;

  return typeof value.loader === 'function';
};

const metrikaId = (): number | undefined => {
  const value = document.documentElement.dataset.siteMetrikaId;
  const parsed = value ? Number(value) : undefined;

  return parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined;
};

const installMetrikaStub = (): YandexMetrika => {
  if (typeof window.ym === 'function') {
    return window.ym;
  }

  const ym: YandexMetrika = (...args) => {
    (ym.a ??= []).push(args);
  };

  ym.l = Date.now();
  window.ym = ym;

  return ym;
};

const PROFILE_URL = `${location.origin}/profile/`;
const PROFILE_PAGES = [PROFILE_URL, `${PROFILE_URL}parcels/`, `${PROFILE_URL}security/`];

const metrikaUrl = (href: string): string => {
  const [path] = href.split(/[?#]/u, 1);
  return PROFILE_PAGES.some(
    (page) => path === page || `${path}/` === page || path === `${page}index.html`
  )
    ? PROFILE_URL
    : href;
};

const loadMetrika = (id: number, initialUrl: string): void => {
  if (window.__shelkovoYmLoaded) {
    return;
  }

  window.__shelkovoYmLoaded = true;
  const ym = installMetrikaStub();
  const scriptSrc = `${METRIKA_SCRIPT_SRC}?id=${id}`;
  const hasScript = Array.from(document.scripts).some((script) => script.src === scriptSrc);

  if (!hasScript) {
    const script = document.createElement('script');

    script.async = true;
    script.src = scriptSrc;
    document.head.append(script);
  }

  ym(id, 'init', {
    accurateTrackBounce: true,
    clickmap: false,
    referrer: metrikaUrl(document.referrer),
    ssr: true,
    trackLinks: true,
    url: initialUrl,
    webvisor: false
  });
  installActiveVisitTracker(() => window.ym?.(id, 'reachGoal', '60_sec'));
};

const bindMetrikaLoader = (): void => {
  const id = metrikaId();

  if (id === undefined || window.__shelkovoYmDeferred) {
    return;
  }

  window.__shelkovoYmDeferred = true;
  installMetrikaStub();
  const initialUrl = metrikaUrl(location.href);
  const scheduleAfterLoad = (): void => {
    window.setTimeout(() => {
      // A transition during the delay already queued its own hit.
      const currentUrl = metrikaUrl(location.href);
      const involvesProfile = initialUrl === PROFILE_URL || currentUrl === PROFILE_URL;
      loadMetrika(id, involvesProfile ? initialUrl : currentUrl);
    }, 1000);
  };

  if (document.readyState === 'complete') {
    scheduleAfterLoad();
    return;
  }

  window.addEventListener('load', scheduleAfterLoad, { once: true });
};

const bindMetrikaTransitions = (): void => {
  const id = metrikaId();

  if (id === undefined || window.__shelkovoYmTransitions) {
    return;
  }

  window.__shelkovoYmTransitions = true;
  let href = metrikaUrl(location.href);

  document.addEventListener('astro:page-load', () => {
    const nextHref = metrikaUrl(location.href);
    if (nextHref === href) {
      return;
    }

    href = nextHref;
    window.ym?.(id, 'hit', href);
  });
};

const bindNavigationProgress = (): void => {
  if (window.__shelkovoNavigationProgress) {
    return;
  }

  window.__shelkovoNavigationProgress = true;
  const root = document.documentElement;
  const show = (): void => {
    root.setAttribute(NAVIGATION_PENDING_ATTR, '');
    document.body?.setAttribute('aria-busy', 'true');
  };
  const hide = (): void => {
    root.removeAttribute(NAVIGATION_PENDING_ATTR);
    document.body?.removeAttribute('aria-busy');
  };

  document.addEventListener('astro:before-preparation', (event) => {
    if (!isAstroBeforePreparationEvent(event)) {
      return;
    }

    const loader = event.loader;
    let timer: number | undefined;

    event.loader = async () => {
      timer = window.setTimeout(show, NAVIGATION_DELAY_MS);

      try {
        await loader();
      } finally {
        if (timer !== undefined) {
          window.clearTimeout(timer);
        }

        hide();
      }
    };
  });
  document.addEventListener('astro:page-load', hide);
  window.addEventListener('pageshow', hide);
};

const bindSiteNavDropdown = (dropdown: HTMLElement): void => {
  if (dropdown.dataset.siteNavDropdownHydrated) {
    return;
  }

  const button = dropdown.querySelector(SITE_NAV_DROPDOWN_BUTTON_SELECTOR);
  const menu = dropdown.querySelector(SITE_NAV_DROPDOWN_MENU_SELECTOR);
  if (!(button instanceof HTMLButtonElement) || !(menu instanceof HTMLElement)) {
    return;
  }

  dropdown.dataset.siteNavDropdownHydrated = 'true';
  const controller = new AbortController();
  const { signal } = controller;

  const setOpen = (isOpen: boolean): void => {
    // Наведение мыши, в отличие от клика, не закрывает popover автоматически.
    if (isOpen) {
      document.getElementById('account-menu')?.hidePopover();
    }
    dropdown.toggleAttribute('data-open', isOpen);
    button.setAttribute('aria-expanded', String(isOpen));
    menu.inert = !isOpen;
  };

  setOpen(false);

  button.addEventListener('click', () => setOpen(!dropdown.hasAttribute('data-open')), { signal });

  dropdown.addEventListener(
    'pointerenter',
    (event) => {
      if (
        event.pointerType !== 'mouse' ||
        !window.matchMedia('(hover: hover) and (pointer: fine)').matches
      ) {
        return;
      }

      setOpen(true);
    },
    { signal }
  );

  dropdown.addEventListener(
    'pointerleave',
    (event) => {
      if (event.pointerType !== 'mouse') {
        return;
      }

      if (!dropdown.contains(document.activeElement)) {
        setOpen(false);
      }
    },
    { signal }
  );

  dropdown.addEventListener(
    'focusout',
    (event) => {
      if (event.relatedTarget instanceof Node && dropdown.contains(event.relatedTarget)) {
        return;
      }

      setOpen(false);
    },
    { signal }
  );

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!dropdown.hasAttribute('data-open')) {
        return;
      }

      if (event.target instanceof Node && dropdown.contains(event.target)) {
        return;
      }

      setOpen(false);
    },
    { signal }
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !dropdown.hasAttribute('data-open')) {
        return;
      }

      const restoreFocus =
        dropdown.contains(document.activeElement) ||
        (event.target instanceof Node && dropdown.contains(event.target));
      setOpen(false);
      if (restoreFocus) {
        button.focus();
      }
    },
    { signal }
  );

  document.addEventListener('astro:before-swap', () => controller.abort(), {
    once: true,
    signal
  });

  menu.addEventListener(
    'click',
    (event) => {
      if (event.target instanceof Element && event.target.closest('a')) {
        if (menu.contains(document.activeElement)) {
          button.focus();
        }
        setOpen(false);
      }
    },
    { signal }
  );

  window.matchMedia(SITE_NAV_DESKTOP_MEDIA).addEventListener(
    'change',
    () => {
      if (dropdown.contains(document.activeElement)) {
        focusVisibleHeaderBrand();
      }
      setOpen(false);
    },
    { signal }
  );
};

const bindSiteNavDropdowns = (): void => {
  document.querySelectorAll(SITE_NAV_DROPDOWN_SELECTOR).forEach((dropdown) => {
    if (dropdown instanceof HTMLElement) {
      bindSiteNavDropdown(dropdown);
    }
  });
};

const installSiteNavDropdowns = (): void => {
  const bind = (): void => bindSiteNavDropdowns();

  if (window.__shelkovoSiteNavDropdowns) {
    bind();
    return;
  }

  window.__shelkovoSiteNavDropdowns = true;
  runWhenDocumentReady(bind);
  document.addEventListener('astro:after-swap', bind);
  document.addEventListener('astro:page-load', bind);
};

const bindSiteHeaderMenu = (): void => {
  const hydrate = (): void => {
    const brand = document.querySelector<HTMLElement>('.site-header-brand');
    brand?.addEventListener('pointerenter', updateBrandHover);
    brand?.addEventListener('pointerleave', updateBrandHover);

    document.querySelectorAll<HTMLDetailsElement>('details.site-header-menu').forEach((menu) => {
      menu.dataset.siteHeaderMenuHydrated = 'true';
      setSiteHeaderMenuOpen(menu, menu.open);
    });
  };
  if (window.__shelkovoSiteHeaderMenu) {
    return;
  }

  window.__shelkovoSiteHeaderMenu = true;
  // CSS may clear focus before the media-query change handler runs.
  document.addEventListener(
    'blur',
    (event) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.isConnected ||
        event.relatedTarget ||
        document.activeElement !== document.body ||
        !document.hasFocus()
      ) {
        return;
      }
      const navigation = event.target.closest(
        '.site-header-mobile-actions, .site-header-desktop-nav'
      );
      if (navigation && getComputedStyle(navigation).display === 'none') {
        focusVisibleHeaderBrand();
      }
    },
    true
  );
  runWhenDocumentReady(hydrate);
  document.addEventListener('astro:page-load', hydrate);
  window.matchMedia(SITE_NAV_DESKTOP_MEDIA).addEventListener('change', () => {
    document.querySelectorAll<HTMLDetailsElement>(SITE_HEADER_MENU_SELECTOR).forEach((menu) => {
      if (menu.contains(document.activeElement)) {
        focusVisibleHeaderBrand();
      }
      setSiteHeaderMenuOpen(menu, false);
    });
  });
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }

    document.querySelectorAll<HTMLDetailsElement>(SITE_HEADER_MENU_SELECTOR).forEach((menu) => {
      if (!menu.contains(target)) {
        setSiteHeaderMenuOpen(menu, false);
      }
    });
  });

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }

    const summary = event.target.closest('details.site-header-menu > summary');
    const menu = summary?.parentElement;
    if (menu instanceof HTMLDetailsElement) {
      event.preventDefault();
      setSiteHeaderMenuOpen(menu, !menu.open);
      return;
    }

    const link = event.target.closest('details.site-header-menu a');
    if (!link && !event.target.closest(SEARCH_TRIGGER_SELECTOR)) {
      return;
    }

    document.querySelectorAll<HTMLDetailsElement>(SITE_HEADER_MENU_SELECTOR).forEach((menu) => {
      if (link && menu.contains(document.activeElement)) {
        menu.querySelector<HTMLElement>(':scope > summary')?.focus();
      }
      setSiteHeaderMenuOpen(menu, false);
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.key !== 'Escape') {
      return;
    }

    const menu = document.querySelector<HTMLDetailsElement>(SITE_HEADER_MENU_SELECTOR);
    if (!menu?.open) {
      return;
    }

    const eventTargetIsInsideMenu = event.target instanceof Node && menu.contains(event.target);
    const focusIsInsideMenu = menu.contains(document.activeElement);
    if (!eventTargetIsInsideMenu && !focusIsInsideMenu) {
      return;
    }

    setSiteHeaderMenuOpen(menu, false);
    menu.querySelector<HTMLElement>(':scope > summary')?.focus();
  });
};

const installSearchHighlights = (): void => {
  if (window.__shelkovoSearchHighlights) {
    return;
  }

  window.__shelkovoSearchHighlights = true;
  let highlightedHref: string | undefined;
  const highlight = (): void => {
    const href = location.href;
    if (document.querySelector('[data-search-highlight-manual]')) {
      highlightedHref = undefined;
      return;
    }
    if (highlightedHref === href) {
      return;
    }

    highlightedHref = href;
    void highlightSearchTerms(href).catch(() => {
      if (highlightedHref === href) {
        highlightedHref = undefined;
      }
    });
  };

  runWhenDocumentReady(highlight);
  document.addEventListener('astro:page-load', highlight);
};

bindNavigationProgress();
document.addEventListener('astro:before-swap', removeIncomingHomeHeroFallback);
bindSiteHeaderMenu();
bindSearchDialogLoader();
installSiteNavDropdowns();
runWhenDocumentReady(() => installHomeStatusHydration());
bindMetrikaLoader();
bindMetrikaTransitions();
installSearchHighlights();
