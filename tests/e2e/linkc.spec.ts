import { test } from '../../fixtures/base.fixture';

const LINK_URL = 'https://c-test.gotit.vn/Tp96FnWu/phone?gti=2';

test.describe('Voucher Link C - Nhap SDT', () => {

  test.beforeEach(async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.goto(LINK_URL);
  });

  // Happy Path
  test('TC-HAPPY-01: nhap SDT hop le -> chuyen sang trang OTP', async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.enterPhone(process.env.TEST_PHONE!);
    await nhapSDTLinkC.expectOTPPageVisible();
  });

  // Validation
  test('TC-VAL-01: de trong SDT -> button bi disable', async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.expectSubmitButtonDisabled();
  });

  test('TC-VAL-02: SDT sai dinh dang -> hien loi', async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.fillPhone('5465465465');
    // TODO: cap nhat message loi sau khi chay lan dau
    await nhapSDTLinkC.expectErrorMessage('Vui lòng nhập số điện thoại có tồn tại');
  });

  test('TC-VAL-03: nhap ky tu dac biet -> bi loc, o nhap trong', async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.fillPhone('abc@#$%');
    await nhapSDTLinkC.expectPhoneInputEmpty();
  });

  test('TC-VAL-05: nhap chua du 10 so -> button bi disable', async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.fillPhone('036883');
    await nhapSDTLinkC.expectSubmitButtonDisabled();
  });

  test('TC-VAL-04: xoa SDT bang nut clear -> o nhap trong va button bi disable', async ({ nhapSDTLinkC }) => {
    await nhapSDTLinkC.fillPhone(process.env.TEST_PHONE!);
    await nhapSDTLinkC.clearPhone();
    await nhapSDTLinkC.expectSubmitButtonDisabled();
  });

});
