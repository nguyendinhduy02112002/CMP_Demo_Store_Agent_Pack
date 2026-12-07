import { test, expect, type Page } from '@playwright/test';

const PASSWORD = 'Demo@12345';

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/account|\/demo-console|\/privacy-center/);
}

test('T01/T02: banner MOCK, không gọi analytics trước khi đồng ý; chấp nhận → reload giữ trạng thái', async ({ page }) => {
  const tracks: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/cmp/track')) tracks.push(r.url()); });
  await page.goto('/');
  const banner = page.getByTestId('consent-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('MOCK MODE');
  await expect(page.getByTestId('mode-badge')).toHaveText(/MOCK/);
  await page.goto('/products');
  await page.waitForLoadState('networkidle');
  expect(tracks, 'không có analytics trước consent').toHaveLength(0);
  await expect(page.getByTestId('personalization-off')).toHaveCount(0); // chỉ ở trang chủ

  await page.getByRole('button', { name: 'Chấp nhận tất cả' }).click();
  await expect(banner).toBeHidden();
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('consent-banner')).toBeHidden();
  expect(tracks.length).toBeGreaterThan(0);
  await expect(page.getByTestId('recommendations')).toBeVisible();
});

test('T02: từ chối tất cả → không analytics, banner không quay lại sau reload', async ({ page }) => {
  const tracks: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/cmp/track')) tracks.push(r.url()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Từ chối tất cả' }).click();
  await expect(page.getByTestId('consent-banner')).toBeHidden();
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('consent-banner')).toBeHidden();
  await expect(page.getByTestId('personalization-off')).toBeVisible();
  expect(tracks).toHaveLength(0);
});

test('T14: dialog tùy chỉnh — không chọn sẵn, focus trong dialog, Esc đóng, lưu lựa chọn', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('consent-banner').getByRole('button', { name: 'Tùy chỉnh', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Tùy chỉnh quyền riêng tư' });
  await expect(dlg).toBeVisible();
  for (const code of ['ANALYTICS', 'PERSONALIZATION', 'EMAIL-MARKETING', 'SMS-MARKETING', 'THIRD_PARTY_ADVERTISING']) {
    await expect(page.getByTestId(`pref-${code}`)).not.toBeChecked();
  }
  await expect(page.getByRole('button', { name: 'Đóng hộp thoại' })).toBeFocused();
  for (let i = 0; i < 15; i++) await page.keyboard.press('Tab');
  expect(await dlg.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page.getByTestId('consent-banner')).toBeVisible();

  await page.getByTestId('consent-banner').getByRole('button', { name: 'Tùy chỉnh', exact: true }).click();
  await page.getByTestId('pref-EMAIL-MARKETING').check();
  await page.getByTestId('prefs-save').click();
  await expect(dlg).toBeHidden();
  await page.goto('/privacy-center');
  await expect(page.getByTestId('pc-EMAIL-MARKETING')).toBeChecked();
  await expect(page.getByTestId('pc-ANALYTICS')).not.toBeChecked();
  await expect(page.getByTestId('receipt-status')).toBeHidden(); // receipt chỉ lưu trong phiên trang
});

test('T05: privacy center — grant rồi withdraw, lịch sử ghi WITHDRAWN, receipt được xác minh', async ({ page }) => {
  await login(page, 'cuong.le@example.test');
  await page.goto('/privacy-center');
  await page.getByTestId('pc-SMS-MARKETING').check();
  await page.getByTestId('pc-save').click();
  await expect(page.getByTestId('receipt-status')).toContainText('VALID');
  await page.getByTestId('pc-SMS-MARKETING').uncheck();
  await page.getByTestId('pc-save').click();
  await expect(page.getByTestId('consent-history')).toContainText('Đã rút lại');
  await expect(page.getByTestId('subject-ref')).toContainText('cus-');
});

test('T13: khách thêm giỏ → checkout (không tick marketing) → đặt hàng thành công', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Từ chối tất cả' }).click();
  await page.goto('/products/1');
  await page.getByTestId('buy-now').click();
  await expect(page).toHaveURL(/\/cart/);
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  await page.getByRole('button', { name: 'Tăng' }).click();
  await expect(page.getByTestId('line-qty')).toHaveText('2');
  await page.getByTestId('go-checkout').click();
  await page.getByTestId('place-order').click();
  await expect(page.getByText('Tên người nhận cần 2–100 ký tự.')).toBeVisible();
  await page.getByLabel('Tên người nhận').fill('Khách Demo');
  await page.getByLabel('Số điện thoại').fill('0901234567');
  await page.locator('#f-email').fill('guest@example.test');
  await page.getByLabel('Địa chỉ giao hàng').fill('12 Đường Demo, Quận 1, TP.HCM');
  await expect(page.getByTestId('checkout-optin')).not.toBeChecked();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-success')).toBeVisible();
  await expect(page.getByTestId('order-code')).toHaveText(/^ABC/);
  await expect(page.getByTestId('order-total')).toContainText('49.980.000');
});

