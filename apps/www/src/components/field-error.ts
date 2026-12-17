export function syncFieldError(control: HTMLInputElement | HTMLSelectElement, error: HTMLElement) {
  const invalid = !control.validity.valid;
  control.ariaInvalid = String(invalid);
  error.hidden = !invalid;
  if (invalid) {
    control.setAttribute('aria-describedby', error.id);
  } else {
    control.removeAttribute('aria-describedby');
  }
}
