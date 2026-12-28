// @vitest-environment happy-dom

import { afterEach, expect, it, vi } from 'vitest';

import { openDialog } from '../dialog';

afterEach(() => {
  document.body.replaceChildren();
});

function fixture() {
  const trigger = document.createElement('button');
  const other = document.createElement('button');
  const dialog = document.createElement('dialog');
  const action = document.createElement('button');
  dialog.append(action);
  document.body.append(trigger, other, dialog);
  trigger.addEventListener('click', (event) => openDialog(dialog, event));
  return { trigger, other, dialog, action };
}

it('returns focus once without focusing the trigger before opening', () => {
  const { trigger, dialog } = fixture();
  trigger.click();
  expect(document.activeElement).toBe(document.body);
  dialog.close();
  expect(document.activeElement).toBe(trigger);

  trigger.blur();
  openDialog(dialog);
  dialog.close();
  expect(document.activeElement).toBe(document.body);
});

it('leaves restoration to the browser when the trigger already has focus', () => {
  const { trigger, dialog } = fixture();
  trigger.focus();
  const focus = vi.spyOn(trigger, 'focus');
  trigger.click();
  trigger.blur();
  dialog.close();
  expect(focus).not.toHaveBeenCalled();
});

it('waits for focus to leave the closing dialog', async () => {
  const { trigger, dialog, action } = fixture();
  trigger.click();
  action.focus();
  dialog.close();
  action.blur();
  await Promise.resolve();
  expect(document.activeElement).toBe(trigger);
});

it('keeps focus on a different action after closing', async () => {
  const { trigger, dialog, action, other } = fixture();
  trigger.click();
  action.focus();
  dialog.close();
  other.focus();
  await Promise.resolve();
  expect(document.activeElement).toBe(other);
});

it('does not restore a disabled trigger', () => {
  const { trigger, dialog } = fixture();
  trigger.click();
  trigger.disabled = true;
  dialog.close();
  expect(document.activeElement).toBe(document.body);
});

it('skips a pending return when the dialog reopens', async () => {
  const { trigger, dialog, action } = fixture();
  trigger.click();
  action.focus();
  dialog.close();
  action.blur();
  openDialog(dialog);
  await Promise.resolve();
  expect(document.activeElement).not.toBe(trigger);
});
