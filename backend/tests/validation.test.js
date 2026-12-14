import { describe, it, expect } from 'vitest';
import { todayIn, isPositiveAmount, isRealDate } from '../src/validation.js';

describe('validation helpers', () => {
  it('T-08 todayIn follows the time zone of the user', () => {
    const now = new Date('2026-12-04T17:30:00Z');  
    expect(todayIn('Asia/Jakarta', now)).toBe('2026-12-05');
    expect(todayIn('UTC', now)).toBe('2026-12-04');
  });

  it.each(['0.01', '1', '45000.50', '999999999999.99'])('T-05 accepts the amount %s', (v) => {
    expect(isPositiveAmount(v)).toBe(true);
  });

  it.each(['0', '0.00', '-5', 'abc', '12.345', '', '1000000000000', ' 5'])('T-04 rejects the amount %s', (v) => {
    expect(isPositiveAmount(v)).toBe(false);
  });

  it('T-04 rejects amounts that are not strings', () => {
    expect(isPositiveAmount(5000)).toBe(false);
    expect(isPositiveAmount(null)).toBe(false);
  });

  it.each(['2026-02-30', '2026-13-01', '05-12-2026', '2026-1-5', 'tomorrow', ''])('T-09 rejects the date %s', (v) => {
    expect(isRealDate(v)).toBe(false);
  });

  it('T-09 accepts real dates, including a leap day', () => {
    expect(isRealDate('2026-12-05')).toBe(true);
    expect(isRealDate('2028-02-29')).toBe(true);
    expect(isRealDate('2026-02-29')).toBe(false);
  });
});