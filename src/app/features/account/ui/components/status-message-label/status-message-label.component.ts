import { Component, computed, input, type InputSignal, type Signal } from '@angular/core';
import { NgIcon } from '@ng-icons/core';

import {
  type StatusMessageIconOption,
  statusMessageIcon,
} from '../../../constants/status-message/status-message.constants';
import type { StatusMessageIcon } from '../../../models/status-message/status-message.interface';

/**
 * Component StatusMessageLabel
 *
 * @description
 * A colleague's status message next to their name (`Visible next to your name in the
 * organization`, mockup `App.dc.html`'s status dialog): its pictogram, then its text on one
 * truncated line, muted. The pictogram is decorative; screen readers hear
 * `Status message: <text>`, and the full text shows as the title when it is cut. A pictogram this
 * version does not know draws as `chat`, as the contract asks. The host decides whether a message
 * exists and is still valid; this component only draws one.
 */
@Component({
  selector: 'cw-status-message-label',
  imports: [NgIcon],
  host: {
    class: 'flex min-w-0 items-center gap-1 text-xs text-muted-foreground',
    'data-testid': 'status-message-label',
    '[attr.title]': 'text()',
  },
  template: `
    <ng-icon class="shrink-0" size="0.75rem" [name]="iconName()" aria-hidden="true" />
    <span class="sr-only" i18n="@@account.status-message.colleague-label">Status message:</span
    >&ngsp;<span class="truncate">{{ text() }}</span>
  `,
})
export class StatusMessageLabel {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * The contract's pictogram (`StatusMessageIconValue`), possibly one a later contract adds.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly icon: InputSignal<string> = input.required<string>();

  /**
   * Property text
   *
   * @description
   * The message's text, as stored.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly text: InputSignal<string> = input.required<string>();

  /**
   * Property iconName
   *
   * @description
   * The Phosphor icon drawing the pictogram; `chat`'s for an unknown one.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly iconName: Signal<string> = computed((): string => {
    const option: StatusMessageIconOption = statusMessageIcon(this.icon() as StatusMessageIcon);
    return option.icon;
  });
  // #endregion
}
