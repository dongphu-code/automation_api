import { test, expect } from '@playwright/test';
import { DbClient } from '@utils/db-client';
import { z } from 'zod';

const VoucherSchema = z.object({
  transactionRefId: z.string().nullable(),
  voucherCode: z.string(),                                         // "" khi isConvertToCoverLink = 1
  voucherLink: z.union([z.url(), z.literal('')]),                  // "" khi isConvertToCoverLink = 1
  voucherImageLink: z.union([z.url(), z.literal('')]),             // "" khi isConvertToCoverLink = 1
  voucherLinkCode: z.string(),                                     // "" khi isConvertToCoverLink = 1
  voucherCoverLink: z.union([z.url(), z.literal('')]).nullable(),  // "" khi isConvertToCoverLink = 0
  voucherCoverLinkCode: z.string().nullable(),                     // "" khi isConvertToCoverLink = 0
  voucherSerial: z.string().min(1),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  product: z.object({
    productId: z.number(),
    productNm: z.string(),
    productImg: z.url(),
    brandId: z.number(),
    brandNm: z.string(),
    link: z.url(),
    size: z.object({
      sizeId: z.number(),
      priceNm: z.string(),
      pricePrice: z.number(),
    }),
  }),
});

const TransactionResponseSchema = z.array(
  z.object({
    refId: z.string(),
    invoiceNo: z.string(),
    vouchers: z.array(VoucherSchema).min(1),
  })
);

const ErrorSchema = z.object({
  code: z.string(),
  msg: z.string(),
});

/**
 * API: POST /api/v2.1/transaction
 * Mô tả: Tạo giao dịch voucher (create transaction)
 * Env:   X_GI_AUTHORIZATION = token lấy từ .env
 *
 * Cấu trúc request body:
 * {
 *   productId: number,
 *   productPriceId: string,
 *   quantity: string,
 *   campaignNm: string,
 *   expiryDate: string (YYYY-MM-DD),
 *   receiver_name: string,       ← optional
 *   email: string,
 *   phone: string,
 *   transactionRefId: string,    ← optional (null trong response nếu không truyền)
 *   isConvertToCoverLink: number (0 | 1),
 *   use_otp: number (0 | 1),
 *   otp_type: number
 * }
 */

const BASE_URL = 'https://biz-test.gotit.vn';
const ENDPOINT = '/api/v2.1/transaction';

const AUTH_HEADER = {
  'X-GI-Authorization': process.env.X_GI_AUTHORIZATION!,
  'Content-Type': 'application/json',
};

