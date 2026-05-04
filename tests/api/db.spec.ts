import { test, expect } from '@playwright/test';
import { DbClient } from '@utils/db-client';

test.describe('DB Connection', () => {
  let db: DbClient;

  test.beforeAll(async () => {
    db = new DbClient();
    await db.connect();
  });

  test.afterAll(async () => {
    await db.disconnect();
  });

  test('list tables in biz', async () => {
    const rows = await db.query<Record<string, string>>('SHOW TABLES IN biz');
    console.log('Tables in biz:', rows.map(r => Object.values(r)[0]));
    expect(rows.length).toBeGreaterThan(0);
  });

  test('query voucher by code', async () => {
    const rows = await db.query<Record<string, unknown>>(
      'SELECT * FROM gotit.voucher v WHERE v.code = ?',
      ['6880966932']
    );

    console.log('Result:', JSON.stringify(rows, null, 2));

    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]['code']).toBe('6880966932');
  });
});
