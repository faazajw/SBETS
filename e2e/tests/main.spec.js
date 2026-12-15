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
  for (let i = 0; i < 20; i++) {
    const link = await latestLink(request, email).catch(() => null);
    if (link) return link;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Verification email did not appear in Mailpit');
}

test('main flow: register through budget and delete account', async ({ page, request }) => {
  const email = `e2e-${Date.now()}@example.test`;
  const password = 'E2eTest1234';

  // 1. Register (adjust the labels to your form; other fields use their defaults)
  await page.goto('/register');
  await page.getByLabel(/name/i).fill('E2E User');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByLabel(/terms/i).check();
  await page.getByRole('button', { name: /register/i }).click();

  // 2. Verify through the link in Mailpit
  await page.goto(await waitForLink(request, email));
  await expect(page.getByText(/success/i)).toBeVisible();

  // 3. Log in, then land on the Dashboard
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(/dashboard/);

  // 4. Budget 100,000 then expense 85,000: yellow bar with text
  // 5. Change the expense to 100,000: red. Delete with confirmation: back to green.
  // 6. Delete the account from the Profile page (REQ-AUTH-11) so E2E data does not pile up.
  //    Write steps 4 to 6 the same way: fill the form, click, then expect().
});

test('admin is redirected to the Admin page', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill('admin@example.test');
  await page.getByLabel(/password/i).fill('Admin1234');
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(/admin/);
});