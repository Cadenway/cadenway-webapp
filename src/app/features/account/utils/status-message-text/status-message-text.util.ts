import { STATUS_MESSAGE_MAX_LENGTH } from '../../constants/status-message/status-message.constants';

/**
 * Type StatusMessageTextProblem
 *
 * @description
 * Why the contract would refuse a trimmed, non-empty text (`StatusMessageText`): a control,
 * separator or bidirectional character (`control`), nothing visible (`invisible`), or more than 80
 * UTF-16 code units (`too-long`).
 *
 * @type {'control' | 'invisible' | 'too-long'}
 */
export type StatusMessageTextProblem = 'control' | 'invisible' | 'too-long';

/**
 * Function isForbidden
 *
 * @description
 * Whether a UTF-16 code unit is refused anywhere in the text: the C0 and C1 controls (line breaks
 * and tabs included), the line and paragraph separators and the bidirectional controls.
 *
 * @param {number} unit - The code unit.
 * @returns {boolean} True when the contract refuses it.
 */
function isForbidden(unit: number): boolean {
  return (
    unit <= 0x1f ||
    (unit >= 0x7f && unit <= 0x9f) ||
    unit === 0x2028 ||
    unit === 0x2029 ||
    (unit >= 0x202a && unit <= 0x202e) ||
    (unit >= 0x2066 && unit <= 0x2069)
  );
}

/**
 * Function isInvisible
 *
 * @description
 * Whether a character shows nothing: white space, or one of the invisible characters the contract
 * does not count as visible (U+200B to U+200D, U+2060, U+3164, U+2800).
 *
 * @param {string} character - One character.
 * @returns {boolean} True when it shows nothing.
 */
function isInvisible(character: string): boolean {
  const unit: number = character.charCodeAt(0);
  return (
    character.trim() === '' ||
    (unit >= 0x200b && unit <= 0x200d) ||
    unit === 0x2060 ||
    unit === 0x3164 ||
    unit === 0x2800
  );
}

/**
 * Function statusMessageTextProblem
 *
 * @description
 * Checks a text against the contract's rules before it is sent, after trimming it as the gateway
 * does. An empty text is no problem: saving it clears the message.
 *
 * @param {string} text - The text as typed.
 * @returns {StatusMessageTextProblem | null} The first rule it breaks, or null.
 */
export function statusMessageTextProblem(text: string): StatusMessageTextProblem | null {
  const trimmed: string = text.trim();
  if (trimmed === '') return null;
  for (let index: number = 0; index < trimmed.length; index += 1) {
    if (isForbidden(trimmed.charCodeAt(index))) return 'control';
  }
  if (Array.from(trimmed).every(isInvisible)) return 'invisible';
  return trimmed.length > STATUS_MESSAGE_MAX_LENGTH ? 'too-long' : null;
}
