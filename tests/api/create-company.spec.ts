import { test, expect } from '@playwright/test';
import { z } from 'zod';

const SuccessCompanySchema = z.object({
  tax_code: z.string().min(1),
  company_id: z.number(),
  created_at: z.string().regex(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/), // DD/MM/YYYY HH:mm:ss
});

const ErrorDetailSchema = z.object({
  field: z.string(),
  error_code: z.number(),
  message: z.string(),
});

const FailedCompanySchema = z.object({
  input: z.looseObject({}), // giữ nguyên input gốc (Zod v4: thay passthrough())
  errors: z.array(ErrorDetailSchema),
});

// Cả success lẫn error đều dùng cùng 1 schema, khác nhau ở status và data.failed/success
const ResponseSchema = z.object({
  status: z.enum(['success', 'error']),
  total: z.number(),
  success_count: z.number(),
  failed_count: z.number(),
  data: z.object({
    success: z.array(SuccessCompanySchema),
    failed: z.array(FailedCompanySchema),
  }),
});

/**
 * API: POST /api/v1/companies
 * Mô tả: Tạo mới công ty
 * Env:   IPO_URL    = base URL của IPO service
 *        X_API_KEY  = API key cho service này
 *
 * Cấu trúc request body:
 * {
 *   actor_id: number,
 *   companies: [{
 *     name: string,
 *     tax_code: string,        ← unique
 *     address: string,
 *     company_sector: number,
 *     company_size: number,
 *     company_location: number,
 *     company_type: number,
 *     commission_type: string, ← optional (có thể "")
 *     group_id: string,
 *     group_name: string,
 *   }]
 * }
 */

const BASE_URL = process.env.IPO_URL!;
const ENDPOINT = '/api/v1/companies';

const AUTH_HEADER = {
  'X-API-KEY': process.env.X_API_KEY!,
  'Content-Type': 'application/json',
};

// tax_code phải unique mỗi lần tạo
function uniqueTaxCode(): string {
  return `T${Date.now().toString().slice(-9)}`;
}

const validPayload = () => ({
  actor_id: 1,
  companies: [
    {
      name: `CTY API Test ${Date.now()}`,
      tax_code: uniqueTaxCode(),
      address: '102 Nguyễn Đình Chính',
      company_sector: 85,
      company_size: 17,
      company_location: 2,
      company_type: 9,
      commission_type: '',
      group_id: 'G003',
      group_name: 'Nhóm D',
    },
  ],
});

