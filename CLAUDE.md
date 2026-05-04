# CLAUDE.md

Hướng dẫn cho Claude Code khi làm việc trong repository này.

---

## Bootstrap: Tạo dự án mới từ đầu

### 1. Cấu trúc thư mục

```
mkdir -p pages fixtures utils tests/e2e tests/api tests/visual test-data/json .github/workflows .claude/commands
```

### 2. package.json

```json
{
  "name": "automation-playwright",
  "version": "1.0.0",
  "description": "Playwright E2E Automation Testing",
  "scripts": {
    "test": "playwright test",
    "test:e2e": "playwright test tests/e2e",
    "test:api": "playwright test tests/api",
    "test:visual": "playwright test tests/visual",
    "test:headed": "playwright test --headed",
    "test:debug": "playwright test --debug",
    "test:ui": "playwright test --ui",
    "report": "playwright show-report",
    "codegen": "playwright codegen"
  },
  "devDependencies": {
    "@playwright/test": "^1.44.0",
    "@types/node": "^20.0.0",
    "dotenv": "^16.0.0",
    "typescript": "^5.0.0"
  },
  "dependencies": {
    "mysql2": "^3.22.2",
    "zod": "^4.0.0"
  }
}
```

### 3. tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "Node16",
    "moduleResolution": "Node16",
    "types": ["node"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "baseUrl": ".",
    "paths": {
      "@pages/*": ["pages/*"],
      "@fixtures/*": ["fixtures/*"],
      "@utils/*": ["utils/*"],
      "@test-data/*": ["test-data/*"]
    }
  },
  "include": ["**/*.ts"],
  "exclude": ["node_modules"]
}
```

### 4. playwright.config.ts

```typescript
import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
dotenv.config();

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { outputFolder: 'playwright-report' }],
    ['list'],
  ],
  use: {
    baseURL: process.env.BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 5'] } },
  ],
});
```

### 5. .env

Tạo file `.env` ở root (không commit lên git):

```env
BASE_URL=https://my-app.example.com
API_BASE_URL=https://api.example.com
TEST_USERNAME=your_username
PASSWORD=your_password
X_GI_AUTHORIZATION=your_token_here
IPO_URL=https://erp-api.example.com
X_API_KEY=your_api_key_here
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_db_password
DB_NAME=your_db_name
```

### 6. .gitignore

```
node_modules/
playwright-report/
test-results/
.env
*.local
dist/
```

### 7. pages/BasePage.ts

```typescript
import { Page } from '@playwright/test';

export abstract class BasePage {
  constructor(protected page: Page) {}

  async navigate(path: string = '') {
    await this.page.goto(path);
  }

  async waitForPageLoad() {
    await this.page.waitForLoadState('networkidle');
  }

  async getTitle(): Promise<string> {
    return this.page.title();
  }
}
```

### 8. pages/LoginPage.ts

Ví dụ page class — thay locator bằng selector thực tế của app:

```typescript
import { Page, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class LoginPage extends BasePage {
  private readonly usernameInput = this.page.locator('input[name="username"]');
  private readonly passwordInput = this.page.locator('input[name="password"]');
  private readonly loginButton = this.page.getByRole('button', { name: 'Login' });
  private readonly errorMessage = this.page.locator('.error-message');

  constructor(page: Page) {
    super(page);
  }

  async goto() {
    await this.navigate('/login');
    await this.waitForPageLoad();
  }

  async login(username: string, password: string) {
    await this.usernameInput.fill(username);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
  }

  async expectErrorMessage(message: string) {
    await expect(this.errorMessage).toHaveText(message);
  }
}
```

### 9. fixtures/base.fixture.ts

```typescript
import { test as base } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';

type Pages = {
  loginPage: LoginPage;
};

export const test = base.extend<Pages>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
});

export { expect } from '@playwright/test';
```

Để thêm page mới vào fixture, khai báo thêm vào `type Pages` và thêm entry tương ứng trong `base.extend`.

### 10. utils/api-client.ts

```typescript
import { APIRequestContext } from '@playwright/test';

export class ApiClient {
  constructor(
    private request: APIRequestContext,
    private baseUrl: string = process.env.API_BASE_URL || ''
  ) {}

  async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const response = await this.request.get(`${this.baseUrl}${path}`, { params });
    return response.json();
  }

  async post<T>(path: string, data: unknown): Promise<T> {
    const response = await this.request.post(`${this.baseUrl}${path}`, { data });
    return response.json();
  }

  async put<T>(path: string, data: unknown): Promise<T> {
    const response = await this.request.put(`${this.baseUrl}${path}`, { data });
    return response.json();
  }

  async delete(path: string): Promise<void> {
    await this.request.delete(`${this.baseUrl}${path}`);
  }
}
```

### 11. utils/db-client.ts

```typescript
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
    const [rows] = await this.connection.execute(sql, params as any);
    return rows as T[];
  }

  async disconnect() {
    await this.connection?.end();
    this.connection = null;
  }
}
```

### 12. utils/helpers.ts

```typescript
import { Page } from '@playwright/test';

