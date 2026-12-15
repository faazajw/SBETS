export function money(amount, currency = 'IDR') {
  const n = Number(amount);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number.isFinite(n) ? n : 0);
}

export const todayIn = (timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const currentMonth = (timeZone) => todayIn(timeZone).slice(0, 7);

export const CURRENCIES = ['IDR', 'USD', 'EUR', 'SGD', 'MYR', 'JPY', 'GBP', 'AUD'];
export const PAYMENT_METHODS = [
  ['cash', 'Cash'], ['bank_transfer', 'Bank transfer'], ['debit_card', 'Debit card'],
  ['credit_card', 'Credit card'], ['e_wallet', 'E-wallet'], ['other', 'Other'],
];

export const asList = (data, key) => (Array.isArray(data) ? data : data?.[key] ?? data?.items ?? []);

export const normalizeCategory = (c) => ({
  id: c.id, name: c.name, type: c.type, isDefault: c.isDefault ?? c.is_default ?? false,
});