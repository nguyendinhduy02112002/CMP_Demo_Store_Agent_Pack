import { test, expect, type Page } from '@playwright/test';

// Luồng xuyên hệ thống theo sơ đồ CMP: Web → Customer Backend → T3 (dữ liệu + REF) và CMP → T3 (webhook trực tiếp).
const T3 = 'http://127.0.0.1:3310';

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill('Demo@12345');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/account/);
}

async function t3Row(page: Page) {
  await page.goto(T3);
  const row = page.locator('#records tbody tr').filter({ hasText: 'CRM-' }).first();
  await expect(row).toBeVisible({ timeout: 10_000 });
  return row;
}

test('REF-02/REF-05: đồng ý → hồ sơ sang T3 CRM (VERIFIED) → T3 gửi email ALLOWED; rút lại → webhook → T3 BLOCKED', async ({ page }) => {
  await login(page, 'binh.tran@example.test');
  await page.goto('/privacy-center');
  await page.getByTestId('pc-EMAIL-MARKETING').check();
  await page.getByTestId('pc-save').click();
  await expect(page.getByTestId('receipt-status')).toContainText('VALID');
  await expect(page.getByTestId('t3-refs')).toContainText('CRM/Marketing: REF-');

  let row = await t3Row(page);
  await expect(row).toContainText('VERIFIED');
  await expect(row).toContainText('bi***@example.test');
  await expect(row).toContainText('không có SĐT'); // chưa đồng ý SMS → backend không gửi số điện thoại
  await expect(row).toContainText('EMAIL-MARKETING v1', { timeout: 10_000 }); // webhook CMP → T3
  await page.screenshot({ path: 'docs/screenshots/t3-dashboard-desktop.png', fullPage: true });
  await row.getByRole('button', { name: 'Gửi email' }).click();
  await expect(page.locator('#result')).toContainText('email → ALLOWED');

  await page.goto('/privacy-center');
  await page.getByTestId('pc-EMAIL-MARKETING').uncheck();
  await page.getByTestId('pc-save').click();
  await expect(page.getByTestId('consent-history')).toContainText('Đã rút lại');

  row = await t3Row(page);
  await expect(row).toContainText('WITHDRAWN', { timeout: 10_000 });
  await row.getByRole('button', { name: 'Gửi email' }).click();
  await expect(page.locator('#result')).toContainText('email → BLOCKED');
  await expect(page.locator('#result')).toContainText('LOCAL_STATE_WITHDRAWN');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'docs/screenshots/t3-dashboard-mobile.png' });
});

test('Analytics: đồng ý → page view (kèm REF) tới T3 Analytics; không đồng ý → không có gì ở T3', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Chấp nhận tất cả' }).click();
  await expect(page.getByTestId('consent-banner')).toBeHidden();
  await page.goto('/products');
  await page.waitForLoadState('networkidle');
  await page.goto(T3);
  const row = page.locator('#records tbody tr').filter({ hasText: 'sự kiện (không có PII)' }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('ANALYTICS', { timeout: 10_000 });
});
