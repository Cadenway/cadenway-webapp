import { describe, expect, it } from 'vitest';

import { externalUrlOf } from './external-url.util';

describe('externalUrlOf', () => {
  it('accepts absolute https and mailto addresses', () => {
    expect(externalUrlOf('https://cadenway.example/en/legal/terms')).toBe(
      'https://cadenway.example/en/legal/terms',
    );
    expect(externalUrlOf('mailto:support@cadenway.example')).toBe(
      'mailto:support@cadenway.example',
    );
  });

  it.each([
    ['http', 'http://cadenway.example/'],
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:text/html,<p>hi</p>'],
    ['file', 'file:///C:/Windows/notepad.exe'],
    ['cadenway', 'cadenway://auth/callback?code=x&state=y'],
    ['relative', '/en/login'],
    ['protocol-relative', '//evil.example/'],
    ['credentials', 'https://user:secret@cadenway.example/'],
    ['user only', 'https://user@cadenway.example/'],
    ['empty', ''],
  ])('refuses a %s address', (_kind: string, url: string) => {
    expect(externalUrlOf(url)).toBeNull();
  });

  it('refuses what is not a string or too long', () => {
    expect(externalUrlOf(42)).toBeNull();
    expect(externalUrlOf(`https://cadenway.example/${'a'.repeat(9_000)}`)).toBeNull();
  });
});
