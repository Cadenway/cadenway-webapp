import type { Provider } from '@angular/core';
import { provideCwToastLabels } from '@cadenway/ui/components/toast';

/**
 * Function provideCadenwayToastLabels
 *
 * @description
 * The application's texts for the toasts: the Undo action that `CwToastService` creates, and the
 * close button, region name and older count of every `cw-toaster`. `CwToastService` is provided
 * in the root injector and reads its labels there, so these labels belong to the root providers:
 * a shell or route provision never reaches the service, whose Undo kept the brick's French
 * default. The English sources carry `@@core.ui-labels.toast.*` ids; the French catalog gives
 * them back the mockup's words.
 *
 * @returns {Provider[]} The toast label providers, for the root providers of the application.
 */
export function provideCadenwayToastLabels(): Provider[] {
  return [
    provideCwToastLabels(() => ({
      undo: $localize`:@@core.ui-labels.toast.undo:Undo`,
      close: $localize`:@@core.ui-labels.toast.close:Close the notification`,
      ariaLabel: $localize`:@@core.ui-labels.toast.region:Notifications (F8)`,
      older: (count: number): string =>
        $localize`:@@core.ui-labels.toast.older:+${count}:count: older`,
    })),
  ];
}
