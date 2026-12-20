import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const sections = ['/timeline/', '/resolutions/', '/international-law/', '/organizations/', '/consequences/', '/glossary/', '/sources/', '/gallery/'];

test('all pages fit each required viewport and render without console errors', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const dir = process.env.IVK_SCREENSHOTS;
  if (dir) await mkdir(dir, { recursive: true });
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
    for (const route of ['/', ...sections, '/404.html']) {
      const response = await page.goto(route);
      expect(response?.ok(), route).toBeTruthy();
      await expect(page.locator('main h1')).toBeVisible();
      const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowing, `${route} at ${width}px`).toBe(false);
      if (dir && [390, 1440].includes(width)) {
        await page.screenshot({ path: join(dir, `${route.split('/').filter(Boolean)[0] || 'home'}-${width}.png`) });
      }
    }
  }
  expect(errors).toEqual([]);
});

test('responsive navigation, period selection and linked resolution filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Меню', { exact: true }).press('Enter');
  await page.getByRole('navigation', { name: 'Разделы сайта' }).getByRole('link', { name: 'Хронология' }).click();
  await expect(page).toHaveURL(/\/timeline\/$/);
  const period = page.getByLabel('Период', { exact: true });
  await period.selectOption('period-2');
  await expect(page.locator('#period-1')).toBeHidden();
  await expect(page.locator('#period-2')).toBeVisible();
  await period.selectOption('');
  await page.locator('#event-7').click();
  await expect(page.locator('#period-1 .event').first()).toHaveAttribute('open', '');
  await page.locator('#period-1 .event').first().getByRole('link', { name: 'Резолюция 660', exact: true }).click();
  await expect(page).toHaveURL(/#resolution-660$/);
  await expect(page.getByRole('heading', { name: /Резолюция 660/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Официальный источник' }).first()).toHaveAttribute('href', /\/94220$/);
  await page.getByLabel('Год принятия').selectOption('1995');
  await expect(page.locator('.resolution-title:visible')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Номер резолюции', exact: true }).fill('660');
  await expect(page.getByRole('status')).toContainText('ничего не найдено');
  await page.getByLabel('Год принятия').selectOption('');
  await expect(page.locator('.resolution-title:visible')).toHaveText(/660/);
  await page.goto('/timeline/#event-7');
  await expect(page.locator('#period-1 .event').first()).toHaveAttribute('open', '');
});

test('search finds Cyrillic, a date and a resolution number in the static index', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('/');
  const dialog = page.getByRole('dialog', { name: 'Поиск по материалам' });
  await expect(dialog).toBeVisible();
  const input = dialog.getByRole('searchbox');
  await expect(input).toBeFocused();
  for (const query of ['МККК', '29 ноября 1990', '660', 'Хафджи']) {
    await input.fill(query);
    await expect(dialog.getByRole('status')).toContainText('Найдено разделов');
    await expect(dialog.locator('mark').first()).toBeVisible();
  }
  const link = dialog.locator('a[href*="/timeline/"]').first();
  const href = await link.getAttribute('href');
  expect(href).toContain('/timeline/');
  await link.click();
  await expect(page).toHaveURL(href!);
  await page.getByRole('button', { name: 'Поиск', exact: true }).click();
  await dialog.getByRole('searchbox').fill('ььььььььььььь');
  await expect(dialog.getByRole('status')).toContainText('ничего не найдено');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('glossary searches terms and meanings and opens keyboard-accessible definitions', async ({ page }) => {
  await page.goto('/glossary/');
  await expect(page.locator('[data-entry]:visible')).toHaveCount(97);
  const query = page.getByRole('searchbox', { name: 'Термин, аббревиатура или определение' });
  await query.fill('Организация Объединённых Наций');
  await expect(page.locator('#institution-1')).toBeVisible();
  await query.fill('');
  await page.getByLabel('Категория').selectOption('states');
  await expect(page.locator('[data-entry]:visible')).toHaveCount(5);
  await page.getByRole('button', { name: 'К', exact: true }).click();
  await expect(page.locator('[data-entry]:visible')).toHaveCount(2);
  await page.getByLabel('Категория').selectOption('documents');
  await page.getByRole('button', { name: 'Н', exact: true }).click();
  await expect(page.locator('#document-abbr-14')).toBeVisible();
  await page.goto('/international-law/');
  const definition = page.locator('a[data-term][data-meaning]').first();
  const title = await definition.getAttribute('data-term');
  await definition.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: title! });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Открыть запись в словаре' })).toHaveAttribute('href', /\/glossary\/#/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(definition).toBeFocused();
});

test('comparison switches tables and compares a subset of organizations', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/organizations/');
  await expect(page.getByRole('table')).toHaveCount(4);
  await page.getByLabel('Таблица', { exact: true }).selectOption('table-1');
  for (const company of ['ЛАГ', 'ССАГПЗ', 'НАТО']) {
    await page.getByRole('checkbox', { name: company, exact: true }).uncheck();
  }
  await expect(page.getByRole('columnheader')).toHaveText(['Критерий сравнения', 'СБ ООН', 'МККК']);
  await page.getByLabel('Таблица', { exact: true }).selectOption('table-4');
  await expect(page.getByRole('rowheader')).toHaveText(['СБ ООН', 'МККК']);
  await page.getByRole('checkbox', { name: 'СБ ООН', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'МККК', exact: true }).uncheck();
  await expect(page.getByRole('status')).toHaveText('Выберите хотя бы одну организацию.');
});

test('core learning material and links remain usable with JavaScript disabled', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto('/timeline/');
    await page.locator('#event-7').click();
    await expect(page.locator('#period-1 .event').first().locator('.event-body')).toBeVisible();
    await page.goto('/organizations/');
    await expect(page.getByRole('table')).toHaveCount(4);
    await page.goto('/gallery/');
    await expect(page.locator('[data-entry]:visible')).toHaveCount(28);
    await expect(page.locator('#photo-1 a')).toHaveAttribute('href', /\.jpg$/);
    await page.goto('/glossary/#document-abbr-14');
    await expect(page.locator('#document-abbr-14')).toContainText('Нефть в обмен на продовольствие');
  } finally {
    await page.close();
  }
});

