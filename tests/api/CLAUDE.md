# API Testing Guide

Hướng dẫn viết test cho `tests/api/`. File này được load tự động khi làm việc trong thư mục này.

---

## PHẦN 2 — Quy trình từ curl đến file test

### Bước 1: Nhận curl → Hỏi response trước khi viết

Khi user cung cấp curl, **KHÔNG viết file ngay**. Hỏi đủ 2 câu:

1. **Cấu trúc response thành công** (paste JSON example)?
2. **Cấu trúc response lỗi** (paste JSON example)?

> **Lý do**: Mỗi API có format lỗi khác nhau. Có API trả `{code, msg}`, có API trả cùng structure với `status: "error"` và `data.failed[]`. Nếu không hỏi trước sẽ phải refactor lại toàn bộ schema và assertions sau.

Sau khi có đủ cả 2 response, mới tạo file `tests/api/<tên-api>.spec.ts`.

---

### Bước 2: Tạo Zod schema từ response thực tế

Khai báo schema ở đầu file, trước tất cả constants:

```typescript
import { test, expect } from '@playwright/test';
import { DbClient } from '@utils/db-client';
import { z } from 'zod';

// Schema response thành công — build từ JSON example của API
const ItemSchema = z.object({
  id: z.number(),
  name: z.string().min(1),
  // ... các field khác
});
const ResponseSchema = z.array(ItemSchema); // hoặc z.object(...) nếu không phải array

// Schema response lỗi — build từ JSON error example của API
// Ví dụ 1: API trả {code, msg}
const ErrorSchema = z.object({
  code: z.string(),
  msg: z.string(),
});

// Ví dụ 2: API trả cùng structure, status = "error"
const ErrorSchema = z.object({
  status: z.literal('error'),
  data: z.object({
    failed: z.array(z.object({
      input: z.looseObject({}),
      errors: z.array(z.object({
        field: z.string(),
        error_code: z.number(),
        message: z.string(),
      })),
    })),
  }),
}).passthrough();
```

**Zod v4 — các pattern hay gặp:**

```typescript
z.string().min(1)                            // string không rỗng
z.string()                                   // string có thể rỗng ""
z.string().nullable()                        // string hoặc null
z.url()                                      // URL hợp lệ (không dùng z.string().url() — deprecated)
z.union([z.url(), z.literal('')])            // URL hoặc ""
z.union([z.url(), z.literal('')]).nullable() // URL, "" hoặc null
z.string().regex(/^\d{4}-\d{2}-\d{2}$/)     // date YYYY-MM-DD
z.string().regex(/^\d{2}\/\d{2}\/\d{4}.*/)  // date DD/MM/YYYY
z.number()
z.enum(['active', 'inactive'])
z.array(ItemSchema).min(1)                   // array ít nhất 1 phần tử
z.looseObject({})                            // object cho phép unknown keys (Zod v4, thay .passthrough())
z.literal('success')                         // giá trị cố định
z.enum(['success', 'error'])                 // một trong các giá trị
```

> **Đặt tên**: Dùng `ErrorSchema`, `ResponseSchema` — **không** dùng `error`, `response` (đè built-in JS).

---

### Bước 3: Cấu trúc file spec

```typescript
// 1. Imports
// 2. Zod schemas (ResponseSchema, ErrorSchema)
// 3. Constants (BASE_URL, ENDPOINT, AUTH_HEADER)
// 4. Helper functions (uniqueRefId, uniqueTaxCode, ...)
// 5. validPayload() factory function
// 6. test.describe với 5 nhóm
```

**5 nhóm test theo thứ tự:**

```typescript
test.describe('Tên API', () => {
  test.describe('Authentication', () => { ... });   // TC-AUTH-xx
  test.describe('Happy Path', () => { ... });        // TC-HAPPY-xx
  test.describe('Required Fields', () => { ... });   // TC-REQ-xx
  test.describe('Field Validation', () => { ... });  // TC-VAL-xx
  test.describe('Duplicate', () => { ... });         // TC-DUP-xx (nếu có unique field)
});
```

**Pattern từng nhóm:**

