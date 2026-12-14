import { describe, it, expect } from 'vitest';
import { budgetStatus } from '../src/domain/budgetStatus.js';

describe('budgetStatus (REQ-BUD-05, 06, 08)', () => {
  it.each([
    ['79.99', 'green'],
    ['80.00', 'yellow'],
    ['99.99', 'yellow'],
    ['100.00', 'red'],
    ['150.00', 'red'],
  ])('B-10 spending %s of 100.00 is %s', (spent, band) => {
    expect(budgetStatus(spent, '100.00').band).toBe(band);
  });

  it('B-10 does not round 99.995 up to red, and shows the percentage rounded down', () => {
    const s = budgetStatus('99.995', '100.00');
    expect(s.band).toBe('yellow');
    expect(s.percent).toBe('99.9');
  });

  it('B-10 every band has a text label, so color is never the only signal', () => {
    expect(budgetStatus('10', '100').label).toBe('On track');
    expect(budgetStatus('85', '100').label).toBe('Approaching limit');
    expect(budgetStatus('100', '100').label).toBe('Limit reached');
  });

  it('B-08 computes spent, remaining and percent', () => {
    expect(budgetStatus('250000.00', '1000000.00')).toMatchObject({
      limit: '1000000.00', spent: '250000.00', remaining: '750000.00', percent: '25.0', overBudget: '0.00',
    });
  });

  it('B-12 reports how far the budget is exceeded', () => {
    expect(budgetStatus('140000.00', '100000.00')).toMatchObject({
      remaining: '-40000.00', overBudget: '40000.00', band: 'red', percent: '140.0',
    });
  });
});