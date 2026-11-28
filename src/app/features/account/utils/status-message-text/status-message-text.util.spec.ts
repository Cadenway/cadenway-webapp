import { describe, expect, it } from 'vitest';

import { statusMessageTextProblem } from './status-message-text.util';

describe('statusMessageTextProblem', () => {
  it('accepts a text of the mockup and an empty text, which clears the message', () => {
    expect(statusMessageTextProblem('In a meeting')).toBeNull();
    expect(statusMessageTextProblem('   ')).toBeNull();
    expect(statusMessageTextProblem('')).toBeNull();
  });

  it('refuses a control, separator or bidirectional character inside the text', () => {
    expect(statusMessageTextProblem('In a\tmeeting')).toBe('control');
    expect(statusMessageTextProblem('In a\u2028meeting')).toBe('control');
    expect(statusMessageTextProblem('In a \u202emeeting')).toBe('control');
    expect(statusMessageTextProblem('Out\u0085')).toBe('control');
  });

  it('refuses a text that shows nothing', () => {
    expect(statusMessageTextProblem('\u200b\u2060\u3164')).toBe('invisible');
    expect(statusMessageTextProblem(' \u2800 ')).toBe('invisible');
  });

  it('counts the length in UTF-16 code units once trimmed', () => {
    expect(statusMessageTextProblem(`  ${'a'.repeat(80)}  `)).toBeNull();
    expect(statusMessageTextProblem('a'.repeat(81))).toBe('too-long');
    expect(statusMessageTextProblem('\u{1F600}'.repeat(41))).toBe('too-long');
  });
});
