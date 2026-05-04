import mysql from 'mysql2/promise';

type SqlParam = string | number | boolean | null;

export class DbClient {
  private connection: mysql.Connection | null = null;

  async connect() {
    this.connection = await mysql.createConnection({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ...(process.env.DB_NAME && { database: process.env.DB_NAME }),
    });
  }

  async query<T>(sql: string, params?: SqlParam[]): Promise<T[]> {
    if (!this.connection) throw new Error('DbClient: call connect() before query()');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [rows] = await this.connection.execute(sql, params as any);
    return rows as T[];
  }

  async disconnect() {
    await this.connection?.end();
    this.connection = null;
  }
}
