import { test as base } from '@playwright/test';
import { NhapSDTLinkC } from '../pages/NhapSDT_linkC';

type Pages = {
  nhapSDTLinkC: NhapSDTLinkC;
};

export const test = base.extend<Pages>({
  nhapSDTLinkC: async ({ page }, use) => {
    await use(new NhapSDTLinkC(page));
  },
});

export { expect } from '@playwright/test';
