import { test, expect } from '@playwright/test';

const MAILPIT = 'http://localhost:8025/api/v1';

async function latestLink(request, email) {
  const q = encodeURIComponent(`to:${email}`);
  const list = await (await request.get(`${MAILPIT}/search?query=${q}`)).json();
  if (!list.messages?.length) return null;
  const msg = await (await request.get(`${MAILPIT}/message/${list.messages[0].ID}`)).json();
  return msg.Text.match(/https?:\/\/\S+/)[0];
}

async function waitForLink(request, email) {
  for (let i = 0; i < 30; i++) {
    const link = await latestLink(request, email).catch(() => null);
    if (link) return link;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Verification email did not appear in Mailpit');
}

const field = (page, label) => page.getByLabel(label, { exact: true });

test('main flow: register through budget and delete account', async ({ page, request }) => {
  test.setTimeout(90_000);
  const email = `e2e-${Date.now()}@example.test`;
  const password = 'E2eTest1234';

  await page.goto('/register');
  await field(page, 'Name').fill('E2E User');
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('checkbox', { name: 'I accept the terms' }).check();
  await expect(page.getByRole('button', { name: 'Register' })).toBeEnabled();
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  await page.goto(await waitForLink(request, email));
  await expect(page.getByText(/verified successfully/i)).toBeVisible();

  await page.goto('/login');
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await field(page, 'Password').press('Tab');
  const btn = page.getByRole('button', { name: 'Log in' });
  await expect(btn).toBeEnabled({ timeout: 10000 });
  await btn.click();

  await page.getByRole('link', { name: 'Budget', exact: true }).click();
  await field(page, 'Total budget').fill('100000');
  await expect(page.getByRole('button', { name: 'Save budget' })).toBeEnabled();
  await page.getByRole('button', { name: 'Save budget' }).click();
  await expect(page.getByText('Budget saved.')).toBeVisible();

  await page.getByRole('link', { name: 'Transactions', exact: true }).click();
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ index: 1 });
  await field(page, 'Amount').fill('85000');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/approaching limit/i)).toBeVisible();

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await field(page, 'Amount').fill('100000');
  await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.getByText(/limit reached/i)).toBeVisible();

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Yes', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByText(/on track/i)).toBeVisible();

  await page.getByRole('link', { name: 'Profile', exact: true }).click();
  await field(page, 'Password').fill(password);
  await page.getByRole('checkbox', { name: 'I understand this cannot be undone' }).check();
  await expect(page.getByRole('button', { name: 'Delete account' })).toBeEnabled();
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL(/login/);
});

test('admin is redirected to the Admin page', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await field(page, 'Email').fill('admin@example.test');
  await field(page, 'Password').fill('Admin1234');
  await expect(field(page, 'Email')).toHaveValue('admin@example.test');
  await expect(field(page, 'Password')).toHaveValue('Admin1234');
  const btn = page.getByRole('button', { name: 'Log in' });
  await expect(btn).toBeEnabled({ timeout: 10000 });
  await btn.click();
  await expect(page).toHaveURL(/admin/, { timeout: 15000 });
});