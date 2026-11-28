import {
  disabled,
  type FieldContext,
  maxLength,
  type SchemaPathTree,
  validate,
} from '@angular/forms/signals';

import { STATUS_MESSAGE_MAX_LENGTH } from '../../constants/status-message/status-message.constants';
import type {
  StatusMessage,
  StatusMessageClearAfter,
  StatusMessageDraft,
  StatusMessageInput,
} from '../../models/status-message/status-message.interface';
import {
  type StatusMessageTextProblem,
  statusMessageTextProblem,
} from '../status-message-text/status-message-text.util';

/**
 * Function draftOf
 *
 * @description
 * The draft a message starts: its pictogram, text and choice; for no message, an empty text with
 * `chat` and `never`, as the mockup's dialog opens.
 *
 * @param {StatusMessage | null} message - The current message, or null.
 * @returns {StatusMessageDraft} The draft.
 */
export function draftOf(message: StatusMessage | null): StatusMessageDraft {
  return message === null
    ? { icon: 'chat', text: '', clearAfter: 'never' }
    : { icon: message.icon, text: message.text, clearAfter: message.clearAfter };
}

/**
 * Function inputOf
 *
 * @description
 * The message a valid draft saves, its text trimmed. Only an empty text, which clears, may come
 * without a choice; it then takes `never`, which a clear ignores.
 *
 * @param {StatusMessageDraft} draft - The draft.
 * @returns {StatusMessageInput} The message to save.
 */
export function inputOf(draft: StatusMessageDraft): StatusMessageInput {
  return { icon: draft.icon, text: draft.text.trim(), clearAfter: draft.clearAfter ?? 'never' };
}

/**
 * Function sameDraft
 *
 * @description
 * Whether two drafts save the same: two empty texts are the same whatever their pictogram and
 * choice, as the mockup's unsaved mark counts them (`Compte.dc.html` line 1303).
 *
 * @param {StatusMessageDraft} a - A draft.
 * @param {StatusMessageDraft} b - Another draft.
 * @returns {boolean} True when saving either gives the same message.
 */
export function sameDraft(a: StatusMessageDraft, b: StatusMessageDraft): boolean {
  const text: string = a.text.trim();
  if (text !== b.text.trim()) return false;
  return text === '' || (a.icon === b.icon && a.clearAfter === b.clearAfter);
}

/**
 * Constant TEXT_MESSAGES
 *
 * @description
 * The error of each rule the contract sets on the text.
 *
 * @type {Readonly<Record<StatusMessageTextProblem, string>>}
 */
const TEXT_MESSAGES: Readonly<Record<StatusMessageTextProblem, string>> = {
  control: $localize`:@@account.status-message.text-control:Remove the line breaks and control characters.`,
  invisible: $localize`:@@account.status-message.text-invisible:Enter a visible text.`,
  'too-long': $localize`:@@account.status-message.text-too-long:Use 80 characters at most.`,
};

/**
 * Function statusMessageRules
 *
 * @description
 * The Signal Forms rules of a draft: the whole draft is read-only while `locked` (a write on its
 * way, whose settling may start the draft over, or no version confirmed yet, which a write needs);
 * the text takes 80 UTF-16 code units at most (the field's `maxlength`) and follows the contract
 * (`StatusMessageText`) once trimmed, an empty text being a clear; a text needs a choice of
 * `Clear after` (missing only when the saved message carries a choice this version does not
 * know).
 *
 * @param {SchemaPathTree<StatusMessageDraft>} path - The draft's paths.
 * @param {() => boolean} locked - Whether the draft is read-only now.
 */
export function statusMessageRules(
  path: SchemaPathTree<StatusMessageDraft>,
  locked: () => boolean,
): void {
  disabled(path, { when: locked });
  maxLength(path.text, STATUS_MESSAGE_MAX_LENGTH, { message: TEXT_MESSAGES['too-long'] });
  validate(path.text, (context: FieldContext<string>) => {
    const problem: StatusMessageTextProblem | null = statusMessageTextProblem(context.value());
    return problem === null ? undefined : { kind: problem, message: TEXT_MESSAGES[problem] };
  });
  validate(path.clearAfter, (context: FieldContext<StatusMessageClearAfter | null>) =>
    context.value() === null && context.valueOf(path.text).trim() !== ''
      ? {
          kind: 'required',
          message: $localize`:@@account.status-message.clear-after-required:Choose when to clear the message.`,
        }
      : undefined,
  );
}
