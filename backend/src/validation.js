const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v) => typeof v === 'string' && UUID.test(v);

// Money: a positive string, at most 12 integer digits and 2 decimals, not zero.
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;

export const isPositiveAmount = (v) =>
  typeof v === 'string' && AMOUNT.test(v) && Number(v) > 0;

// A real date in YYYY-MM-DD format (rejects 2026-02-30).
export function isRealDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

// 'Today' in the user's time zone, as 'YYYY-MM-DD'.
export function todayIn(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export const isMonth = (v) =>
  typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export const currentMonthIn = (timeZone) => todayIn(timeZone).slice(0, 7);

export function previousMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
}