test.describe('Create Company API', () => {

  // ════════════════════════════════════════════════════════════
  // NHÓM 1 – AUTHENTICATION
  // ════════════════════════════════════════════════════════════

  test.describe('Authentication', () => {

    // TC-AUTH-01: API key hợp lệ → tạo công ty thành công
    test('TC-AUTH-01: should return 200 with valid API key', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: validPayload(),
      });
      expect(response.status()).toBe(200);
    });

    // TC-AUTH-02: Không có API key → báo lỗi
    test('TC-AUTH-02: should fail when API key is missing', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: { 'Content-Type': 'application/json' },
        data: validPayload(),
      });
      // TODO: xác nhận status/error msg thực tế sau khi chạy lần đầu
      const body = await response.json();
      console.log('TC-AUTH-02 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-AUTH-03: API key sai → báo lỗi
    test('TC-AUTH-03: should fail when API key is invalid', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: { 'X-API-KEY': 'invalid_key_abc123', 'Content-Type': 'application/json' },
        data: validPayload(),
      });
      // TODO: xác nhận status/error msg thực tế sau khi chạy lần đầu
      const body = await response.json();
      console.log('TC-AUTH-03 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 2 – HAPPY PATH
  // ════════════════════════════════════════════════════════════

  test.describe('Happy Path', () => {

    // TC-HAPPY-01: Tạo công ty với đầy đủ field hợp lệ → thành công
    test('TC-HAPPY-01: should create company successfully with valid payload', async ({ request }) => {
      const payload = validPayload();

      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });

      expect(response.status()).toBe(200);

      const body = ResponseSchema.parse(await response.json());

      expect(body.status).toBe('success');
      expect(body.total).toBe(1);
      expect(body.success_count).toBe(1);
      expect(body.failed_count).toBe(0);
      expect(body.data.success).toHaveLength(1);
      expect(body.data.success[0].tax_code).toBe(payload.companies[0].tax_code);
      expect(body.data.success[0].company_id).toBeGreaterThan(0);
      expect(body.data.failed).toHaveLength(0);
    });

    // TC-HAPPY-02: Tạo nhiều công ty cùng lúc → total và success_count khớp số lượng
    test('TC-HAPPY-02: should create multiple companies in one request', async ({ request }) => {
      const companies = [
        {
          name: `CTY API Test A ${Date.now()}`,
          tax_code: uniqueTaxCode(),
          address: '102 Nguyễn Đình Chính',
          company_sector: 85,
          company_size: 17,
          company_location: 2,
          company_type: 9,
          commission_type: '',
          group_id: 'G003',
          group_name: 'Nhóm D',
        },
        {
          name: `CTY API Test B ${Date.now()}`,
          tax_code: uniqueTaxCode(),
          address: '200 Lê Văn Sỹ',
          company_sector: 85,
          company_size: 17,
          company_location: 2,
          company_type: 9,
          commission_type: '',
          group_id: 'G003',
          group_name: 'Nhóm D',
        },
      ];

      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { actor_id: 1, companies },
      });

      expect(response.status()).toBe(200);
      const body = ResponseSchema.parse(await response.json());

      expect(body.total).toBe(2);
      expect(body.success_count).toBe(2);
      expect(body.data.success).toHaveLength(2);
    });

    // TC-HAPPY-03: commission_type = "" → vẫn tạo được (field optional)
    test('TC-HAPPY-03: should create company with empty commission_type', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: validPayload(),
      });

      expect(response.status()).toBe(200);
      const body = ResponseSchema.parse(await response.json());
      expect(body.success_count).toBe(1);
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 3 – REQUIRED FIELDS
  // Thiếu từng field bắt buộc → API phải báo lỗi
  // ════════════════════════════════════════════════════════════

  test.describe('Required Fields', () => {

    // TC-REQ-01: Thiếu actor_id
    test('TC-REQ-01: should fail when actor_id is missing', async ({ request }) => {
      const { actor_id, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      // TODO: cập nhật error code/msg sau khi chạy lần đầu
      const body = await response.json();
      console.log('TC-REQ-01 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-REQ-02: Thiếu companies array
    test('TC-REQ-02: should fail when companies is missing', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { actor_id: 1 },
      });
      const body = await response.json();
      console.log('TC-REQ-02 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-REQ-03: Thiếu name trong company
    test('TC-REQ-03: should fail when company name is missing', async ({ request }) => {
      const payload = validPayload();
      const { name, ...company } = payload.companies[0];
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, companies: [company] },
      });
      const body = await response.json();
      console.log('TC-REQ-03 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-REQ-04: Thiếu tax_code trong company
    test('TC-REQ-04: should fail when tax_code is missing', async ({ request }) => {
      const payload = validPayload();
      const { tax_code, ...company } = payload.companies[0];
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, companies: [company] },
      });
      const body = await response.json();
      console.log('TC-REQ-04 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-REQ-05: Body rỗng
    test('TC-REQ-05: should fail when body is empty', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: {},
      });
      const body = await response.json();
      console.log('TC-REQ-05 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 4 – FIELD VALIDATION
  // Giá trị sai định dạng → API phải báo lỗi
  // ════════════════════════════════════════════════════════════

  test.describe('Field Validation', () => {

    // TC-VAL-01: tax_code rỗng
    test('TC-VAL-01: should fail when tax_code is empty string', async ({ request }) => {
      const payload = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, companies: [{ ...payload.companies[0], tax_code: '' }] },
      });
      const body = await response.json();
      console.log('TC-VAL-01 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-VAL-02: company_sector không tồn tại
    test('TC-VAL-02: should fail with non-existent company_sector', async ({ request }) => {
      const payload = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, companies: [{ ...payload.companies[0], company_sector: 99999 }] },
      });
      const body = await response.json();
      console.log('TC-VAL-02 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-VAL-03: company_type không tồn tại
    test('TC-VAL-03: should fail with non-existent company_type', async ({ request }) => {
      const payload = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, companies: [{ ...payload.companies[0], company_type: 99999 }] },
      });
      const body = await response.json();
      console.log('TC-VAL-03 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

    // TC-VAL-04: companies là array rỗng
    test('TC-VAL-04: should fail when companies array is empty', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { actor_id: 1, companies: [] },
      });
      const body = await response.json();
      console.log('TC-VAL-04 response:', JSON.stringify(body, null, 2));
      expect(response.status()).not.toBe(200);
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 5 – DUPLICATE
  // ════════════════════════════════════════════════════════════

  test.describe('Duplicate', () => {

    // TC-DUP-01: Tạo 2 công ty cùng tax_code → lần 2 phải báo lỗi
    test('TC-DUP-01: should fail on duplicate tax_code', async ({ request }) => {
      const payload = validPayload(); // tax_code cố định dùng lại

      const res1 = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      expect(res1.status()).toBe(200);

      const res2 = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      // TODO: cập nhật error code sau khi chạy lần đầu
      const body = await res2.json();
      console.log('TC-DUP-01 response:', JSON.stringify(body, null, 2));
      expect(res2.status()).not.toBe(200);
    });

  });

});