```typescript
// ── Authentication ──
// Luôn dùng ErrorSchema.parse() để verify, không raw body.code
test('TC-AUTH-02: ...', async ({ request }) => {
  const body = ErrorSchema.parse(await response.json());
  expect(body.msg).toBe('API Key is empty');
});

// ── Happy Path ──
// Luôn dùng ResponseSchema.parse() — throw ZodError ngay nếu sai schema
// Optional field → thêm test case riêng ở đây (không để ở Required Fields)
test('TC-HAPPY-01: ...', async ({ request }) => {
  const payload = validPayload(); // lưu payload để dùng lại refId/tax_code
  const body = ResponseSchema.parse(await response.json());
  // DB verify nếu cần
  const db = new DbClient();
  await db.connect();
  const rows = await db.query<{ col: string }>('SELECT col FROM tbl WHERE col = ?', [value]);
  await db.disconnect();
  expect(rows[0].col).toBe(value);
});

// ── Required Fields ──
// Dùng destructuring để bỏ field, KHÔNG dùng spread với undefined
test('TC-REQ-01: ...', async ({ request }) => {
  const { fieldName, ...payload } = validPayload();
  const error_body = ErrorSchema.parse(await response.json());
  expect(error_body.code).toBe('xxxx');
});

// ── Field Validation ──
// Override field bằng spread
test('TC-VAL-01: ...', async ({ request }) => {
  const response = await request.post(URL, {
    data: { ...validPayload(), fieldName: 'invalid-value' },
  });
  const error_body = ErrorSchema.parse(await response.json());
  expect(error_body.msg).toBe('...');
});

// ── Duplicate ──
// Gọi API 2 lần với cùng payload, lần 2 phải lỗi
test('TC-DUP-01: ...', async ({ request }) => {
  const payload = validPayload();
  const res1 = await request.post(URL, { headers, data: payload });
  expect(res1.status()).toBe(200);
  const res2 = await request.post(URL, { headers, data: payload });
  const error_body = ErrorSchema.parse(await res2.json());
  expect(error_body.code).toBe('xxxx');
});
```

**Chaining 2 API (POST → POST):**

```typescript
test('chain two APIs', async ({ request }) => {
  const res1 = await request.post(`${BASE_URL}/api/step-one`, { data: { param: 'value' } });
  const { transactionId } = (await res1.json()).data;

  const res2 = await request.post(`${BASE_URL}/api/step-two`, { data: { transactionId } });
  expect(res2.status()).toBe(200);
});
```

---

## PHẦN 3 — Gen testcase từ tài liệu / error codes

### Khi user cung cấp tài liệu API hoặc danh sách error codes

Hỏi user cung cấp một trong các thứ sau trước khi gen test:

1. **Danh sách error codes** — ví dụ: `1010: expiryDate invalid`, `1011: productId not found`
2. **API documentation** — mô tả các field bắt buộc, optional, kiểu dữ liệu, constraint
3. **Swagger / OpenAPI spec** — nếu có

**Sau khi có tài liệu, gen test theo nguyên tắc:**

| Loại thông tin | Nhóm test tương ứng |
|---|---|
| Field bắt buộc (required) | `Required Fields` — 1 TC per field |
| Field optional | `Happy Path` — test thiếu field vẫn thành công |
| Error code cụ thể (vd: 1010) | `Required Fields` hoặc `Field Validation` — assert đúng code |
| Constraint (min/max, format, enum) | `Field Validation` — test boundary và sai format |
| Unique constraint | `Duplicate` — gửi 2 lần cùng giá trị |
| Enum values | `Field Validation` — test giá trị ngoài enum |

**Ví dụ: user cung cấp error code list:**

```
1010 — expiryDate không hợp lệ hoặc thiếu
1011 — productId không tồn tại
1014 — campaignNm thiếu
2008 — transactionRefId bị duplicate
5006 — quantity không hợp lệ
```

→ Tự động map thành test cases:

```typescript
// TC-REQ-06: Thiếu expiryDate → code 1010
test('TC-REQ-06: should fail with code 1010 when expiryDate is missing', ...);

// TC-VAL-03: expiryDate sai format → code 1010
test('TC-VAL-03: should fail with code 1010 when expiryDate format is invalid', ...);

// TC-REQ-01: Thiếu productId → code 1011
test('TC-REQ-01: should fail with code 1011 when productId is missing', ...);

// TC-DUP-01: duplicate transactionRefId → code 2008
test('TC-DUP-01: should fail with code 2008 on duplicate transactionRefId', ...);
```

**Nếu user cung cấp Swagger/tài liệu mô tả field:**

- Field `required: true` → tạo TC-REQ
- Field `required: false` → tạo TC-HAPPY (optional)
- Field có `enum` → tạo TC-VAL với giá trị ngoài enum
- Field có `format: date` / regex → tạo TC-VAL với sai format và đúng format
- Field có `minimum/maximum` → tạo TC-VAL với boundary values (0, -1, max+1)
