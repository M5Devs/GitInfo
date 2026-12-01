import { describe, it, expect, vi, afterEach } from 'vitest';
import { onRequest } from '../functions/api/auth/gitlab';

const env = {
  GITLAB_CLIENT_ID: 'client-id',
  GITLAB_CLIENT_SECRET: 'client-secret',
};

function makeContext(request: Request) {
  return {
    request,
    env,
    params: {},
    data: {},
    next: vi.fn(),
    waitUntil: vi.fn(),
  };
}

describe('GitLab OAuth handler', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exchanges the code with authorization_code and the exact redirect URI', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      json: async () => ({
        access_token: 'oauth-access-token',
        token_type: 'bearer',
        scope: 'api',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const request = new Request('https://gitinfo.pages.dev/api/auth/gitlab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'auth-code',
        redirect_uri: 'https://gitinfo.pages.dev/',
      }),
    });

    const response = await onRequest(makeContext(request));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      access_token: 'oauth-access-token',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://gitlab.com/oauth/token');
    expect(init).toMatchObject({
      method: 'POST',
      headers: expect.objectContaining({
        'Content-Type': 'application/x-www-form-urlencoded',
      }),
    });

    const body = new URLSearchParams(init.body as string);
    expect(Object.fromEntries(body)).toMatchObject({
      client_id: 'client-id',
      client_secret: 'client-secret',
      code: 'auth-code',
      grant_type: 'authorization_code',
      redirect_uri: 'https://gitinfo.pages.dev/',
    });
  });
});
