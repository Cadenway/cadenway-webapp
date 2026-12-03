import { SPACES_RETRY } from '../../../constants/data-table-texts/data-table-texts.constants';
import {
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  input,
  type InputSignal,
  LOCALE_ID,
  type Signal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type Event, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import {
  CwAlertDialog,
  CwAlertDialogAction,
  CwAlertDialogCancel,
  CwAlertDialogDescription,
  CwAlertDialogMedia,
  CwAlertDialogTitle,
} from '@cadenway/ui/components/alert-dialog';
import { CwButton } from '@cadenway/ui/components/button';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NgIcon } from '@ng-icons/core';
import { filter, map } from 'rxjs';

import { AppLinkService } from '@core/routing';
import { TaskCreate } from '@features/task';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';
import { SHELL_SIDEBAR, type ShellSidebar } from '@shared/layout-slot';

import { RELEASED_VIEWS } from '../../../constants/released-views/released-views.token';
import { layoutLabels, statusLabels } from '../../../constants/view-labels/view-labels.constants';
import {
  LAYOUT_SEGMENTS,
  VIEW_LAYOUTS,
} from '../../../constants/view-layouts/view-layouts.constants';
import type { ListExport } from '../../../data-access/services/lists-api/lists-api.service';
import type { ListDialog } from '../../../models/list-dialog/list-dialog.type';
import type { ReleasedViews } from '../../../models/released-views/released-views.interface';
import type { StatusKey } from '../../../models/list-view-config/list-view-config.interface';
import type {
  SavedView,
  SavedViewDraft,
  ViewLayout,
} from '../../../models/saved-view/saved-view.interface';
import type { Space, SpaceDetails, SpaceStatusOption } from '../../../models/space/space.interface';
import type { TaskList } from '../../../models/task-list/task-list.interface';
import type { ListMember } from '../../../models/list-member/list-member.interface';
import type { ViewOption } from '../../../models/view-option/view-option.interface';
import { ListPageStore } from '../../../state/list-page/list-page.store';
import { ListViewStore } from '../../../state/list-view/list-view.store';
import { SpacesNavigationStore } from '../../../state/spaces-navigation/spaces-navigation.store';
import { formatSprintRange } from '../../../utils/calendar-date/calendar-date.util';
import { saveTextFile } from '../../../utils/file-download/file-download.util';
import { layoutIconName } from '../../../utils/look/look.util';
import { viewSummary } from '../../../utils/view-summary/view-summary.util';
import { injectOrganizationSlug } from '../../../utils/workspace-route/workspace-route.util';
import { ListHeader } from '../../components/list-header/list-header.component';
import { ViewTabs } from '../../components/view-tabs/view-tabs.component';
import { ViewTools } from '../../components/view-tools/view-tools.component';
import { AutomationsDialog } from '../../dialogs/automations-dialog/automations-dialog.component';
import { SaveViewDialog } from '../../dialogs/save-view-dialog/save-view-dialog.component';
import { ShareDialog } from '../../dialogs/share-dialog/share-dialog.component';
import { SpaceStatusesDialog } from '../../dialogs/space-statuses-dialog/space-statuses-dialog.component';
import { SprintReportDialog } from '../../dialogs/sprint-report-dialog/sprint-report-dialog.component';

/**
 * Function csvRecordCount
 *
 * @description
 * Rows of a CSV file, header left out; line breaks inside quoted fields do not count.
 *
 * @param {string} content - CSV text.
 * @returns {number} The row count.
 */
function csvRecordCount(content: string): number {
  let quoted: boolean = false;
  let records: number = 0;
  let filled: boolean = false;
  for (const character of content) {
    if (character === '"') quoted = !quoted;
    if (character === '\n' && !quoted) {
      if (filled) records += 1;
      filled = false;
    } else if (character !== '\r') {
      filled = true;
    }
  }
  if (filled) records += 1;
  return Math.max(0, records - 1);
}

