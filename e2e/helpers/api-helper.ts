const API_BASE = 'http://localhost:3000';

export interface RegisterData {
  email: string;
  password: string;
  name: string;
}

export class ApiHelper {
  async registerUser(data: RegisterData): Promise<void> {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Register failed (${res.status}): ${body}`);
    }
  }

  async loginAndGetCookies(email: string, password: string): Promise<string[]> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
      redirect: 'manual',
    });
    const cookies = res.headers.getSetCookie();
    return cookies;
  }
}