export async function waitForResponse(page: Page, urlPattern: string | RegExp) {
  return page.waitForResponse(urlPattern);
}

export function generateRandomEmail(): string {
  return `test_${Date.now()}@example.com`;
}

export function generateRandomString(length: number = 8): string {
  return Math.random().toString(36).substring(2, length + 2);
}

export async function retryAction<T>(
  action: () => Promise<T>,
  retries: number = 3,
  delay: number = 1000
): Promise<T> {
  for (let i = 0; i < retries; i++) {
    try {
      return await action();
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error('Retry exhausted');
}
```

### 13. Cài đặt

```bash
npm install
npx playwright install
```

### 14. .claude/commands/api-test.md (skill tạo API test từ curl)

Tạo file `.claude/commands/api-test.md` để user dùng lệnh `/api-test <curl>` tạo test tự động:

```markdown
# /api-test — Tạo Playwright API test từ curl

Khi user chạy lệnh này với một curl command, hãy làm theo đúng quy trình dưới đây. Không bỏ qua bước nào.

---

## Bước 1: Nhận curl, KHÔNG viết file ngay

User cung cấp curl: `$ARGUMENTS`

Parse curl để xác định:
- HTTP method (GET/POST/PUT/DELETE)
- URL → tách BASE_URL và ENDPOINT
- Headers (đặc biệt là auth header và tên của nó)
- Request body (nếu có)

Sau đó **bắt buộc hỏi đủ 2 câu** trước khi làm bất cứ điều gì khác:

> 1. Cấu trúc **response thành công** của API này trông như thế nào? (paste JSON example)
> 2. Cấu trúc **response lỗi** (ví dụ thiếu field, sai auth) trông như thế nào? (paste JSON example)

Chờ user cung cấp đủ cả 2 response mới tiếp tục.

---

## Bước 2: Tạo Zod schema từ response thực tế

Khai báo schema ở đầu file, trước constants. Dùng đúng tên:
- `ResponseSchema` cho response thành công
- `ErrorSchema` cho response lỗi

**Tuyệt đối không dùng** tên `response`, `error` (đè built-in JS).

**Zod v4 patterns:**
\`\`\`typescript
z.string().min(1)                            // string không rỗng
z.string()                                   // string có thể rỗng ""
z.string().nullable()                        // string | null
z.url()                                      // URL hợp lệ (KHÔNG dùng z.string().url() — deprecated)
z.union([z.url(), z.literal('')])            // URL hoặc ""
z.union([z.url(), z.literal('')]).nullable() // URL, "" hoặc null
z.string().regex(/^\d{4}-\d{2}-\d{2}$/)     // date YYYY-MM-DD
z.number()
z.enum(['active', 'inactive'])
z.array(ItemSchema).min(1)
z.looseObject({})                            // object với unknown keys (KHÔNG dùng .passthrough())
z.literal('success')
\`\`\`

---

## Bước 3: Tạo file `tests/api/<tên-api>.spec.ts`

Cấu trúc file theo thứ tự:
1. Imports (`@playwright/test`, `DbClient` nếu cần DB, `z` từ zod)
2. Zod schemas (ResponseSchema, ErrorSchema)
3. Constants (BASE_URL, ENDPOINT, AUTH_HEADER)
4. Helper functions (uniqueRefId, uniqueTaxCode, ...)
5. `validPayload()` factory function
6. `test.describe` với 5 nhóm

\`\`\`typescript
test.describe('Tên API', () => {
  test.describe('Authentication', () => { ... });   // TC-AUTH-xx
  test.describe('Happy Path', () => { ... });        // TC-HAPPY-xx
  test.describe('Required Fields', () => { ... });   // TC-REQ-xx
  test.describe('Field Validation', () => { ... });  // TC-VAL-xx
  test.describe('Duplicate', () => { ... });         // TC-DUP-xx (chỉ khi có unique field)
});
\`\`\`

---

## Bước 4: Pattern từng nhóm

### Authentication
\`\`\`typescript
// TC-AUTH-01: valid key → 200
// TC-AUTH-02: missing key → error (dùng ErrorSchema.parse)
// TC-AUTH-03: invalid key → error
test('TC-AUTH-02: ...', async ({ request }) => {
  const body = ErrorSchema.parse(await response.json());
  expect(body.msg).toBe('...');
});
\`\`\`

### Happy Path
\`\`\`typescript
// Luôn dùng ResponseSchema.parse() — throw ZodError ngay nếu sai schema
// Optional field → thêm TC riêng ở đây
test('TC-HAPPY-01: ...', async ({ request }) => {
  const payload = validPayload();
  const response = await request.post(URL, { headers, data: payload });
  expect(response.status()).toBe(200);
  const body = ResponseSchema.parse(await response.json());
  // DB verify nếu cần:
  const db = new DbClient();
  await db.connect();
  const rows = await db.query<{ col: string }>('SELECT col FROM tbl WHERE col = ?', [value]);
  await db.disconnect();
  expect(rows[0].col).toBe(value);
});
\`\`\`

### Required Fields
\`\`\`typescript
// Dùng destructuring để bỏ field — KHÔNG dùng spread với undefined
test('TC-REQ-01: ...', async ({ request }) => {
  const { fieldName, ...payload } = validPayload();
  // Với nested field:
  const payload2 = validPayload();
  const { nestedField, ...item } = payload2.items[0];
  const data = { ...payload2, items: [item] };
});
\`\`\`

### Field Validation
\`\`\`typescript
// Override field bằng spread
test('TC-VAL-01: ...', async ({ request }) => {
  const response = await request.post(URL, {
    data: { ...validPayload(), fieldName: 'invalid-value' },
  });
  const body = ErrorSchema.parse(await response.json());
  expect(body.code).toBe('xxxx');
});
\`\`\`

### Duplicate
\`\`\`typescript
// Gọi 2 lần cùng payload, lần 2 phải lỗi
test('TC-DUP-01: ...', async ({ request }) => {
  const payload = validPayload();
  const res1 = await request.post(URL, { headers, data: payload });
  expect(res1.status()).toBe(200);
  const res2 = await request.post(URL, { headers, data: payload });
  const body = ErrorSchema.parse(await res2.json());
  expect(body.code).toBe('xxxx');
});
\`\`\`

---

## Lưu ý quan trọng

- `response.json()` chỉ gọi được **1 lần** — lưu vào biến ngay
- Nếu chưa biết error code cụ thể, dùng `console.log` tạm và ghi `// TODO: cập nhật sau khi chạy lần đầu`
- Tên file **không có dấu cách** (dùng `-` hoặc camelCase)
- Biến `validPayload()` phải trả về object mới mỗi lần gọi (có unique value như timestamp)
- `uniqueRefId()` / `uniqueTaxCode()` dùng `Date.now()` để tránh conflict
```

---

## Commands

```bash
# Chạy toàn bộ test
npm test

# Chạy theo loại
npm run test:e2e
npm run test:api
npm run test:visual

# Chạy 1 file
npx playwright test tests/e2e/login.spec.ts

# Chạy theo tên test
npx playwright test -g "should login successfully"

# Chỉ chạy 1 test case cụ thể
npx playwright test <tên-file> -g "TC-HAPPY-01"

# Debug tương tác
npm run test:debug

# UI mode (chọn test bằng giao diện)
npm run test:ui

# Xem HTML report
npm run report

# Tự sinh test code từ thao tác trên browser
npm run codegen
```

---

## Architecture

### Page Object Model

Tất cả page class nằm trong [pages/](pages/) và extend [BasePage.ts](pages/BasePage.ts). `BasePage` cung cấp `navigate()`, `waitForPageLoad()`, `getTitle()`. Page class tự quản lý locator (private) và expose các method action/assertion.

### Fixtures

[fixtures/base.fixture.ts](fixtures/base.fixture.ts) extend `test` của Playwright với các page object đã khởi tạo sẵn. **Luôn import `test` và `expect` từ `fixtures/base.fixture.ts`** (không import trực tiếp từ `@playwright/test`) trong e2e test.

### Test Types

| Folder | Mục đích | Dependency chính |
|---|---|---|
| `tests/e2e/` | UI flow qua page objects | `fixtures/base.fixture.ts` |
| `tests/api/` | REST API assertions | `utils/api-client.ts` + `APIRequestContext` |
| `tests/visual/` | Screenshot regression | `toHaveScreenshot()` |

### Database Testing

[utils/db-client.ts](utils/db-client.ts) wrap `mysql2/promise` cho MySQL query trực tiếp. Gọi `connect()` trước khi dùng và `disconnect()` sau khi xong. `DB_NAME` là optional.

```typescript
const db = new DbClient();
await db.connect();
const rows = await db.query<{ id: number }>('SELECT id FROM users WHERE email = ?', ['test@test.com']);
await db.disconnect();
```

### Test Data

Dữ liệu tĩnh để trong [test-data/json/](test-data/json/). Import JSON trực tiếp trong TypeScript — không inline fixture data trong spec file.

### Path Aliases

`tsconfig.json` map `@pages/*`, `@fixtures/*`, `@utils/*`, `@test-data/*` vào folder tương ứng. Dùng alias thay relative path khi import qua nhiều cấp thư mục.

---

## CI

GitHub Actions workflow tại [.github/workflows/playwright.yml](.github/workflows/playwright.yml) chạy khi push lên `main`/`develop` và khi có PR vào `main`. Dùng `BASE_URL` và `API_BASE_URL` từ repository secrets. HTML report được upload làm artifact trong 30 ngày.

Secrets cần cấu hình trên GitHub:
- `BASE_URL`
- `API_BASE_URL`
- `X_GI_AUTHORIZATION`
