import fs from 'fs';
import path from 'path';

export default async function globalSetup() {
  const dirs = ['playwright-report', 'test-results'];
  for (const dir of dirs) {
    const fullPath = path.resolve(__dirname, dir);
    if (fs.existsSync(fullPath)) {
      fs.rmSync(fullPath, { recursive: true, force: true });
    }
  }
}
