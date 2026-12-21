import { Component, computed, input, type InputSignal, type Signal } from '@angular/core';
import { CwStat, CwStatGroup, CwStatIconDef } from '@cadenway/ui/components/stat';

import { NgIcon } from '@ng-icons/core';

import type { HomeStats as HomeStatsModel } from '../../../models/home-read/home-read.interface';
import { takesSingular } from '../../../utils/plural/plural.util';

/**
 * Interface HomeStatsHints
 *
 * @description
 * The hint under each counter, in the count's plural form.
 */
interface HomeStatsHints {
  // #region Properties
  /**
   * Property assigned
   *
   * @description
   * Hint of `Assigned to me`.
   *
   * @type {string}
   * @readonly
   */
  readonly assigned: string;

  /**
   * Property done
   *
   * @description
   * Hint of `Done`.
   *
   * @type {string}
   * @readonly
   */
  readonly done: string;
  // #endregion
}

/**
 * Type HomeStatsCopyKey
 *
 * @description
 * The texts of the counters strip.
 *
 * @type {'assigned' | 'assignedOne' | 'assignedOther' | 'late' | 'lateHint' | 'dueToday' | 'dueTodayHint' | 'done' | 'doneOne' | 'doneOther'}
 */
type HomeStatsCopyKey =
  | 'assigned'
  | 'assignedOne'
  | 'assignedOther'
  | 'late'
  | 'lateHint'
  | 'dueToday'
  | 'dueTodayHint'
  | 'done'
  | 'doneOne'
  | 'doneOther';

/**
 * Constant HOME_STATS_COPY
 *
 * @description
 * The labels and hints of the counters (`App.dc.html` lines 6653-6656). The mockup's `Done` hint
 * says "since the start of the sprint", which the contract does not count (gap G-H1): `stats.done`
 * counts every done task assigned to the caller, so the hint says so. The `Today` hint keeps the
 * mockup's one wording whatever the count.
 *
 * @type {Readonly<Record<HomeStatsCopyKey, string>>}
 */
const HOME_STATS_COPY: Readonly<Record<HomeStatsCopyKey, string>> = {
  assigned: $localize`:@@home.stats.assigned:Assigned to me`,
  assignedOne: $localize`:@@home.stats.assigned-hint.one:open task`,
  assignedOther: $localize`:@@home.stats.assigned-hint.other:open tasks`,
  late: $localize`:@@home.stats.late:Late`,
  lateHint: $localize`:@@home.stats.late-hint:to reschedule`,
  dueToday: $localize`:@@home.stats.due-today:Today`,
  dueTodayHint: $localize`:@@home.stats.due-today-hint:due today`,
  done: $localize`:@@home.stats.done:Done`,
  doneOne: $localize`:@@home.stats.done-hint.one:task completed in total`,
  doneOther: $localize`:@@home.stats.done-hint.other:tasks completed in total`,
};

/**
 * Component HomeStats
 *
 * @description
 * The counters strip of the home screen (`App.dc.html` lines 1690-1698): `Assigned to me`, `Late`
 * (warning icon above 0), `Today` and `Done`, each with its value and a hint; the hints of `Assigned to
 * me` and `Done` take the plural form of their count (`Intl.PluralRules` of the running locale).
 * Four `cw-stat` in one `cw-stat-group` (`layout="responsive"`): four columns from 1024 px, a 2×2
 * grid with inner borders below; only icons use accent colors.
 * Presentational: one input.
 */
@Component({
  selector: 'cw-home-stats',
  imports: [CwStat, CwStatGroup, CwStatIconDef, NgIcon],
  host: { class: 'block' },
  template: `
    @let shown = stats();
    <cw-stat-group layout="responsive" data-testid="home-stats">
      <cw-stat [label]="copy.assigned" [value]="shown.assigned" [comparison]="hints().assigned">
        <ng-template cwStatIcon
          ><ng-icon name="phosphorUserCircleBold" class="text-amethyste" aria-hidden="true"
        /></ng-template>
      </cw-stat>
      <cw-stat
        [label]="copy.late"
        [value]="shown.late"
        [comparison]="copy.lateHint"
        data-testid="home-stats-late"
      >
        <ng-template cwStatIcon
          ><ng-icon
            name="phosphorWarningCircleBold"
            [class.text-grenat-text]="shown.late > 0"
            aria-hidden="true"
        /></ng-template>
      </cw-stat>
      <cw-stat [label]="copy.dueToday" [value]="shown.dueToday" [comparison]="copy.dueTodayHint">
        <ng-template cwStatIcon
          ><ng-icon name="phosphorCalendarBlankBold" class="text-primary" aria-hidden="true"
        /></ng-template>
      </cw-stat>
      <cw-stat [label]="copy.done" [value]="shown.done" [comparison]="hints().done">
        <ng-template cwStatIcon
          ><ng-icon name="phosphorCheckCircleBold" class="text-jade-text" aria-hidden="true"
        /></ng-template>
      </cw-stat>
    </cw-stat-group>
  `,
})
export class HomeStats {
  // #region Properties
  /**
   * Property stats
   *
   * @description
   * The four counters.
   *
   * @type {InputSignal<HomeStatsModel>}
   * @readonly
   */
  public readonly stats: InputSignal<HomeStatsModel> = input.required<HomeStatsModel>();

  /**
   * Property copy
   *
   * @description
   * The labels and hints.
   *
   * @type {Readonly<Record<HomeStatsCopyKey, string>>}
   * @readonly
   */
  protected readonly copy: Readonly<Record<HomeStatsCopyKey, string>> = HOME_STATS_COPY;

  /**
   * Property hints
   *
   * @description
   * The hints whose wording follows the count.
   *
   * @type {Signal<HomeStatsHints>}
   * @readonly
   */
  protected readonly hints: Signal<HomeStatsHints> = computed((): HomeStatsHints => {
    const stats: HomeStatsModel = this.stats();
    return {
      assigned: takesSingular(stats.assigned)
        ? HOME_STATS_COPY.assignedOne
        : HOME_STATS_COPY.assignedOther,
      done: takesSingular(stats.done) ? HOME_STATS_COPY.doneOne : HOME_STATS_COPY.doneOther,
    };
  });
  // #endregion
}
