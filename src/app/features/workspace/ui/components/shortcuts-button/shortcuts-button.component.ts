import { Component, inject } from '@angular/core';
import { CwKbd } from '@cadenway/ui/components/kbd';
import { NgIcon } from '@ng-icons/core';

import { ShortcutsHelp } from '../../../services/shortcuts-help/shortcuts-help.service';

/**
 * Component ShortcutsButton
 *
 * @description
 * The `Keyboard shortcuts ?` row of the sidebar footer (mockup `App.dc.html` line 266): it opens
 * the keyboard shortcuts dialog through `ShortcutsHelp`, as `?` does. It is a `sidebarFooter`
 * slot contribution.
 */
@Component({
  selector: 'cw-shortcuts-button',
  imports: [CwKbd, NgIcon],
  host: { class: 'contents' },
  template: `
    <button
      type="button"
      class="flex min-h-7 items-center gap-2 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none"
      aria-keyshortcuts="?"
      data-testid="shortcuts-button"
      (click)="help.setOpen(true)"
    >
      <ng-icon size="0.875rem" name="phosphorKeyboardBold" aria-hidden="true" />
      <ng-container i18n="@@workspace.shortcuts.button">Keyboard shortcuts</ng-container>
      <kbd cwKbd size="sm" class="ml-auto">?</kbd>
    </button>
  `,
})
export class ShortcutsButton {
  // #region Properties
  /**
   * Property help
   *
   * @description
   * Open state shared with the dialog.
   *
   * @type {ShortcutsHelp}
   * @readonly
   */
  protected readonly help: ShortcutsHelp = inject(ShortcutsHelp);
  // #endregion
}
