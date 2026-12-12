import pg from 'pg';

// Keep DATE columns as 'YYYY-MM-DD' text so they do not shift with the time zone.
// pg already returns numeric (money) columns as strings. Do not convert them to float.
pg.types.setTypeParser(1082, (v) => v);

export function createPool(connectionString) {
  return new pg.Pool({ connectionString });
}