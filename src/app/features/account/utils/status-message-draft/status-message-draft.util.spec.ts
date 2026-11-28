import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type FieldTree, form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import type { StatusMessageDraft } from '../../models/status-message/status-message.interface';
import { draftOf, inputOf, sameDraft, statusMessageRules } from './status-message-draft.util';

/**
 * Function draftForm
 *
 * @description
 * A form of a draft with the status message rules.
 *
 * @param {StatusMessageDraft} draft - The draft.
 * @param {boolean} locked - Whether the draft is read-only.
 * @returns {FieldTree<StatusMessageDraft>} Its form.
 */
function draftForm(
  draft: StatusMessageDraft,
  locked: boolean = false,
): FieldTree<StatusMessageDraft> {
  const model: WritableSignal<StatusMessageDraft> = signal(draft);
  return TestBed.runInInjectionContext(() =>
    form(model, (path) => {
      statusMessageRules(path, () => locked);
    }),
  );
}

describe('status message draft', () => {
  it('starts an empty draft with chat and never, as the mockup dialog opens', () => {
    expect(draftOf(null)).toEqual({ icon: 'chat', text: '', clearAfter: 'never' });
    expect(
      draftOf({ icon: 'users', text: 'In a meeting', clearAfter: '1-hour', clearsAt: 1 }),
    ).toEqual({ icon: 'users', text: 'In a meeting', clearAfter: '1-hour' });
  });

  it('saves the trimmed text', () => {
    expect(inputOf({ icon: 'users', text: '  In a meeting ', clearAfter: '1-hour' })).toEqual({
      icon: 'users',
      text: 'In a meeting',
      clearAfter: '1-hour',
    });
  });

  it('counts two empty texts as the same whatever their pictogram and choice', () => {
    expect(
      sameDraft(
        { icon: 'users', text: ' ', clearAfter: '1-hour' },
        { icon: 'chat', text: '', clearAfter: 'never' },
      ),
    ).toBe(true);
    expect(
      sameDraft(
        { icon: 'users', text: 'In a meeting', clearAfter: '1-hour' },
        { icon: 'users', text: 'In a meeting', clearAfter: '4-hours' },
      ),
    ).toBe(false);
  });

  it('accepts an empty text, which clears, and refuses an invisible one', () => {
    expect(draftForm({ icon: 'chat', text: '', clearAfter: null })().valid()).toBe(true);
    expect(
      draftForm({ icon: 'chat', text: '\u200b', clearAfter: 'never' }).text().errors()[0]?.message,
    ).toBe('Enter a visible text.');
  });

  it('asks a choice for a text saved with one this version does not know', () => {
    expect(
      draftForm({ icon: 'chat', text: 'Launch day', clearAfter: null }).clearAfter().errors()[0]
        ?.message,
    ).toBe('Choose when to clear the message.');
  });

  it('makes the whole draft read-only while locked', () => {
    const locked: FieldTree<StatusMessageDraft> = draftForm(
      { icon: 'users', text: 'In a meeting', clearAfter: '1-hour' },
      true,
    );

    expect(locked().disabled()).toBe(true);
    expect(locked.text().disabled()).toBe(true);
    expect(draftForm(draftOf(null))().disabled()).toBe(false);
  });
});