/**
 * Component ListPage
 *
 * @description
 * The frame of a list at `/:org/l/:listId` (`App.dc.html` lines 277-500): the header, the view
 * tabs with the saved views, the view tools and active filters, then the routed view. The list is
 * the primary read: reading its value in the template lets its typed failure reach the route's
 * error boundary. The page claims the shell's sidebar toggle for its breadcrumb row, follows
 * `?savedView=` (applying the view once the saved views are read, on its layout's segment when
 * that layout is released, replacing the address; leaving it when the parameter goes) and starts
 * the view configuration over for another list. The tabs offer the released
 * layouts (`RELEASED_VIEWS`) and open their `LAYOUT_SEGMENTS` segment, a saved view of another
 * layout opens on `list`; the routed layout is published to `ListViewStore.showLayout`, whose
 * `tools` decide the view tools shown (none for `Form` and `Activity`). The page hosts the
 * header's dialogs (`Share`, `Sprint report`, `Space statuses`, `Automations`), each loaded
 * when first opened. Writes confirm with the mockup's toasts and failures show an error toast;
 * deleting the list asks for its typed name.
 */
@Component({
  selector: 'cw-list-page',
  imports: [
    AutomationsDialog,
    CwAlertDialog,
    CwAlertDialogAction,
    CwAlertDialogCancel,
    CwAlertDialogDescription,
    CwAlertDialogMedia,
    CwAlertDialogTitle,
    CwButton,
    CwSkeleton,
    ListHeader,
    NgIcon,
    RouterOutlet,
    SaveViewDialog,
    ShareDialog,
    SpaceStatusesDialog,
    SprintReportDialog,
    ViewTabs,
    ViewTools,
  ],
  host: { class: 'flex min-h-0 flex-1 flex-col' },
  templateUrl: './list-page.component.html',
})
export class ListPage {
  // #region Properties
  /**
   * Property retryLabel
   *
   * @description
   * Label for retrying a failed read.
   *
   * @type {string}
   * @readonly
   */
  protected readonly retryLabel: string = SPACES_RETRY;

  /**
   * Property listId
   *
   * @description
   * The list of the route.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly listId: InputSignal<string> = input.required<string>();

  /**
   * Property savedView
   *
   * @description
   * The `?savedView=` of the address, or undefined.
   *
   * @type {InputSignal<string | undefined>}
   * @readonly
   */
  public readonly savedView: InputSignal<string | undefined> = input<string | undefined>();

  /**
   * Property store
   *
   * @description
   * The open list.
   *
   * @type {InstanceType<typeof ListPageStore>}
   * @readonly
   */
  protected readonly store: InstanceType<typeof ListPageStore> = inject(ListPageStore);

  /**
   * Property view
   *
   * @description
   * The view configuration.
   *
   * @type {InstanceType<typeof ListViewStore>}
   * @readonly
   */
  protected readonly view: InstanceType<typeof ListViewStore> = inject(ListViewStore);

  /**
   * Property workspace
   *
   * @description
   * The workspace context, whose member is `Me` in the assignee filter.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  protected readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property navigation
   *
   * @description
   * The workspace's spaces navigation, for the favorite and the sidebar's refresh.
   *
   * @type {InstanceType<typeof SpacesNavigationStore>}
   * @readonly
   */
  private readonly navigation: InstanceType<typeof SpacesNavigationStore> =
    inject(SpacesNavigationStore);

  /**
   * Property sidebar
   *
   * @description
   * The hosting shell's sidebar, or null outside a shell.
   *
   * @type {ShellSidebar | null}
   * @readonly
   */
  protected readonly sidebar: ShellSidebar | null = inject(SHELL_SIDEBAR, { optional: true });

  /**
   * Property toasts
   *
   * @description
   * The shell's toaster.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property taskCreate
   *
   * @description
   * The task create dialog, which `Create a task` opens in this list.
   *
   * @type {TaskCreate}
   * @readonly
   */
  private readonly taskCreate: TaskCreate = inject(TaskCreate);

  /**
   * Property router
   *
   * @description
   * Router of the tabs and of the moves after an archive or a deletion.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property route
   *
   * @description
   * The list's route, which the view segments are relative to.
   *
   * @type {ActivatedRoute}
   * @readonly
   */
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  /**
   * Property document
   *
   * @description
   * Document of the downloads and of the clipboard.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);

  /**
   * Property links
   *
   * @description
   * Builds the shareable addresses below the current locale segment.
   *
   * @type {AppLinkService}
   * @readonly
   */
  private readonly links: AppLinkService = inject(AppLinkService);

  /**
   * Property locale
   *
   * @description
   * Application locale.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property slug
   *
   * @description
   * Organization slug of the route.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly slug: Signal<string> = injectOrganizationSlug();

  /**
   * Property released
   *
   * @description
   * The released layouts and header dialogs.
   *
   * @type {ReleasedViews}
   * @readonly
   */
  protected readonly released: ReleasedViews = inject(RELEASED_VIEWS);

