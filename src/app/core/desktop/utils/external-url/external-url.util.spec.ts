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

  it('refuses an address that grows too long once normalized', () => {
    const accented: string = `https://cadenway.example/${'é'.repeat(2_000)}`;

    expect(accented.length).toBeLessThan(8_192);
    expect(externalUrlOf(accented)).toBeNull();
  });

  it('keeps only the recipient, subject and body fields of a mailto address', () => {
    expect(
      externalUrlOf(
        'mailto:support@cadenway.example?Subject=Hello%20there&attach=C:%5Csecret.txt&CC=a@b.example&body=Hi&x-evil=1',
      ),
    ).toBe('mailto:support@cadenway.example?Subject=Hello%20there&CC=a@b.example&body=Hi');
    expect(externalUrlOf('mailto:support@cadenway.example?ATTACH=/etc/passwd')).toBe(
      'mailto:support@cadenway.example',
    );
    expect(externalUrlOf('mailto:?to=a@b.example&bcc=c@d.example')).toBe(
      'mailto:?to=a@b.example&bcc=c@d.example',
    );
  });
});
