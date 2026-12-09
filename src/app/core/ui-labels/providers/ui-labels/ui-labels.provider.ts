import type { Provider } from '@angular/core';
import { provideCwAlertLabels } from '@cadenway/ui/components/alert';
import { provideCwAlertDialogLabels } from '@cadenway/ui/components/alert-dialog';
import { provideCwAvatarLabels } from '@cadenway/ui/components/avatar';
import { provideCwBadgeLabels } from '@cadenway/ui/components/badge';
import { provideCwBannerLabels } from '@cadenway/ui/components/banner';
import { provideCwCalendarLabels } from '@cadenway/ui/components/calendar';
import { provideCwDialogLabels } from '@cadenway/ui/components/dialog';
import { provideCwKbdLabels } from '@cadenway/ui/components/kbd';
import { provideCwNumberFieldLabels } from '@cadenway/ui/components/number-field';
import { provideCwPriorityLabels } from '@cadenway/ui/components/priority-icon';
import { provideCwSelectLabels } from '@cadenway/ui/components/select';
import { provideCwSheetLabels } from '@cadenway/ui/components/sheet';
import { provideCwSidebarLabels } from '@cadenway/ui/components/sidebar';
import { provideCwSpinnerLabels } from '@cadenway/ui/components/spinner';
import { provideCwSplitButtonLabels } from '@cadenway/ui/components/split-button';

/**
 * Function provideCadenwayUiLabels
 *
 * @description
 * The application's texts for the `@cadenway/ui` bricks that every area renders and that no
 * feature names itself: key names (`cw-shortcut`, `cwKbd` in the command palette footer), the
 * close buttons of alerts, banners, sheets and dialogs, the list count of alert dialogs and their
 * typed-confirmation prompt, the placeholder and empty text of selects, the month buttons and
 * names of calendars (date pickers included), the avatars' unknown, presence, group and assign
 * names, the sidebar's default names, the spinner's loading name, the split button's menu, the
 * step buttons of number fields, and the priority words of icons and badges. The bricks'
 * built-in texts are English and the bricks ship no French; these English sources, with their
 * `@@core.ui-labels.*` ids, let the French catalog give them the mockup's words. A feature or a
 * layout that renders a brick with other words still provides its own labels below, merged over
 * these.
 *
 * @returns {Provider[]} The label providers, for the providers of the top-level routes.
 */
