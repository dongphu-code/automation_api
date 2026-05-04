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
