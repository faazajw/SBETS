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

// A label that wraps a select also contains the text of all its options, so a loose regex
// such as /name/i can match several fields. Use exact labels and roles instead.
const field = (page, label) => page.getByLabel(label, { exact: true });

test('main flow: register through budget and delete account', async ({ page, request }) => {
  test.setTimeout(90_000);   // the flow waits for an email
  const email = `e2e-${Date.now()}@example.test`;
  const password = 'E2eTest1234';

  // 1. Register (the other fields use their defaults)
  await page.goto('/register');
  await field(page, 'Name').fill('E2E User');
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('checkbox', { name: 'I accept the terms' }).check();
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  // 2. Verify through the link in Mailpit (the worker must be running)
  await page.goto(await waitForLink(request, email));
  await expect(page.getByText(/verified successfully/i)).toBeVisible();

  // 3. Log in, then land on the Dashboard
  await page.goto('/login');
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/dashboard/);

  // 4. Budget of 100,000, then an expense of 85,000: yellow bar with text
  await page.getByRole('link', { name: 'Budget', exact: true }).click();
  await field(page, 'Total budget').fill('100000');
  await page.getByRole('button', { name: 'Save budget' }).click();
  await expect(page.getByText('Budget saved.')).toBeVisible();

  await page.getByRole('link', { name: 'Transactions', exact: true }).click();
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ index: 1 });
  await field(page, 'Amount').fill('85000');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/approaching limit/i)).toBeVisible();

  // 5. Change the expense to 100,000: red. Delete with confirmation: back to green.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await field(page, 'Amount').fill('100000');
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.getByText(/limit reached/i)).toBeVisible();

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByText(/on track/i)).toBeVisible();

  // 6. Delete the account from the Profile page (REQ-AUTH-11)
  await page.getByRole('link', { name: 'Profile', exact: true }).click();
  await field(page, 'Password').fill(password);
  await page.getByRole('checkbox', { name: 'I understand this cannot be undone' }).check();
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL(/register/);
});

test('admin is redirected to the Admin page', async ({ page }) => {
  await page.goto('/login');
  await field(page, 'Email').fill('admin@example.test');
  await field(page, 'Password').fill('Admin1234');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/admin/);
});