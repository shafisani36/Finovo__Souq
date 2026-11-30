import { beforeEach, describe, expect, it, vi } from 'vitest';

const token = (payload: object) => `x.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.y`;

describe('API client session', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.resetModules();
  });

  it('keeps the access token in memory only and removes one left by older builds', async () => {
    window.localStorage.setItem('souq_access_token', 'old-token');
    const { apiClient } = await import('./client');
    expect(window.localStorage.getItem('souq_access_token')).toBeNull();

    apiClient.setSession({ accessToken: token({ sid: 'session-1' }) });
    expect(apiClient.getAccessToken()).toContain('x.');
    expect(Object.values({ ...window.localStorage }).some((v) => String(v).includes('x.'))).toBe(false);
    expect(window.localStorage.getItem('souq_session_id')).toBe('session-1');
    expect(apiClient.hasSession()).toBe(true);

    apiClient.setSession(null);
    expect(apiClient.hasSession()).toBe(false);
    expect(window.localStorage.getItem('souq_session_id')).toBeNull();
  });

  it('remembers a signed-in browser after a reload so the token can be refreshed', async () => {
    window.localStorage.setItem('souq_session_id', 'session-2');
    const { apiClient } = await import('./client');
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.hasSession()).toBe(true);
  });
});
