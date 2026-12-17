import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('границы независимы, при снятии последней фокус возвращается в поле', async ({ page }) => {
  const from = page.getByRole('textbox', { name: /Цена от/ });
  const to = page.getByRole('textbox', { name: /Цена до/ });
  const area = page.getByRole('textbox', { name: /Площадь от/ });
  await from.fill('0');
  await from.press('Tab');
  await expect(to).toBeFocused();
  await to.fill('5,5');
  await to.press('Tab');
  await expect(area).toBeFocused();
  await area.fill('10');
  await from.clear();
  await expect(to).toHaveValue('5,5');

  const removeArea = page.getByRole('button', { name: /Снять.*Площадь/ });
  await page.getByRole('button', { name: /Снять.*Цена/ }).press('Enter');
  await expect(to).toHaveValue('');
  await expect(area).toHaveValue('10');
  await expect(removeArea).toBeFocused();
  await removeArea.press('Space');
  await expect(area).toBeFocused();
  await expect(area).toHaveValue('');
});

test('расположение сохраняет выбор и возвращает фокус при закрытии', async ({ page }) => {
  const locations = page.locator('#locations');
  const trigger = locations.getByRole('button', { name: /Расположение/ });
  const options = locations.getByRole('checkbox');
  await trigger.press('Enter');
  await options.nth(0).check();
  await options.nth(1).check();
  await locations.getByRole('button', { name: 'Готово' }).press('Enter');
  await expect(trigger).toBeFocused();
  await expect(options.first()).toBeHidden();

  const chips = page.locator('#active').getByRole('button');
  await expect(chips).toHaveCount(2);
  await chips.first().press('Enter');
  await trigger.press('Enter');
  await expect(options.nth(0)).not.toBeChecked();
  await expect(options.nth(1)).toBeChecked();
  await options.nth(1).press('Escape');
  await expect(trigger).toBeFocused();
  await expect(chips).toHaveCount(1);

  await trigger.click();
  await locations.getByRole('button', { name: 'Сбросить' }).click();
  await expect(options.nth(1)).not.toBeChecked();
  await expect(chips).toHaveCount(0);
  const search = page.getByRole('searchbox');
  await search.click();
  await expect(search).toBeFocused();
  await expect(options.first()).toBeHidden();
});

test('из сравнения фокус переходит вперёд, назад и к возврату участков', async ({ page }) => {
  const chips = page.locator('#comparison').getByRole('button');
  const restore = page.getByRole('button', { name: /Вернуть/ });
  await chips.nth(1).press('Enter');
  await expect(chips).toHaveCount(2);
  await expect(chips.last()).toBeFocused();
  await page.keyboard.press('Space');
  await expect(chips.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(chips).toHaveCount(0);
  await expect(restore).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(chips).toHaveCount(3);
  await expect(chips.first()).toBeFocused();
});

test('подсказку можно прочитать под указателем и снова открыть после Escape', async ({ page }) => {
  const points = page.locator('#history').getByRole('button');
  const tooltip = page.getByRole('tooltip');
  for (const point of [points.first(), points.last()]) {
    await point.hover();
    await tooltip.hover();
    await expect(tooltip).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tooltip).toBeHidden();
    await point.focus();
    await expect(tooltip).toBeVisible();
    await expect(point).toHaveAccessibleDescription(/\d/);
    await page.keyboard.press('Escape');
    await expect(tooltip).toBeHidden();
    await expect(point).toBeFocused();
  }
});

test('повторное уведомление обновляет статус, сохраняя фокус на кнопке', async ({ page }) => {
  const limit = page.getByRole('button', { name: /Предел сравнения/ });
  const status = page.locator('#notice');
  await limit.press('Enter');
  await expect(status).not.toBeEmpty();
  const message = await status.innerText();
  await page.keyboard.press('Enter');
  await expect(status).toBeEmpty();
  await expect(status).toHaveText(message);
  await expect(limit).toBeFocused();
});

test('после успешной записи отказ в доступе оставляет номер для ручного копирования', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-write', 'clipboard-read']);
  const copy = page.getByRole('button', { name: /Скопировать номер/ });
  const number = await page
    .locator('#copy')
    .getByText(/^\d+:\d+:\d+:\d+$/)
    .innerText();
  const status = page.locator('#copy').getByRole('status');
  await copy.press('Enter');
  await expect(status).toContainText(/скопирован/i);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(number);
  await expect(copy).toBeFocused();

  await context.clearPermissions();
  await context.grantPermissions([]);
  await copy.press('Enter');
  await expect(page.locator('#copy').getByRole('textbox')).toHaveValue(number);
  await expect(status).not.toContainText(/номер скопирован/i);
});

test('клик на фоне закрывает окно, выделение текста за его границу оставляет открытым', async ({
  page
}) => {
  const open = page.getByRole('button', { name: /Как считаем/ });
  await open.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('paragraph').hover();
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 5 });
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});

test('ссылка копируется внутри сравнения, Escape возвращает фокус к его кнопке', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-write', 'clipboard-read']);
  const open = page.getByRole('button', { name: 'Сравнить участки' });
  await open.press('Enter');
  const dialog = page.getByRole('dialog');
  const close = dialog.getByRole('button', { name: 'Закрыть' });
  await expect(close).toBeFocused();
  const share = dialog.getByRole('button', { name: 'Получить ссылку' });
  await share.press('Enter');
  const copy = dialog.getByRole('button', { name: 'Скопировать ссылку' });
  await expect(copy).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('status')).toContainText(/скопирована/i);
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await expect(dialog.getByText(url, { exact: true })).toBeVisible();
  await expect(copy).toBeFocused();
  await dialog.getByRole('button', { name: /Вернуться/ }).press('Enter');
  await expect(share).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  const recipient = await context.newPage();
  await recipient.goto(url);
  await expect(
    recipient.getByRole('dialog').getByRole('button', { name: 'Закрыть' })
  ).toBeFocused();
});
