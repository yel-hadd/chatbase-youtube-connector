import { describe, expect, it } from 'vitest';
import { redact, registerSecret } from '../src/util/log.js';

describe('redact', () => {
  it('masks registered secrets and token patterns', () => {
    registerSecret('cb-secret-12345');
    expect(redact('k=cb-secret-12345 Bearer abcdefgh123 apify_api_ABCDEFGH12 https://x?key=AIzaXYZ&a=1')).toBe(
      'k=*** Bearer *** apify_api_*** https://x?key=***&a=1',
    );
    registerSecret('abc'); // under 8 chars: ignored, or it would mask ordinary words
    expect(redact('abcdef')).toBe('abcdef');
  });
});
