// На window обработчики popstate могут выполняться в порядке регистрации
// даже с capture. Подключаем до ClientRouter, в том числе при входе с другой страницы.
let handler: ((event: PopStateEvent) => void) | undefined;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => handler?.(event), true);
}

export function handleLocalHistory(callback: (event: PopStateEvent) => void) {
  handler = callback;
  return () => {
    if (handler === callback) {
      handler = undefined;
    }
  };
}