test('WCAG A and AA automation for each page and the search dialog', async ({ page }) => {
  test.setTimeout(90_000);
  for (const route of ['/', ...sections, '/404.html']) {
    await page.goto(route);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), route).toEqual([]);
  }
  await page.getByRole('button', { name: 'Поиск', exact: true }).click();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([]);
});

test('gallery filters, opens originals and navigates only within the selection', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await page.locator('#materials').getByRole('link', { name: 'Фототека' }).click();
  const type = page.getByLabel('Тип материала');
  const cards = page.locator('[data-entry]:visible');
  await type.selectOption('photo');
  await expect(cards).toHaveCount(24);
  await type.selectOption('map');
  await expect(cards).toHaveCount(4);
  const first = page.locator('#photo-1 a');
  await first.press('Enter');
  const viewer = page.getByRole('dialog', { name: 'Просмотр изображения' });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('link')).toHaveAttribute('href', await first.evaluate(link => (link as HTMLAnchorElement).href));
  await expect.poll(() => viewer.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => viewer.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await expect(viewer).toContainText('Хафджи');
  await page.keyboard.press('ArrowRight');
  await viewer.getByRole('button', { name: 'Следующее изображение' }).click();
  await expect(viewer).toContainText('конец сентября');
  await page.keyboard.press('Escape');
  await expect(first).toBeFocused();
  await page.getByLabel('Поиск по подписям').fill('Хафджи');
  await expect(cards).toHaveCount(1);
  await page.getByRole('button', { name: 'Поиск', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Поиск по материалам' });
  await search.getByRole('searchbox').fill('Шеридан');
  await search.locator('a[href$="/gallery/#photo-16"]').click();
  await expect(page.locator('#photo-16')).toBeInViewport();
  await expect(cards).toHaveCount(28);
});