  /**
   * Property layouts
   *
   * @description
   * The standard views with a tab: the released layouts in the mockup's order, `list` always.
   *
   * @type {readonly ViewLayout[]}
   * @readonly
   */
  protected readonly layouts: readonly ViewLayout[] = VIEW_LAYOUTS.filter(
    (layout: ViewLayout): boolean => layout === 'list' || this.released.layouts.includes(layout),
  );

  /**
   * Property routedLayout
   *
   * @description
   * Layout of the child route shown, followed on each completed navigation.
   *
   * @type {Signal<ViewLayout>}
   * @readonly
   */
  private readonly routedLayout: Signal<ViewLayout> = toSignal(
    this.router.events.pipe(
      filter((event: Event): event is NavigationEnd => event instanceof NavigationEnd),
      map((): ViewLayout => this.childLayout()),
    ),
    { initialValue: this.childLayout() },
  );

  /**
   * Property listDialog
   *
   * @description
   * The header dialog shown, or null.
   *
   * @type {WritableSignal<ListDialog | null>}
   * @readonly
   */
  protected readonly listDialog: WritableSignal<ListDialog | null> = signal<ListDialog | null>(
    null,
  );

  /**
   * Property automationsEditable
   *
   * @description
   * Whether `Automations` is enabled: released, and the caller is an admin or owner of the
   * organization, whose rules they are.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly automationsEditable: Signal<boolean> = computed(
    (): boolean => this.released.dialogs.includes('automations') && this.workspace.can('admin'),
  );

  /**
   * Property spaceDetails
   *
   * @description
   * The list's space as the sidebar read it, which `Edit the space` opens, or undefined.
   *
   * @type {Signal<SpaceDetails | undefined>}
   * @readonly
   */
  protected readonly spaceDetails: Signal<SpaceDetails | undefined> = computed(
    (): SpaceDetails | undefined =>
      this.store.list.hasValue()
        ? this.navigation.spaceById(this.store.list.value().spaceId)
        : undefined,
  );

  /**
   * Property deleteOpen
   *
   * @description
   * Whether the deletion is being confirmed.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly deleteOpen: WritableSignal<boolean> = signal(false);

  /**
   * Property deleting
   *
   * @description
   * Whether the deletion is being recorded.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly deleting: WritableSignal<boolean> = signal(false);

  /**
   * Property dialogOpen
   *
   * @description
   * Whether the save-view dialog shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly dialogOpen: WritableSignal<boolean> = signal(false);

  /**
   * Property dialogView
   *
   * @description
   * The saved view being renamed, or null to save the current view.
   *
   * @type {WritableSignal<SavedView | null>}
   * @readonly
   */
  protected readonly dialogView: WritableSignal<SavedView | null> = signal<SavedView | null>(null);

  /**
   * Property dialogPending
   *
   * @description
   * Whether the dialog's submission is being recorded.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly dialogPending: WritableSignal<boolean> = signal(false);

  /**
   * Property layoutNames
   *
   * @description
   * Names of the layouts.
   *
   * @type {Readonly<Record<ViewLayout, string>>}
   * @readonly
   */
  protected readonly layoutNames: Readonly<Record<ViewLayout, string>> = layoutLabels();

  /**
   * Property people
   *
   * @description
   * Member choices and labels for assignee filters.
   *
   * @type {Signal<readonly ViewOption[]>}
   * @readonly
   */
  protected readonly people: Signal<readonly ViewOption[]> = computed((): readonly ViewOption[] =>
    this.store.organizationMembers.hasValue()
      ? this.store.organizationMembers
          .value()
          .filter((member: ListMember): boolean => member.name !== null)
          .map((member: ListMember): ViewOption => ({
            value: member.userId,
            label: member.name ?? '',
          }))
      : [],
  );

  /**
   * Property favorite
   *
   * @description
   * Whether the list is a favorite.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly favorite: Signal<boolean> = computed(
    (): boolean => this.navigation.favoriteOf('list', this.listId()) !== undefined,
  );

  /**
   * Property space
   *
   * @description
   * The list's space, or null while read or when its read failed.
   *
   * @type {Signal<Space | null>}
   * @readonly
   */
  protected readonly space: Signal<Space | null> = computed((): Space | null =>
    this.store.space.hasValue() ? this.store.space.value() : null,
  );