export function provideCadenwayUiLabels(): Provider[] {
  return [
    provideCwKbdLabels(() => ({
      then: $localize`:@@core.ui-labels.kbd.then:then`,
      control: $localize`:@@core.ui-labels.kbd.control:Ctrl`,
      controlSpoken: $localize`:@@core.ui-labels.kbd.control-spoken:Control`,
      commandSpoken: $localize`:@@core.ui-labels.kbd.command-spoken:Command`,
      shift: $localize`:@@core.ui-labels.kbd.shift:Shift`,
      shiftSpoken: $localize`:@@core.ui-labels.kbd.shift-spoken:Shift`,
      optionSpoken: $localize`:@@core.ui-labels.kbd.option-spoken:Option`,
      alt: $localize`:@@core.ui-labels.kbd.alt:Alt`,
      escape: $localize`:@@core.ui-labels.kbd.escape:Esc`,
      enter: $localize`:@@core.ui-labels.kbd.enter:Enter`,
      tab: $localize`:@@core.ui-labels.kbd.tab:Tab`,
      delete: $localize`:@@core.ui-labels.kbd.delete:Delete`,
      backspace: $localize`:@@core.ui-labels.kbd.backspace:Backspace`,
      space: $localize`:@@core.ui-labels.kbd.space:Space`,
      upSpoken: $localize`:@@core.ui-labels.kbd.up-spoken:Up arrow`,
      downSpoken: $localize`:@@core.ui-labels.kbd.down-spoken:Down arrow`,
      leftSpoken: $localize`:@@core.ui-labels.kbd.left-spoken:Left arrow`,
      rightSpoken: $localize`:@@core.ui-labels.kbd.right-spoken:Right arrow`,
    })),
    provideCwAlertLabels(() => ({
      close: $localize`:@@core.ui-labels.alert.close:Close`,
    })),
    provideCwBannerLabels(() => ({
      close: $localize`:@@core.ui-labels.banner.close:Hide the banner`,
    })),
    provideCwSheetLabels(() => ({
      close: $localize`:@@core.ui-labels.sheet.close:Close`,
    })),
    provideCwDialogLabels(() => ({
      close: $localize`:@@core.ui-labels.dialog.close:Close`,
    })),
    provideCwAlertDialogLabels(() => ({
      confirm: $localize`:@@core.ui-labels.alert-dialog.confirm:To confirm, type`,
      more: (count: number): string =>
        $localize`:@@core.ui-labels.alert-dialog.more:+ ${count}:count: more`,
    })),
    provideCwSelectLabels(() => ({
      placeholder: $localize`:@@core.ui-labels.select.placeholder:Choose…`,
      emptyText: $localize`:@@core.ui-labels.select.empty:No options`,
    })),
    provideCwCalendarLabels(() => ({
      previousMonth: $localize`:@@core.ui-labels.calendar.previous-month:Previous month`,
      nextMonth: $localize`:@@core.ui-labels.calendar.next-month:Next month`,
      monthList: $localize`:@@core.ui-labels.calendar.month:Month`,
      yearList: $localize`:@@core.ui-labels.calendar.year:Year`,
      week: $localize`:@@core.ui-labels.calendar.week:Week`,
      weekShort: $localize`:@@core.ui-labels.calendar.week-short:Wk`,
    })),
    provideCwAvatarLabels(() => ({
      unknown: $localize`:@@core.ui-labels.avatar.unknown:Unknown user`,
      online: $localize`:@@core.ui-labels.avatar.online:online`,
      away: $localize`:@@core.ui-labels.avatar.away:away`,
      dnd: $localize`:@@core.ui-labels.avatar.dnd:do not disturb`,
      invisible: $localize`:@@core.ui-labels.avatar.invisible:invisible`,
      disabled: $localize`:@@core.ui-labels.avatar.disabled:deactivated`,
      group: $localize`:@@core.ui-labels.avatar.group:Assignees`,
      othersPrefix: $localize`:@@core.ui-labels.avatar.others-prefix:and`,
      add: $localize`:@@core.ui-labels.avatar.add:Assign`,
    })),
    provideCwSidebarLabels(() => ({
      ariaLabel: $localize`:@@core.ui-labels.sidebar.label:Main navigation`,
      closeLabel: $localize`:@@core.ui-labels.sidebar.close:Close the sidebar`,
      collapseLabel: $localize`:@@core.ui-labels.sidebar.collapse:Collapse the sidebar`,
      expandLabel: $localize`:@@core.ui-labels.sidebar.expand:Expand the sidebar`,
    })),
    provideCwSpinnerLabels(() => ({
      loading: $localize`:@@core.ui-labels.spinner.loading:Loading`,
    })),
    provideCwNumberFieldLabels(() => ({
      decrement: $localize`:@@core.ui-labels.number-field.decrement:Decrease`,
      increment: $localize`:@@core.ui-labels.number-field.increment:Increase`,
    })),
    provideCwSplitButtonLabels(() => ({
      menu: $localize`:@@core.ui-labels.split-button.menu:More options`,
    })),
    provideCwPriorityLabels(() => ({
      urgente: $localize`:@@core.ui-labels.priority.urgent:Urgent`,
      haute: $localize`:@@core.ui-labels.priority.high:High`,
      moyenne: $localize`:@@core.ui-labels.priority.medium:Medium`,
      basse: $localize`:@@core.ui-labels.priority.low:Low`,
    })),
    provideCwBadgeLabels(() => ({
      urgente: $localize`:@@core.ui-labels.badge.urgent:Urgent priority`,
      haute: $localize`:@@core.ui-labels.badge.high:High priority`,
      moyenne: $localize`:@@core.ui-labels.badge.medium:Medium priority`,
      basse: $localize`:@@core.ui-labels.badge.low:Low priority`,
    })),
  ];
}