function uniqueRefId(): string {
  return `STG-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const validPayload = () => ({
  productId: 1408,
  productPriceId: '2765',
  quantity: '1',
  campaignNm: 'Link V Oder Gộp thuong tin 1',
  expiryDate: '2026-12-21',
  receiver_name: 'Phunhận',
  email: 'phu.dong@gotit.vn',
  phone: '0368835839',
  transactionRefId: uniqueRefId(),
  isConvertToCoverLink: 0,
  use_otp: 0,
  otp_type: 1,
});

test.describe('Create Transaction API', () => {

  // ════════════════════════════════════════════════════════════
  // NHÓM 1 – AUTHENTICATION
  // ════════════════════════════════════════════════════════════

  test.describe('Authentication', () => {

    // TC-AUTH-01: Token hợp lệ → phải tạo transaction thành công
    test('TC-AUTH-01: should return 200 with valid token', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: validPayload(),
      });
      expect(response.status()).toBe(200);
    });

    // TC-AUTH-02: Không có token → status 200 với error msg "API Key is empty"
    test('TC-AUTH-02: should return error msg when token is missing', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: { 'Content-Type': 'application/json' },
        data: validPayload(),
      });
      expect(response.status()).toBe(200);
      const body = ErrorSchema.parse(await response.json());
      expect(body.msg).toBe('API Key is empty');
    });

    // TC-AUTH-03: Token sai → API trả 200 với error code 0002 (endpoint xử lý auth trong body)
    test('TC-AUTH-03: should return error code 0002 when token is invalid', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: {
          'X-GI-Authorization': 'invalid_token_abc123',
          'Content-Type': 'application/json',
        },
        data: validPayload(),
      });
      const body = ErrorSchema.parse(await response.json());
      expect(body.code).toBe('0002');
      expect(body.msg).toContain('API Key is not valid');
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 2 – HAPPY PATH
  // ════════════════════════════════════════════════════════════

  test.describe('Happy Path', () => {

    // TC-HAPPY-01: Tạo transaction với đầy đủ field hợp lệ → thành công, verify voucher trong DB
    test('TC-HAPPY-01: should create transaction successfully with valid payload', async ({ request }) => {
      const payload = validPayload();

      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });

      expect(response.status()).toBe(200);

      const body = TransactionResponseSchema.parse(await response.json());
      expect(body[0].vouchers[0].expiryDate).toBe(payload.expiryDate);

      const voucherCode = body[0].vouchers[0].voucherCode;
      const db = new DbClient();
      await db.connect();
      const rows = await db.query<{ code: string }>(
        'SELECT code FROM gotit.voucher WHERE code = ?',
        [voucherCode]
      );
      await db.disconnect();

      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].code).toBe(voucherCode);
    });

    // TC-HAPPY-02: isConvertToCoverLink = 1 → tạo thành công, voucherCoverLink có giá trị
    test('TC-HAPPY-02: should create transaction with isConvertToCoverLink = 1', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), isConvertToCoverLink: 1 },
      });
      expect(response.status()).toBe(200);
      const body = TransactionResponseSchema.parse(await response.json());
      expect(body[0].vouchers.length).toBeGreaterThan(0);
    });

    // TC-HAPPY-03: use_otp = 0 → tạo thành công
    test('TC-HAPPY-03: should create transaction with use_otp = 0', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), use_otp: 0 },
      });
      expect(response.status()).toBe(200);
      const body = TransactionResponseSchema.parse(await response.json());
      expect(body[0].vouchers.length).toBeGreaterThan(0);
    });

    // TC-HAPPY-04: receiver_name là optional → thiếu vẫn tạo thành công
    test('TC-HAPPY-04: should create transaction successfully without receiver_name', async ({ request }) => {
      const { receiver_name, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      expect(response.status()).toBe(200);
      const body = TransactionResponseSchema.parse(await response.json());
      expect(body[0].vouchers.length).toBeGreaterThan(0);
    });

    // TC-HAPPY-05: transactionRefId là optional → thiếu vẫn tạo thành công, field null trong response
    test('TC-HAPPY-05: should create transaction successfully without transactionRefId', async ({ request }) => {
      const { transactionRefId, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      expect(response.status()).toBe(200);
      const json = await response.json();
      console.log('TC-HAPPY-05 response:', JSON.stringify(json));
      const body = TransactionResponseSchema.parse(json);
      expect(body[0].vouchers[0].transactionRefId).toBeNull();
    });

    // TC-HAPPY-06: isConvertToCoverLink = 1 → verify cover link tồn tại trong DB gotit.cover_link
    test('TC-HAPPY-06: should persist cover link in DB when isConvertToCoverLink = 1', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), isConvertToCoverLink: 1 },
      });

      expect(response.status()).toBe(200);
      const body = TransactionResponseSchema.parse(await response.json());

      const voucherCoverLinkCode = body[0].vouchers[0].voucherCoverLinkCode;
      expect(voucherCoverLinkCode).not.toBeNull();
      expect(voucherCoverLinkCode).not.toBe('');

      const db = new DbClient();
      await db.connect();
      const rows = await db.query<{ link: string }>(
        'SELECT link FROM gotit.cover_link WHERE link = ?',
        [voucherCoverLinkCode]
      );
      await db.disconnect();

      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].link).toBe(voucherCoverLinkCode);
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 3 – REQUIRED FIELDS
  // Thiếu từng field bắt buộc → API phải báo lỗi
  // ════════════════════════════════════════════════════════════

  test.describe('Required Fields', () => {

    // TC-REQ-01: Thiếu productId → code 1011
    test('TC-REQ-01: should fail with code 1011 when productId is missing', async ({ request }) => {
      const { productId, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('1011');
    });

    // TC-REQ-02: Thiếu productPriceId → msg Quantity is not valid
    test('TC-REQ-02: should fail when productPriceId is missing', async ({ request }) => {
      const { productPriceId, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.msg).toBe('Quantity is not valid');
    });

    // TC-REQ-03: Thiếu quantity → msg Quantity is not valid
    test('TC-REQ-03: should fail when quantity is missing', async ({ request }) => {
      const { quantity, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.msg).toBe('Quantity is not valid');
    });

    // TC-REQ-04: Thiếu email khi use_otp=1, otp_type=7 → msg Otp require email
    test('TC-REQ-04: should fail when email is missing with otp_type=7', async ({ request }) => {
      const { email, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, use_otp: 1, otp_type: 7 },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.msg).toBe('Otp require email');
    });

    // TC-REQ-05: Thiếu phone khi use_otp=1, otp_type=1 → msg Otp require phone number
    test('TC-REQ-05: should fail when phone is missing with otp_type=1', async ({ request }) => {
      const { phone, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...payload, use_otp: 1, otp_type: 1 },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.msg).toBe('Otp require phone number');
    });

    // TC-REQ-06: Thiếu expiryDate → code 1010
    test('TC-REQ-06: should fail with code 1010 when expiryDate is missing', async ({ request }) => {
      const { expiryDate, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('1010');
    });

    // TC-REQ-07: Thiếu campaignNm → code 1014
    test('TC-REQ-07: should fail with code 1014 when campaignNm is missing', async ({ request }) => {
      const { campaignNm, ...payload } = validPayload();
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('1014');
    });

    // TC-REQ-08: Body rỗng → code 5006
    test('TC-REQ-08: should fail with code 5006 when body is empty', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: {},
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('5006');
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 4 – FIELD VALIDATION
  // Giá trị sai định dạng → API phải báo lỗi
  // ════════════════════════════════════════════════════════════

  test.describe('Field Validation', () => {

    // TC-VAL-01: Email sai định dạng
    test('TC-VAL-01: should fail with invalid email format', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), email: 'not-an-email', use_otp: 1, otp_type: 7 },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.msg).toBe('Email is not valid');
    });

    // TC-VAL-02: Phone không hợp lệ
    test('TC-VAL-02: should fail with invalid phone number', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), phone: '12f3', use_otp: 1, otp_type: 1 },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.msg).toBe('Phone number is not valid');
    });

    // TC-VAL-03: expiryDate sai format (không phải YYYY-MM-DD) → code 1010
    test('TC-VAL-03: should fail with invalid expiryDate format', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), expiryDate: '21-12-2026' },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('1010');
    });

    // TC-VAL-04: expiryDate trong quá khứ → code 1010
    test('TC-VAL-04: should fail with expiryDate in the past', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), expiryDate: '2020-01-01' },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('1010');
    });

    // TC-VAL-05: quantity = "0" → code 5006
    test('TC-VAL-05: should fail when quantity is 0', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), quantity: '0' },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('5006');
    });

    // TC-VAL-06: quantity âm → code 1011
    test('TC-VAL-06: should fail when quantity is negative', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), quantity: '-1' },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('1011');
    });

    // TC-VAL-07: productId không tồn tại → code 2001
    test('TC-VAL-07: should fail with non-existent productId', async ({ request }) => {
      const response = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: { ...validPayload(), productId: 100400 },
      });
      const error_body = ErrorSchema.parse(await response.json());
      expect(error_body.code).toBe('2001');
    });

  });

  // ════════════════════════════════════════════════════════════
  // NHÓM 5 – DUPLICATE
  // ════════════════════════════════════════════════════════════

  test.describe('Duplicate', () => {

    // TC-DUP-01: Gửi cùng transactionRefId 2 lần → lần 2 phải báo lỗi code 2008
    test('TC-DUP-01: should fail on duplicate transactionRefId', async ({ request }) => {
      const payload = validPayload();

      const res1 = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      expect(res1.status()).toBe(200);

      const res2 = await request.post(`${BASE_URL}${ENDPOINT}`, {
        headers: AUTH_HEADER,
        data: payload,
      });
      const error_body = ErrorSchema.parse(await res2.json());
      expect(error_body.code).toBe('2008');
    });

  });

});
