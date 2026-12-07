import { test, expect } from '@playwright/test';

// T14: không tràn ngang trên các viewport yêu cầu; chụp screenshot làm evidence.
const VIEWPORTS = [
  { name: 'mobile-375x812', width: 375, height: 812, mobile: true },
  { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
  { name: 'tablet-768x1024', width: 768, height: 1024, mobile: false },
  { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
  { name: 'desktop-1920x1080', width: 1920, height: 1080, mobile: false },
];
const PAGES = ['/', '/products', '/products/1', '/cart', '/checkout', '/login', '/register', '/privacy-policy', '/privacy-center'];
const SHOTS = new Set(['/', '/products', '/products/1', '/privacy-center']);

for (const vp of VIEWPORTS) {
  test(`T14: ${vp.name} — không overflow ngang, điều hướng đúng`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${vp.name} ${path} tràn ngang ${overflow}px`).toBeLessThanOrEqual(0);
      if (SHOTS.has(path)) {
        await page.screenshot({ path: `docs/screenshots/${vp.name}${path === '/' ? '-home' : path.replaceAll('/', '-')}.png` });
      }
    }
    const bottomNav = page.getByTestId('bottom-nav');
    if (vp.mobile) await expect(bottomNav).toBeVisible();
    else if (vp.width >= 768) await expect(bottomNav).toBeHidden();

    // Banner không che toàn màn hình và các nút thao tác được
    await page.goto('/');
    const banner = page.getByTestId('consent-banner');
    await expect(banner).toBeVisible();
    const box = (await banner.boundingBox())!;
    expect(box.height).toBeLessThan(vp.height * 0.6);
    const reject = banner.getByRole('button', { name: 'Từ chối tất cả' });
    const accept = banner.getByRole('button', { name: 'Chấp nhận tất cả' });
    const [rb, ab] = [(await reject.boundingBox())!, (await accept.boundingBox())!];
    expect(Math.abs(rb.height - ab.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(rb.width - ab.width)).toBeLessThanOrEqual(2);
    expect(await reject.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(await accept.evaluate((e) => getComputedStyle(e).backgroundColor));
    expect(rb.height).toBeGreaterThanOrEqual(40);
    await page.screenshot({ path: `docs/screenshots/${vp.name}-banner.png` });
    await banner.getByRole('button', { name: 'Tùy chỉnh', exact: true }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await page.screenshot({ path: `docs/screenshots/${vp.name}-preferences.png` });
    await dlg.getByRole('button', { name: 'Lưu lựa chọn' }).scrollIntoViewIfNeeded();
    await dlg.getByRole('button', { name: 'Lưu lựa chọn' }).click();
    await expect(dlg).toBeHidden();
  });
}

test('T14: demo console desktop + mobile không tràn ngang', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('Demo@12345');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/account/);
  for (const vp of [VIEWPORTS[0], VIEWPORTS[3]]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/demo-console');
    await expect(page.getByTestId('demo-console')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `docs/screenshots/${vp.name}-demo-console.png`, fullPage: true });
  }
});
