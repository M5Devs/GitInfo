import { describe, expect, it } from 'vitest';
import {
  oauthConnectingMessage,
  oauthFailureMessage,
  oauthSuccessMessage,
} from '../src/utils/oauthFeedback';

describe('OAuth feedback messages', () => {
  it('builds provider-specific loading and success messages', () => {
    expect(oauthConnectingMessage('gitlab')).toBe('🔄 Connecting your GitLab account...');
    expect(oauthConnectingMessage('codeberg')).toBe('🔄 Connecting your Codeberg account...');
    expect(oauthSuccessMessage('github')).toBe('✅ Successfully connected GitHub account!');
    expect(oauthSuccessMessage('gitlab')).toBe('✅ Successfully connected GitLab account!');
  });

  it('includes backend error details in the failure message', () => {
    expect(oauthFailureMessage('gitlab', new Error('The provided authorization grant is invalid'))).toBe(
      '❌ GitLab OAuth Failed: The provided authorization grant is invalid'
    );
    expect(oauthFailureMessage('codeberg', 'Network request failed')).toBe(
      '❌ Codeberg OAuth Failed: Network request failed'
    );
  });
});
