import { money } from '../lib.js';

export default function ProgressBar({ title, status, currency }) {
  const pct = Math.min(Number(status.percent), 100);
  const over = Number(status.overBudget) > 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div className='row between'>
        <strong>{title}</strong>
        <span>{money(status.spent, currency)} of {money(status.limit, currency)}</span>
      </div>
      <div className={`bar ${status.band}`} role='progressbar' aria-valuenow={pct} aria-valuemin={0}
           aria-valuemax={100} aria-label={`Usage of ${title}`}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <div>
        {status.label} ({status.percent}%)
        {over && ` - over budget by ${money(status.overBudget, currency)}`}
      </div>
    </div>
  );
}