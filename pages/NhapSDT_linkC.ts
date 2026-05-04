import { Page, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class NhapSDTLinkC extends BasePage {
  // Trang nhập SĐT
  private readonly phoneInput = this.page.getByPlaceholder('Nhập số điện thoại của bạn');
  private readonly submitButton = this.page.getByRole('button', { name: 'Tiếp tục' });
  private readonly submitButtonWrapper = this.page.locator('._bottom-cta_t76qw_1');
  private readonly clearButton = this.page.locator('._icon_poy2f_51');
  private readonly errorMessage = this.page.locator('._msg_poy2f_25');

  // Trang kết quả voucher
  private readonly voucherTitle = this.page.getByText('Voucher Got It');

  constructor(page: Page) {
    super(page);
  }

  async goto(url: string = 'https://c-test.gotit.vn/Tp96FnWu/phone?gti=2') {
    await this.navigate(url);
    await this.waitForPageLoad();
  }

  async fillPhone(phone: string) {
    await this.phoneInput.fill(phone);
  }

  async clearPhone() {
    await this.clearButton.click({ force: true });
  }

  async enterPhone(phone: string) {
    await this.phoneInput.fill(phone);
    await this.page.waitForTimeout(2000);
    await this.submitButton.click({ force: true });
  }

  async expectOTPPageVisible() {
    await expect(this.page).toHaveURL(/otp/);
  }

  async expectSubmitButtonDisabled() {
    await expect(this.submitButtonWrapper).toBeVisible();
    await expect(this.submitButtonWrapper).toHaveClass(/_bottom-cta_t76qw_1 _disabled/);
  }

  async expectPhoneInputEmpty() {
    await expect(this.phoneInput).toHaveValue('');
  }

  async expectErrorMessage(message: string) {
    await expect(this.errorMessage).toHaveText(message);
  }

  async expectVoucherVisible() {
    await expect(this.voucherTitle).toBeVisible();
  }
}