test('T03/T13: đăng ký → tài khoản → đăng xuất', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Họ tên').fill('Người Dùng E2E');
  await page.getByLabel('Email').fill(`e2e.${Date.now()}@example.test`);
  await page.getByLabel('Số điện thoại').fill('0909998888');
  await page.getByLabel('Mật khẩu').fill('short');
  await page.getByTestId('register-submit').click();
  await expect(page.getByText('Mật khẩu cần 8–128 ký tự, gồm cả chữ và số.')).toBeVisible();
  await page.getByLabel('Mật khẩu').fill('Matkhau123');
  await page.getByTestId('register-submit').click();
  await expect(page).toHaveURL(/\/account/);
  await expect(page.getByRole('heading', { name: /Xin chào, Người Dùng E2E/ })).toBeVisible();
  await page.getByTestId('logout').click();
  await expect(page).toHaveURL('/');
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login/);
});

test('T03: đăng nhập sai hiển thị lỗi rõ ràng', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('an.nguyen@example.test');
  await page.getByLabel('Mật khẩu').fill('sai-mat-khau1');
  await page.getByTestId('login-submit').click();
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu không đúng.');
});

test('T15: khách thường vào console → 403; khách vãng lai → chuyển tới đăng nhập', async ({ page }) => {
  await page.goto('/demo-console');
  await expect(page).toHaveURL(/\/login\?next=%2Fdemo-console|\/login\?next=\/demo-console/);
  await login(page, 'an.nguyen@example.test');
  await page.goto('/demo-console');
  await expect(page.getByTestId('console-forbidden')).toBeVisible();
  const r = await page.request.get('/api/demo/status');
  expect(r.status()).toBe(403);
});

test('T05/T06/T09/T10: admin console — mode, simulator fail closed, receipt & webhook fixtures', async ({ page }) => {
  await login(page, 'admin@example.test');
  await page.goto('/demo-console');
  await expect(page.getByTestId('console-mode')).toHaveText('MOCK');
  await page.getByTestId('sim-email').click();
  await expect(page.getByTestId('console-results').locator('li').first()).toContainText('BLOCKED');
  await page.getByLabel('Fault injection (Decision)').selectOption('ERROR');
  await page.getByTestId('sim-order_processing').click();
  await expect(page.getByTestId('console-results').locator('li').first()).toContainText('ERROR');
  await page.getByLabel('Fault injection (Decision)').selectOption('NONE');
  await page.getByTestId('rc-replay').click();
  await expect(page.getByTestId('console-results').locator('li').first()).toContainText('REPLAY');
  await page.getByTestId('wh-bad_signature').click();
  await expect(page.getByTestId('console-results').locator('li').first()).toContainText('401');
  await expect(page.getByText('Mock CMP → T3 (webhook trực tiếp, REF, binding)')).toBeVisible();
  await expect(page.getByText('REACHABLE', { exact: true })).toBeVisible();
  await expect(page.getByTestId('event-timeline')).toContainText('SIMULATOR');
});
