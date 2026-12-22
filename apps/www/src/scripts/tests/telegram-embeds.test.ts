// @vitest-environment happy-dom

import { expect, it, vi } from 'vitest';

const loaderUrl = 'https://telegram.org/js/telegram-widget.js?24';

const renderPosts = (...posts: string[]): void => {
  document.body.innerHTML = posts
    .map(
      (post) => `
        <div class="telegram-embed">
          <div class="telegram-embed__widget">
            <blockquote class="telegram-post" data-telegram-post="${post}"></blockquote>
          </div>
          <div class="telegram-embed__fallback"><a href="https://t.me/${post}">Сообщение в Telegram</a></div>
        </div>`
    )
    .join('');
};

const pageLoad = (): void => {
  document.dispatchEvent(new Event('astro:page-load'));
};

it('scans distinct posts once per page and reconnects after Astro replaces the DOM', async () => {
  const append = vi.spyOn(document.head, 'append').mockImplementation(() => {});
  await import('../telegram-embeds');
  expect(append).not.toHaveBeenCalled();

  const completeScan = () => {
    const script = append.mock.lastCall?.[0];
    expect(script).toBeInstanceOf(HTMLScriptElement);
    if (!(script instanceof HTMLScriptElement)) {
      throw new Error('Expected the Telegram loader');
    }
    expect(script.src).toBe(loaderUrl);
    for (const placeholder of document.querySelectorAll('blockquote.telegram-post')) {
      const frame = document.createElement('iframe');
      frame.srcdoc = '';
      placeholder.replaceWith(frame);
    }
    script.dispatchEvent(new Event('load'));
  };

  renderPosts('example/1', 'example/2');
  pageLoad();
  pageLoad();
  expect(append).toHaveBeenCalledTimes(1);
  completeScan();
  pageLoad();
  expect(append).toHaveBeenCalledTimes(1);
  expect([...document.querySelectorAll('iframe')].map((frame) => frame.title))
    .toMatchInlineSnapshot(`
    [
      "Сообщение в Telegram",
      "Сообщение в Telegram",
    ]
  `);

  renderPosts();
  pageLoad();
  expect(append).toHaveBeenCalledTimes(1);
  renderPosts('example/1', 'example/2');
  pageLoad();
  expect(append).toHaveBeenCalledTimes(2);
  completeScan();
  expect(document.querySelectorAll('iframe')).toHaveLength(2);

  renderPosts('example/3');
  pageLoad();
  const blockedScript = append.mock.lastCall?.[0];
  if (!(blockedScript instanceof HTMLScriptElement)) {
    throw new Error('Expected the Telegram loader');
  }
  blockedScript.dispatchEvent(new Event('error'));
  pageLoad();
  expect(append).toHaveBeenCalledTimes(3);
  expect(document.querySelector('.telegram-embed__fallback a')).toBeTruthy();
  append.mockRestore();
});
