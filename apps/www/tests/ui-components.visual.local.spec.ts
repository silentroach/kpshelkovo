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
