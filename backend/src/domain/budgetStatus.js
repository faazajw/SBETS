import Decimal from 'decimal.js';

export function budgetStatus(spentStr, limitStr) {
  const spent = new Decimal(spentStr);
  const limit = new Decimal(limitStr);
  const remaining = limit.minus(spent);                   
  let band = 'green';
  if (spent.gte(limit)) band = 'red';                     
  else if (spent.gte(limit.times('0.8'))) band = 'yellow';   
  const percent = limit.isZero() ? new Decimal(0) : spent.times(100).div(limit);
  return {
    limit: limit.toFixed(2),
    spent: spent.toFixed(2),
    remaining: remaining.toFixed(2),
    overBudget: remaining.isNegative() ? remaining.abs().toFixed(2) : '0.00',   // REQ-BUD-08
    percent: percent.toFixed(1, Decimal.ROUND_DOWN),
    band,
    label: { green: 'On track', yellow: 'Approaching limit', red: 'Limit reached' }[band],
  };
}