  /**
   * Property statuses
   *
   * @description
   * Statuses the `Filter` dialog offers: those the space shows, with its labels.
   *
   * @type {Signal<readonly ViewOption<StatusKey>[]>}
   * @readonly
   */
  protected readonly statuses: Signal<readonly ViewOption<StatusKey>[]> = computed(
    (): readonly ViewOption<StatusKey>[] => {
      const defaults: Readonly<Record<StatusKey, string>> = statusLabels();
      const options: readonly SpaceStatusOption[] =
        this.space()?.statuses ??
        (Object.keys(defaults) as StatusKey[]).map((key: StatusKey): SpaceStatusOption => ({
          key,
          name: null,
          hidden: false,
        }));
      return options
        .filter((status: SpaceStatusOption): boolean => !status.hidden)
        .map((status: SpaceStatusOption): ViewOption<StatusKey> => ({
          value: status.key,
          label: status.name ?? defaults[status.key],
        }));
    },
  );

  /**
   * Property canEdit
   *
   * @description
   * Whether the caller may change the list and its saved views.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly canEdit: Signal<boolean> = computed(
    (): boolean => this.store.list.hasValue() && this.store.list.value().canEdit,
  );

  /**
   * Property dialogSummary
   *
   * @description
   * Description line of the save-view dialog.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly dialogSummary: Signal<string> = computed((): string => {
    const renamed: SavedView | null = this.dialogView();
    const text: string = renamed
      ? viewSummary(renamed.layout, renamed.config, this.locale, this.view.customFields())
      : viewSummary(this.view.layout(), this.view.config(), this.locale, this.view.customFields());
    return `${text.charAt(0).toLocaleUpperCase(this.locale)}${text.slice(1)}.`;
  });

  /**
   * Property dialogPlaceholder
   *
   * @description
   * Suggested name of a new saved view (`List · filtered`).
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly dialogPlaceholder: Signal<string> = computed((): string => {
    if (this.dialogView()) return '';
    const layout: string = this.layoutNames[this.view.layout()];
    return this.view.filterCount() > 0
      ? $localize`:@@spaces.save-view.placeholder-filtered:${layout}:layout: · filtered`
      : $localize`:@@spaces.save-view.placeholder-custom:${layout}:layout: · customized`;
  });

  /**
   * Property dialogLayout
   *
   * @description
   * Layout of the view the dialog saves or renames.
   *
   * @type {Signal<ViewLayout>}
   * @readonly
   */
  protected readonly dialogLayout: Signal<ViewLayout> = computed(
    (): ViewLayout => this.dialogView()?.layout ?? this.view.layout(),
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Starts the spaces and the favorites its header needs, binds the list, claims the sidebar
   * toggle, follows `?savedView=` and shows the changes the navigation's dialogs record for the
   * list and its space.
   *
   * @constructor
   */
  public constructor() {
    this.navigation.request(['spaces', 'favorites']);
    if (this.store.list.error()) this.store.list.reload();
    this.store.load(this.listId);
    this.sidebar?.claimToggle(inject(DestroyRef));
    this.store.followListEdits(this.navigation.listEdited);
    this.store.followSpaceEdits(this.navigation.spaceEdited);
    this.view.showLayout(this.routedLayout);

    let previousList: string | null = null;
    effect((): void => {
      const listId: string = this.listId();
      if (previousList !== null && previousList !== listId) {
        untracked((): void => {
          this.view.reset();
        });
      }
      previousList = listId;
    });

    let missingView: string | null = null;
    effect((): void => {
      const listId: string = this.listId();
      const wanted: string | undefined = this.savedView();
      const views: readonly SavedView[] | undefined = this.store.savedViews.hasValue()
        ? this.store.savedViews.value()
        : undefined;
      untracked((): void => {
        const applied: SavedView | null = this.view.savedView();
        if (!wanted) {
          missingView = null;
          if (applied) this.view.leaveSaved();
          return;
        }
        if (!views || this.store.listId() !== listId) return;
        const found: SavedView | undefined = views.find((item: SavedView) => item.id === wanted);
        if (!found) {
          if (applied) this.view.leaveSaved();
          const key: string = `${listId}:${wanted}`;
          if (missingView !== key) {
            missingView = key;
            this.toasts.info($localize`:@@spaces.saved-view.missing:This view no longer exists`);
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: { savedView: null },
              queryParamsHandling: 'merge',
              preserveFragment: true,
              replaceUrl: true,
            });
          }
        } else {
          missingView = null;
          if (applied?.id === found.id) return;
          this.view.applySaved(found);
          const segment: string = this.segmentOf(found.layout);
          if (segment !== LAYOUT_SEGMENTS[this.childLayout()]) {
            void this.router.navigate([segment], {
              relativeTo: this.route,
              queryParamsHandling: 'preserve',
              preserveFragment: true,
              replaceUrl: true,
            });
          }
        }
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method sprintRange
   *
   * @description
   * Range of a sprint, or null for a plain list.
   *
   * @param {TaskList} list - The list.
   * @returns {string | null} The range.
   */
  protected sprintRange(list: TaskList): string | null {
    return list.sprint
      ? formatSprintRange(list.sprint.startDate, list.sprint.endDate, this.locale)
      : null;
  }

  /**
   * Method createTask
   *
   * @description
   * `Create a task` of the view tools: opens the create dialog in this list.
   */
  protected createTask(): void {
    this.taskCreate.open({ listId: this.listId() });
  }

  /**
   * Method spaceLink
   *
   * @description
   * Address of the list's space overview.
   *
   * @param {TaskList} list - The list.
   * @returns {readonly string[]} The link commands.
   */
  protected spaceLink(list: TaskList): readonly string[] {
    return ['/', this.slug(), 'spaces', list.spaceId];
  }

  /**
   * Method pickLayout
   *
   * @description
   * Opens a standard view, leaving any saved view.
   *
   * @param {ViewLayout} layout - Layout.
   */
  protected pickLayout(layout: ViewLayout): void {
    void this.router.navigate([this.segmentOf(layout)], {
      relativeTo: this.route,
      queryParams: { savedView: null },
      queryParamsHandling: 'merge',
    });
  }

  /**
   * Method pickSaved
   *
   * @description
   * Opens a saved view through its address, on its layout's segment, or on `list` while that
   * layout is not released.
   *
   * @param {SavedView} saved - The view.
   */
  protected pickSaved(saved: SavedView): void {
    void this.router.navigate([this.segmentOf(saved.layout)], {
      relativeTo: this.route,
      queryParams: { savedView: saved.id },
      queryParamsHandling: 'merge',
    });
  }

  /**
   * Method segmentOf
   *
   * @description
   * Route segment of a layout (`LAYOUT_SEGMENTS`), `list` while the layout is not released.
   *
   * @param {ViewLayout} layout - Layout.
   * @returns {string} The segment below `l/:listId`.
   */
  private segmentOf(layout: ViewLayout): string {
    return LAYOUT_SEGMENTS[this.released.layouts.includes(layout) ? layout : 'list'];
  }

  /**
   * Method childLayout
   *
   * @description
   * Layout of the child route shown, read from its path; `list` when none matches.
   *
   * @returns {ViewLayout} The layout.
   */
  private childLayout(): ViewLayout {
    const path: string | undefined = this.route.firstChild?.routeConfig?.path;
    return (
      VIEW_LAYOUTS.find((layout: ViewLayout): boolean => LAYOUT_SEGMENTS[layout] === path) ?? 'list'
    );
  }

  /**
   * Method closeDialog
   *
   * @description
   * Forgets a header dialog once it closes itself.
   *
   * @param {ListDialog} dialog - The dialog.
   * @param {boolean} open - Its new open state.
   */
  protected closeDialog(dialog: ListDialog, open: boolean): void {
    if (!open && this.listDialog() === dialog) this.listDialog.set(null);
  }

  /**
   * Method editList
   *
   * @description
   * `Edit the list` or `Edit the sprint`: opens the list dialog, which the sidebar
   * hosts; the recorded list comes back through `listEdited`.
   *
   * @param {TaskList} list - The list.
   */
  protected editList(list: TaskList): void {
    this.navigation.openDialog({
      kind: 'list',
      spaceId: list.spaceId,
      list,
      sprint: list.sprint !== null,
    });
  }

  /**
   * Method editSpace
   *
   * @description
   * `Edit the space`: opens the space dialog of the list's space.
   */
  protected editSpace(): void {
    const space: SpaceDetails | undefined = this.spaceDetails();
    if (space) this.navigation.openDialog({ kind: 'space', space });
  }

  /**
   * Method toggleFavorite
   *
   * @description
   * Adds the list to the favorites or removes it, with the mockup's toast.
   *
   * @param {TaskList} list - The list.
   */
  protected async toggleFavorite(list: TaskList): Promise<void> {
    const on: boolean = !this.favorite();
    const recorded: boolean = await this.navigation.setFavorite('list', list.id, list.name, on);
    if (!recorded) {
      this.toasts.error($localize`:@@spaces.favorite.failed:The favorites could not be changed`);
      return;
    }
    this.toasts.show(
      on
        ? $localize`:@@spaces.favorite.added:Added to favorites`
        : $localize`:@@spaces.favorite.removed:Removed from favorites`,
      { description: list.name, icon: 'phosphorStarBold' },
    );
  }

  /**
   * Method duplicate
   *
   * @description
   * Copies the list with its tasks and adds the copy to the sidebar; `Undo` deletes the copy.
   */
  protected async duplicate(): Promise<void> {
    const copy: { list: TaskList; taskCount: number } | null = await this.store.duplicate();
    if (!copy) {
      this.toasts.error(
        $localize`:@@spaces.list.duplicate-failed:The list could not be duplicated`,
      );
      return;
    }
    this.navigation.refresh();
    const name: string = copy.list.name;
    const count: number = copy.taskCount;
    this.toasts.show($localize`:@@spaces.list.duplicated:List duplicated`, {
      icon: 'phosphorCopyBold',
      description:
        count === 1
          ? $localize`:@@spaces.list.duplicated-text-one:${name}:name: · 1 task`
          : $localize`:@@spaces.list.duplicated-text:${name}:name: · ${count}:count: tasks`,
      undo: (): void => {
        void this.removeCopy(copy.list);
      },
    });
  }

  /**
   * Method exportCsv
   *
   * @description
   * Downloads the tasks the view shows as a CSV file.
   */
  protected async exportCsv(): Promise<void> {
    const file: ListExport | null = await this.store.exportCsv(
      this.view.taskQuery(),
      this.view.sheetExportSort(),
    );
    if (!file || !saveTextFile(this.document, file.fileName, file.content)) {
      this.toasts.error($localize`:@@spaces.list.export-failed:Export not possible here`);
      return;
    }
    const count: number = csvRecordCount(file.content);
    this.toasts.show($localize`:@@spaces.list.exported:CSV export ready`, {
      icon: 'phosphorDownloadSimpleBold',
      description: $localize`:@@spaces.list.exported-text:${count}:count: tasks exported.`,
    });
  }

  /**
   * Method copyLink
   *
   * @description
   * Copies the list's shareable address (`/<slug>/l/<listId>`).
   *
   * @param {TaskList} list - The list.
   */
  protected async copyLink(list: TaskList): Promise<void> {
    const view: Window | null = this.document.defaultView;
    const link: string = this.links.absolute(`/${this.slug()}/l/${list.id}`);
    try {
      await view?.navigator.clipboard.writeText(link);
      this.toasts.show($localize`:@@spaces.list.link-copied:List link copied`, {
        icon: 'phosphorLinkSimpleBold',
        description: link,
      });
    } catch {
      this.toasts.error($localize`:@@spaces.list.link-failed:The link could not be copied`, {
        description: link,
      });
    }
  }

  /**
   * Method archive
   *
   * @description
   * Archives the list, then shows its space; the sidebar no longer lists it. `Undo` brings
   * it back and shows it again.
   *
   * @param {TaskList} list - The list.
   */
  protected async archive(list: TaskList): Promise<void> {
    if (!(await this.store.archive())) {
      this.toasts.error($localize`:@@spaces.list.archive-failed:The list could not be archived`);
      return;
    }
    this.navigation.refresh();
    this.navigation.archiveCount.reload();
    const name: string = list.name;
    this.toasts.show(
      list.sprint
        ? $localize`:@@spaces.list.sprint-archived:Sprint archived`
        : $localize`:@@spaces.list.archived:List archived`,
      {
        icon: 'phosphorArchiveBold',
        description: $localize`:@@spaces.list.archived-text:${name}:name: no longer shows in the sidebar.`,
        undo: (): void => {
          void this.unarchive(list);
        },
      },
    );
    void this.router.navigate(['/', this.slug(), 'spaces', list.spaceId]);
  }

  /**
   * Method confirmDelete
   *
   * @description
   * Deletes the list once its name is typed, then opens the home screen.
   *
   * @param {TaskList} list - The list.
   */
  protected async confirmDelete(list: TaskList): Promise<void> {
    const count: number = this.store.counts.hasValue() ? this.store.counts.value().counts.total : 0;
    this.deleting.set(true);
    const recorded: boolean = await this.store.remove();
    this.deleting.set(false);
    this.deleteOpen.set(false);
    if (!recorded) {
      this.toasts.error($localize`:@@spaces.list.delete-failed:The list could not be deleted`);
      return;
    }
    this.navigation.refresh();
    this.navigation.trashCount.reload();
    const name: string = list.name;
    this.toasts.show($localize`:@@spaces.list.deleted:List “${name}:name:” deleted`, {
      icon: 'phosphorTrashBold',
      description:
        count > 1
          ? $localize`:@@spaces.list.deleted-text:${count}:count: tasks in the trash, restorable for 30 days.`
          : count === 1
            ? $localize`:@@spaces.list.deleted-text-one:1 task in the trash, restorable for 30 days.`
            : $localize`:@@spaces.list.deleted-empty:No task to move.`,
    });
    void this.router.navigate(['/', this.slug()]);
  }

  /**
   * Method deleteTitle
   *
   * @description
   * Question of the deletion (`Delete the list “Bugs”?`).
   *
   * @param {TaskList} list - The list.
   * @returns {string} The title.
   */
  protected deleteTitle(list: TaskList): string {
    return $localize`:@@spaces.list.delete-title:Delete the list “${list.name}:name:”?`;
  }

  /**
   * Method deleteText
   *
   * @description
   * Consequences of the deletion, counted.
   *
   * @returns {string} The description.
   */
  protected deleteText(): string {
    const count: number = this.store.counts.hasValue() ? this.store.counts.value().counts.total : 0;
    return count === 1
      ? $localize`:@@spaces.list.delete-text-one:1 task goes to the trash; the list and its saved views are deleted. To keep it aside, archive it instead.`
      : $localize`:@@spaces.list.delete-text:${count}:count: tasks go to the trash; the list and its saved views are deleted. To keep it aside, archive it instead.`;
  }

  /**
   * Method removeCopy
   *
   * @description
   * The `Undo` of `List duplicated`: deletes the copy.
   *
   * @param {TaskList} copy - The copy.
   * @returns {Promise<void>} Resolves once handled.
   */
  private async removeCopy(copy: TaskList): Promise<void> {
    if (!(await this.navigation.removeList(copy))) {
      this.toasts.error($localize`:@@spaces.list.delete-failed:The list could not be deleted`);
    }
  }

  /**
   * Method unarchive
   *
   * @description
   * The `Undo` of `List archived`: brings the list back and shows it again.
   *
   * @param {TaskList} list - The archived list.
   * @returns {Promise<void>} Resolves once handled.
   */
  private async unarchive(list: TaskList): Promise<void> {
    if (!(await this.navigation.unarchiveList(list.id))) {
      this.toasts.error(
        $localize`:@@spaces.list.unarchive-failed:The list could not be brought back`,
      );
      return;
    }
    void this.router.navigate(['/', this.slug(), 'l', list.id]);
  }

  /**
   * Method openSaveDialog
   *
   * @description
   * Opens `Save the view` for the current view.
   */
  protected openSaveDialog(): void {
    this.dialogView.set(null);
    this.dialogOpen.set(true);
  }

  /**
   * Method openRenameDialog
   *
   * @description
   * Opens `Rename the view`.
   *
   * @param {SavedView} saved - The view.
   */
  protected openRenameDialog(saved: SavedView): void {
    this.dialogView.set(saved);
    this.dialogOpen.set(true);
  }

  /**
   * Method submitDialog
   *
   * @description
   * Saves the current view under the typed name and opens it, or renames the saved view.
   *
   * @param {SavedViewDraft} draft - Name and icon.
   */
  protected async submitDialog(draft: SavedViewDraft): Promise<void> {
    const renamed: SavedView | null = this.dialogView();
    this.dialogPending.set(true);
    if (renamed) {
      const result: SavedView | null = await this.store.renameView(renamed, draft);
      this.dialogPending.set(false);
      if (!result) {
        this.toasts.error($localize`:@@spaces.saved.failed:The view could not be saved`);
        return;
      }
      this.dialogOpen.set(false);
      if (this.view.savedView()?.id === result.id) this.view.markSaved(result);
      this.toasts.show($localize`:@@spaces.saved.renamed:View renamed`, {
        icon: 'phosphorPencilSimpleBold',
        description: result.name,
      });
      return;
    }
    const layout: ViewLayout = this.view.layout();
    const summary: string = viewSummary(
      layout,
      this.view.config(),
      this.locale,
      this.view.customFields(),
    );
    const created: SavedView | null = await this.store.createView(
      draft,
      layout,
      this.view.config(),
    );
    this.dialogPending.set(false);
    if (!created) {
      this.toasts.error($localize`:@@spaces.saved.failed:The view could not be saved`);
      return;
    }
    this.dialogOpen.set(false);
    this.view.markSaved(created);
    this.pickSaved(created);
    const name: string = created.name;
    this.toasts.show($localize`:@@spaces.saved.created:View saved`, {
      icon: 'phosphorFloppyDiskBold',
      description: $localize`:@@spaces.saved.created-text:${name}:name: · ${summary}:summary:.`,
    });
  }

  /**
   * Method saveSettings
   *
   * @description
   * Saves the current configuration into the applied saved view (`Save`).
   */
  protected async saveSettings(): Promise<void> {
    const saved: SavedView | null = this.view.savedView();
    if (!saved) return;
    const updated: SavedView | null = await this.store.saveViewSettings(saved, this.view.config());
    if (!updated) {
      this.toasts.error($localize`:@@spaces.saved.failed:The view could not be saved`);
      return;
    }
    this.view.markSaved(updated);
    const name: string = updated.name;
    this.toasts.show($localize`:@@spaces.saved.created:View saved`, {
      icon: 'phosphorFloppyDiskBold',
      description: $localize`:@@spaces.saved.updated-text:${name}:name: · settings updated.`,
    });
  }

  /**
   * Method duplicateView
   *
   * @description
   * Copies a saved view after its source.
   *
   * @param {SavedView} saved - The view.
   */
  protected async duplicateView(saved: SavedView): Promise<void> {
    const copy: SavedView | null = await this.store.duplicateView(saved);
    if (!copy) {
      this.toasts.error($localize`:@@spaces.saved.failed:The view could not be saved`);
      return;
    }
    this.toasts.show($localize`:@@spaces.saved.duplicated:View duplicated`, {
      icon: 'phosphorCopyBold',
      description: copy.name,
    });
  }

  /**
   * Method deleteView
   *
   * @description
   * Deletes a saved view; the applied one goes back to the standard tab. `Undo` creates it
   * again at its place, with its name, icon and configuration, and applies it again when it was
   * applied.
   *
   * @param {SavedView} saved - The view.
   */
  protected async deleteView(saved: SavedView): Promise<void> {
    const applied: boolean = this.view.savedView()?.id === saved.id;
    const index: number = this.store.savedViews.hasValue()
      ? this.store.savedViews.value().findIndex((item: SavedView): boolean => item.id === saved.id)
      : -1;
    if (applied) {
      await this.router.navigate([this.segmentOf(saved.layout)], {
        relativeTo: this.route,
        queryParams: { savedView: null },
        queryParamsHandling: 'merge',
      });
    }
    if (!(await this.store.deleteView(saved))) {
      this.toasts.error($localize`:@@spaces.saved.delete-failed:The view could not be deleted`);
      return;
    }
    this.toasts.show($localize`:@@spaces.saved.deleted:View deleted`, {
      icon: 'phosphorTrashBold',
      description: saved.name,
      undo: (): void => {
        void this.restoreView(saved, index, applied);
      },
    });
  }

  /**
   * Method restoreView
   *
   * @description
   * The `Undo` of `View deleted`.
   *
   * @param {SavedView} saved - The deleted view.
   * @param {number} index - Its former place among the views.
   * @param {boolean} applied - Whether it was applied when deleted.
   * @returns {Promise<void>} Resolves once handled.
   */
  private async restoreView(saved: SavedView, index: number, applied: boolean): Promise<void> {
    const restored: SavedView | null = await this.store.restoreView(saved, index);
    if (!restored) {
      this.toasts.error($localize`:@@spaces.saved.failed:The view could not be saved`);
      return;
    }
    if (applied && this.listId() === saved.listId) this.pickSaved(restored);
  }

  /**
   * Method revert
   *
   * @description
   * Puts back what a saved view saved.
   *
   * @param {SavedView} saved - The view.
   */
  protected revert(saved: SavedView): void {
    if (this.view.savedView()?.id === saved.id) this.view.revert();
  }

  /**
   * Method dialogIcon
   *
   * @description
   * Icon of the dialog's layout choice.
   *
   * @returns {string} The icon name.
   */
  protected dialogIcon(): string {
    return layoutIconName(this.dialogLayout());
  }
  // #endregion
}
