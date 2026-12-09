# Spaces

## Purpose

The spaces of a workspace and their lists: the spaces part of the shell (the `Spaces` rail item
and the favorite spaces of the rail, the sidebar's favorites, spaces accordion, context menus and
suggestions, the sprint progress and the `Trash` and `Archives` rows of its footer), the
space and list dialogs (create, edit, delete a space; create a list or a sprint, edit it), the
space overview, the frame of a list page (header, view tabs and saved views, view tools and active
filters, the selection bar, the hosts of the header's dialogs) with its view configuration, and
the `List` view: its grouped, virtualized task rows, read page by page. The cells, pickers, task menu,
status interaction and create dialog belong to Task, which the rows compose, as the task detail opened
from a row does; the trash and archives screens belong to their features. It also owns the eight other views
(`Board`, `Calendar`, `Gantt`, `Workload`, `Sheet`, `Form`, `Activity`, `Timesheet`) and the
`Share`, `Sprint report`, `Space statuses` and `Automations` dialogs.

## Routes

`SPACES_ROUTES` is mounted by Workspace below `/:org` (an empty-path entry after Home). A
componentless parent provides the English texts of the bricks (statuses, alert dialog, avatar,
breadcrumb, dialog, inline edit, toolbar).

- `spaces/:spaceId` loads `SpaceOverviewPage` (`Overview`).
- `l/:listId` loads `ListPage` and provides `ListPageStore` and `ListViewStore` to its views; `''`
  redirects to `list`, which loads `ListViewPage` and provides `ListRowsStore`, Task's
  `TaskStatusChangesStore`, `ListTasksApi` (so it can read the workspace-scoped user for `me`),
  and the English texts of `cw-data-table`.
  `?savedView=<id>` applies a saved view of the list; `?task=<KEY>`, set when a row opens, opens
  Task's detail over the view.
- One child per other layout, at its `LAYOUT_SEGMENTS` segment
  (`constants/view-layouts/view-layouts.constants.ts`): the segment is the layout key, except
  the saved views' `table`, whose segment is `sheet`.

  | Segment     | Layout      | Page (`ui/pages/…`)                         | Providers (`state/…`)                                                     |
  | ----------- | ----------- | ------------------------------------------- | ------------------------------------------------------------------------- |
  | `board`     | `board`     | `board-view-page` (`BoardViewPage`)         | `board-view/board-view.providers.ts` (`BOARD_VIEW_PROVIDERS`)             |
  | `calendar`  | `calendar`  | `calendar-view-page` (`CalendarViewPage`)   | `calendar-view/calendar-view.providers.ts` (`CALENDAR_VIEW_PROVIDERS`)    |
  | `gantt`     | `gantt`     | `gantt-view-page` (`GanttViewPage`)         | `gantt-view/gantt-view.providers.ts` (`GANTT_VIEW_PROVIDERS`)             |
  | `workload`  | `workload`  | `workload-view-page` (`WorkloadViewPage`)   | `workload-view/workload-view.providers.ts` (`WORKLOAD_VIEW_PROVIDERS`)    |
  | `sheet`     | `table`     | `sheet-view-page` (`SheetViewPage`)         | `sheet-view/sheet-view.providers.ts` (`SHEET_VIEW_PROVIDERS`)             |
  | `form`      | `form`      | `form-view-page` (`FormViewPage`)           | `form-view/form-view.providers.ts` (`FORM_VIEW_PROVIDERS`)                |
  | `activity`  | `activity`  | `activity-view-page` (`ActivityViewPage`)   | `activity-view/activity-view.providers.ts` (`ACTIVITY_VIEW_PROVIDERS`)    |
  | `timesheet` | `timesheet` | `timesheet-view-page` (`TimesheetViewPage`) | `timesheet-view/timesheet-view.providers.ts` (`TIMESHEET_VIEW_PROVIDERS`) |

  Each provides its view's store (`<View>ViewStore`, `state/<view>-view/<view>-view.store.ts`),
  and the five task views (board, calendar, gantt, workload, sheet) Task's
  `TaskStatusChangesStore`.

- `RELEASED_LAYOUTS` (`constants/released-views/released-views.constants.ts`, read through the
  `RELEASED_VIEWS` token) decides which layouts users reach. Today it holds all nine layouts. A layout
  outside it has no tab, and `releasedLayoutGuard(layout)` (`http/guards/released-layout/`)
  replaces its address with `list`, keeping the query parameters, so a saved view of that layout
  opens on `list`. The lead adds a layout when its package merges; view builders never edit the
  file. `RELEASED_LIST_DIALOGS`, beside it, does the same for the header dialogs' openers (all
  four today).
- Failed primary reads render the router's default error component, `RouteErrorBoundary`, in the
  failing route's outlet: a failed view keeps the list header. Every view's `data`
  (`RouteErrorData`) titles its unavailable state with the mockup's single title, `Could not load
the tasks` (`App.dc.html` lines 487-499, 4816-4821).

## View and dialog packages

Each step 4b package fills its own files and uses these extension points of the frame, which it
does not edit (`spaces.routes.ts`, `list-page.*`, `list-header.*`, `view-tabs.*`, `view-tools.*`,
`list-view.store.ts`, `list-view-config.interface.ts`, `saved-view.adapter.ts`,
`list-view-query.util.ts`, `view-summary.util.ts`, `view-layouts.constants.ts`; the released
constants belong to the lead):

- A view package owns `ui/pages/<view>-view-page/*` and `state/<view>-view/*`. It adds what its
  route subtree shares (stores, data-access services) to its `<VIEW>_VIEW_PROVIDERS`; it provides
  its bricks' label providers in its page's `providers`.
- The page injects `ListPageStore` (the list, its space, members, labels, counts) and
  `ListViewStore`: `taskQuery` and `groupQuery` (the filters, search, milestones, level and sort to
  read), `layout`, `tools`, `presentation` and `setPresentation(change)` (the board's
  `hiddenBoardStatusKeys`; the sheet's `hiddenSheetColumns`, `hiddenCustomFieldIds`, `sheetSort`,
  `customFieldSort`), `followRows(summary)` to publish its visible count and subtask flag to
  the tools, and, for the sheet, `followCustomFields(fields)` to publish the list's custom fields
  (`ActiveCustomField`: id and name). `Save the view`, `Modified`, the saved-view summary
  (`N columns hidden`, `sort: time spent` for the sheet's own sort) and the CSV export
  (`sheetExportSort`) follow the presentation of the shown layout on their own; once the fields
  are published, they ignore the ids of retired fields. The sheet's column names are
  `sheetColumnLabels()`.
- `LAYOUT_TOOLS` gives the tools of each layout: all of them with `Columns` instead of `Group by`
  on the board (which shows `Columns shown`, writing `hiddenBoardStatusKeys`); all of them but
  `Group by` on the sheet, which is always flat (see `Sheet view`); none on `form` and
  `activity`, which hides the toolbar (`App.dc.html` line 7811); `Filter`, `Search`,
  `Create a task` and `Save the view` on `timesheet`, whose rows have no milestone, order, group or
  subtask level (see `Timesheet view`); all of them elsewhere.

- The task views (board, calendar, Gantt, workload, sheet) share the task plumbing of the `List`
  view, which they compose and do not edit:
  - Task's `cw-task-menu` (`@features/task`, `TaskMenu`): the task menu, presentational (`tasks`,
    `status`, `statuses`, `people`, `userId`, `lists` of `TaskMoveTarget`; one output per item),
    which Task owns since the cross-cutting pages share it; its ids stay `spaces.rows.*` and
    `spaces.bulk.*`. The view opens `menu()` from its own `[cwContextMenuTriggerFor]` triggers.
  - `withViewTaskWrites()` (`state/view-task-writes/view-task-writes.feature.ts`): the per-task
    serialized writes, composed by the view's reader store (`act`, `update`, `remind`,
    `restore`; the host connects its reads in `onInit` with `_connectWrites` and calls
    `_resetWrites`, `_settleWrites` and `_appliedWrite`).
  - `ViewTaskWritesStore` (page-scoped, with `VIEW_TASK_WRITER` set to the view's reader store):
    the menu's and the selection bar's writes with their toasts, `Undo`, refusals, the shared
    cancellation reason and the deletion confirmation, and `updateFields` for single-field writes.
  - `ListTasksStore` (`state/list-tasks`): the flat reader of the calendar, Gantt and sheet, which
    each provides through its `<VIEW>_VIEW_PROVIDERS`.
  - `withSubtaskReads` (`state/subtask-reads`): the subtask reads of `ListRowsStore` and
    `ListTasksStore` (`listSubtasks`, `SUBTASK_READS` parents at a time, versioned answers; the host
    follows its parents with `_syncChildren`, refreshes them with `_refreshChildren` and forgets
    them with `_clearChildren`; each read is aborted when unfollowed or cleared and fails after
    `SUBTASK_READ_TIMEOUT_MS`; a refresh during a read reads the parent once more after it; its
    reads share the host's read clock, `_beginRead`, so `_childParent` and `_childrenRead` tell
    the writes which parent showed a subtask and which read of its subtasks loaded last; after
    each read that loaded, the host settles its writes through `_onChildrenRead`; a refused read,
    `403` or not found (`toSubtasksError`), hides the parent's subtasks (`status: 'refused'`,
    without `Retry`), the host rechecks its access through `_onChildrenRefused` and its next
    refresh reads a parent it still shows once more; refused again, it fails with `Retry`).
  - `cw-task-card` (`ui/components/task-card`): the board card (`card`) and the calendar side
    panel's line (`item`).
- A dialog package owns `ui/dialogs/<dialog>/*` (`share-dialog`, `sprint-report-dialog`,
  `space-statuses-dialog`, `automations-dialog`) and its `state/` and `data-access/` files. The list
  page hosts it in a `@defer` block loaded on first opening and binds `open` (a two-way model the
  dialog sets to false on closing) and `list` (`ShareDialog`, `SprintReportDialog`) or `space`
  (`SpaceStatusesDialog`, `AutomationsDialog`: the sidebar's `SpaceDetails`, with its version and
  rights, or null). The openers: `Share` beside the header's `…` menu, `Sprint report` on a
  sprint's goal line, `Space statuses` (enabled when the space is editable) and `Automations`
  (enabled for organization admins and owners) in the list menu after `Edit the space`.

## Board view

The `Board` view (`ui/pages/board-view-page`, `App.dc.html` lines 716-773, logic lines 6343-6377,
column menu lines 7314-7323) files the list's tasks into status columns with `cw-kanban`.

The List, Board, Gantt and Sheet views show the new status immediately. For 900 ms they retain
the previous icon as the starting point of the transition if a row, card or edited cell is mounted
again. A new task, a new list or a later visit starts with its current icon. The Activity feed
animates a status change whose event timestamp is less than 1.5 s behind the browser clock.

- `BOARD_VIEW_PROVIDERS` provides `TaskStatusChangesStore`, `ListTasksApi`, `ListTasksStore` and
  `BoardViewStore` (`state/board-view`). The page reads the tasks with `ListTasksStore.load`
  (the view's `taskQuery`, no due window) and publishes its `summary` with `followRows`. One flat
  read, rather than `countTaskGroups` and one read per status: `cw-kanban` has no per-column
  paging, so every card is read anyway. A list over `LIST_TASKS_CAP` tasks shows the first ones
  and says so. A failed first read reaches the route's error boundary (read again when the route
  runs again); a failed refresh keeps the cards and offers `Retry` in place.
- `BoardViewStore`: the columns, in `BOARD_ORDER` with the space's names, without the statuses
  hidden with `Columns` (`ListViewStore.presentation().hiddenBoardStatusKeys`) and without those
  the space stopped using, unless a card still sits there; the cards (`models/board-view`), filed
  under the status they show; the folded columns, kept while the view lives; `Hide the column`
  with its `Column hidden` toast, whose `Undo` shows that column again and leaves the columns
  hidden since; the moves waiting to be written.
- A card: key, priority icon and word, milestone icon, name (muted once closed, struck through
  when cancelled), labels, due date, subtask or checklist progress and assignee initials; a
  closed card is see-through (`dimmedBy`). The board draws the card frame, so the card's fields
  are the page's card template, not `cw-task-card` (a button with its own frame, which cannot sit
  in the board's focusable card). With the `…` slot, the brick keeps the card's right edge free
  for the button (`@cadenway/ui` 0.20.1), so it never covers the priority word.
  The card shows up to two assignee avatars and a count for the others. The avatar group exposes
  their names. Labels also show up to two names and keep the remaining count visible in a narrow card.
- A drop in another column, with the mouse or the brick's keyboard move (Space, arrows, Space;
  Escape cancels), moves the card at once (`BoardViewStore.stage`: a waiting move per task, kept
  with the task it started from, which a read of the tasks never replaces) and writes it through
  `ViewTaskWritesStore.setStatus` `STATUS_SETTLE_MS` (460 ms) after the task's last move: quick
  moves write only the last status and a move back to the confirmed status writes nothing. A
  written drop toasts the mockup's `CAD-482 moved` / `Status: In progress.` (`App.dc.html` line
  6373, `setStatus`'s `moved`); a status picked in the task menu keeps the rows' status toast.
  Another query (a filter, the search) writes the waiting moves at once, from the task each
  started from when the new read no longer holds it. Leaving the view writes them with
  `TaskActionsApi.bulk` (root-provided, so it outlives the view; `BoardViewStore.leave`), each
  after the board's write of the same task still in flight has settled and at the version it
  left: `VIEW_TASK_WRITER` is `BoardViewStore.writerOver(ListTasksStore)`, the reader's writes
  with each task's write in flight followed, and the status its last settled status write left
  (or an unknown outcome). Each waiting move keeps the list and organization it was made in: when
  the route is reused for another list, the moves of the previous one are written the same way,
  in their own organization; when another organization is shown, they are dropped with
  `The task could not be changed`. A move written outside the view first waits for the task's
  write in flight, then takes the confirmed status: the status the last settled write left, or
  the read's when it is newer or no write settled. A move equal to it sends nothing. A sent move
  reads the counts of its list when it is still shown (`ListPageStore.refreshCounts`, inert once
  the list page is left, since its resources are destroyed) and shows the same drop toast,
  whose `Undo` writes that confirmed status back with `TaskActionsApi` at the version the move
  left (a refusal warns `CAD-482 changed since`); no `Undo` is offered when the write before it
  has an unknown outcome. An unknown outcome of the move itself warns
  `The outcome is unknown. The tasks are being refreshed.` and reads the counts; a refused or
  unsent move (the organization changed) shows `The task could not be changed`. In the view, the written move's toast offers `Undo` and a
  refusal puts the card back. A drop on `Cancelled`, or `Cancelled` in the task menu, asks the
  reason first and holds the waiting move meanwhile (the card keeps its column): confirming
  replaces it with the cancellation, dismissing lets it settle 460 ms later. `Cancelled` is never
  written on leaving. Another status picked in the task menu replaces a waiting move at once. A drop in
  the card's own column, or in a column whose status the task cannot take (a milestone's four
  statuses, a status the space stopped using), puts the card back: no order is written.
- Click or Enter opens the task's detail (`?task=<KEY>`). A right click, Shift F10, the Menu key or
  the card's `…` button (`cwKanbanCardActions`, `Actions on <KEY>`, shown on hover and focus and
  always on a touch screen, a tab stop only on the card holding the board's)
  opens `cw-task-menu` on the card (`cardMenu`), or on the selection (Ctrl click, Ctrl Space)
  holding it, with the menu's writes, cancellation reason and deletion confirmation. In a column
  they open the column menu (`columnMenu`), as does the `…` button of an open column header
  (`cwKanbanColumnMenu` slot, `Actions on the column X`): `New task in “X”`, `Fold the column` or
  `Unfold the column`, `Hide the column`; each also has a visible control (`+`, the fold button,
  `Columns`). `+`, `Add a task` and N on a card (`addRequest`, the quick add off) open Task's
  create dialog with the column's status; N elsewhere creates in this list.
- Known gaps: no manual order within a column (G1: no rank field or reorder operation); no
  work-in-progress limit (G2: the mockup's `progress` limit of 2 is not kept); no Git chip on the
  cards (G3); no selection bar on the board: the Ctrl click selection
  reaches the task menu only, and the bulk bar of the `List` view is a follow-up; the
  mockup's folded column says `Déplier la colonne X`, the brick adds the count.

| Unit                                                                                                                                                                                                                               | Reason                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `spaces.board.column`, `spaces.board.count-*`, `spaces.board.quick-add*`, `spaces.board.selected`, `spaces.board.instructions`, `spaces.board.grabbed`, `spaces.board.position*`, `spaces.board.dropped`, `spaces.board.cancelled` | The brick's own texts (`CW_KANBAN_LABELS`), which the mockup does not show as copy. |
| `spaces.board.expand`                                                                                                                                                                                                              | The mockup's `Déplier la colonne X`, with the brick's count.                        |
| `spaces.board.region`                                                                                                                                                                                                              | Accessible name of the board region, which the mockup does not name.                |
| `spaces.board.column-actions`                                                                                                                                                                                                      | The mockup's `Actions sur …` for a column header, which the mockup does not draw.   |
| `spaces.board.truncated`                                                                                                                                                                                                           | The mockup's lists never exceed one read.                                           |

## Gantt view

The `Gantt` view (`ui/pages/gantt-view-page`, `App.dc.html` lines 830-956, 6417-6600 and
9223-9280) draws on `cw-timeline` the tasks the `List` view shows: the top-level tasks the view's
`taskQuery` matches (`level: 'roots'`, or every level with subtasks apart), then, under each
unfolded parent, its subtasks unfiltered (`listSubtasks`), as the `List` view reads them.

- Providers: `GANTT_VIEW_PROVIDERS` adds `ListTasksApi`, `ListTasksStore` (no due window, so the
  undated tasks are read too), `ListDependenciesApi` and `GanttViewStore` to Task's
  `TaskStatusChangesStore`. The page provides `ViewTaskWritesStore` over `ListTasksStore` and the
  English texts of `cw-timeline` (`GANTT_TIMELINE_LABELS`, `constants/gantt-labels`). It publishes
  `ListTasksStore.summary` with `followRows` (the gateway's count of the tasks the query matches,
  the top-level ones while subtasks show under their parent, as the `List` view counts its rows),
  and `N` creates in the list. It follows the unfolded parents outside a folded group
  (`ListTasksStore.followSubtasks`): their subtasks are read once each, four parents at a time,
  read again only with the tasks' own audited refresh (one read per refresh window, never per
  realtime notice), and dropped when the parent folds; a folded parent reads nothing. A refresh
  never aborts a running subtask read: any number of refreshes during it read the parent once more
  after it ends. Each read is aborted, freeing its slot at once, when the parent folds or when the
  list or organization changes (the parents then followed are read again, the same keys
  included), and fails after 10 s (`SUBTASK_READ_TIMEOUT_MS`). A refused subtask read (`403`, or
  the parent or its list not found) hides that parent's subtasks at once, without `Retry`, and
  reads the tasks again (discarding them first on a `403`, as a refused read of them does); a
  parent they still show is then read once more, and refused again shows `Retry`. A subtask read
  that fails otherwise keeps the
  subtasks last read and offers `Retry` in the parent's name cell (`Subtasks not loaded.`) and
  `Retry the subtasks` in its row menu, which the keyboard opens (Menu key or Shift F10); folding
  and unfolding the parent reads them again too.
- `GanttViewStore` (`state/gantt-view`, route-scoped) keeps the scale, the zoom on the mockup's
  ladder (`GANTT_ZOOM_LADDER`), the period (null for the scale's period around `today`), the
  folded groups of each grouping (`Cancelled` by status) and the subtasks the user folded or
  unfolded, and whether to draw dependencies. `today` is the current local day read again by
  `Today`, the scale switch and the brick's scale changes, so a view left open past midnight
  moves on; the page gives it to `cw-timeline`'s `today`. Nothing is saved, as in the mockup.
- Rows: `ganttTimelineOf` (`utils/gantt-timeline`) draws the `List` view's groups and rows
  (`App.dc.html` lines 6323-6338 and 6511: the mockup's Gantt walks the `List` view's `groups`).
  Status groups show the matching status icon beside the label; a status the space no longer uses
  is left out with its top-level tasks, and while nothing narrows the view the default status
  groups (`emptyGroupsShown`, `utils/list-rows`) show without a task once the chart draws one, so
  the empty chart keeps its empty state. Assignee grouping places a task under each of its
  assignees. Without grouping, all tasks share one `All tasks` row group. The name and timeline
  bar use the previous task status for their icon transition when a status change moves the task
  to another group. With subtasks folded or unfolded under their parent (`nested`, `expanded`),
  the read holds only the top-level tasks that match the filters, the search and `Milestones`
  (`App.dc.html` lines 6160 and 6203-6209), each filed by its own status, priority or assignees;
  an unfolded parent is followed by the subtasks read for it, unfiltered, then theirs, indented up
  to `SUBTASK_DEPTH` (`utils/list-rows`, shared with `ListRowsStore`), in its group whatever their
  own status, priority or assignees. So a filtered parent keeps all its subtasks, a subtask whose
  parent is filtered out is not drawn even when it matches, and a read stopped at `LIST_TASKS_CAP`
  only leaves top-level tasks out, never draws a subtask without its parent. A parent with subtasks
  (`subtasks.total`) shows the `List`
  view's chevron (`Show the n subtasks of CAD-482`); its subtasks are folded by default
  (`Folded under their parent`) and unfolded with `Unfolded under their parent`, and what the user
  folds or unfolds is kept while the view lives, for the task in every group. A folded subtask, its
  bar and its milestone line are not drawn. With subtasks apart (`separate`), the rows follow the
  read's order, not indented, without chevrons. Within a group, `cw-timeline` lists the dated rows
  before the undated ones, so a subtask follows its parent when both are dated or both undated.
  Each item carries its `depth` (the brick indents the name cell by 20 px a level and raises its
  `aria-level`) and its `milestone` mark. A row shows the status, name, key and duration
  (`Milestone` for a milestone, `—` without a date); the name cell also reads
  `Assigned to <names>` for assistive technologies, since the assignees' avatars after the bar
  (`cwTimelineBarLabel`) are decorative. In the compact layout, the duration column is hidden
  and the key remains available to screen readers so the task name has space. The name's title
  gives its full text. A task bar runs from its start date (when it is not
  after the due date) to its due date. A dated milestone appears as a diamond centered on its
  due date at every scale. A task without a due date offers `Schedule`. The bar
  fill is `taskProgress`: done 100 %, cancelled 0, then the closed share of the subtasks, then of
  the checklist, else 80 % in review and 40 % in progress. The dated milestones are also drawn as
  full-height lines (`milestoneDisplay="lines"`). The off-window chips reveal a bar outside the
  period.
- Toolbar: the period, the hint (from 1280 px), the `Time scale` switch (`cw-toggle-group`
  `variant="segmented"`, the mockup's `Day` / `Week` / `Month` radio group), zoom out and in with
  `<scale> · <n>%`, `Fit` (`cw-timeline`'s `fit()`; `Nothing to fit` without a dated task),
  `Today` and the previous and next periods (a week by day, four weeks by week, three months by
  month, a month end staying a month end). Ctrl + wheel, Ctrl +/−, T, J/S/M and Page Up/Down
  come from the brick. The mockup's `Dependencies` toggle starts on.
- Dependencies: `ListDependenciesApi` reads `ListsService.listListDependencies` with the list
  cursor independently of the visible filters. The chart hands the brick each edge whose
  endpoints belong to its unfolded rows, using one row per task key under multi-assignee grouping.
  The brick draws only links between scheduled tasks with bars in the visible range, including
  milestones, and marks overlapping schedules while the blocking task is open. The chart applies
  Task's `isClosedStatus` rule to the displayed status, including pending changes. A done or
  cancelled blocker keeps its link and skips the warning. If the read fails, the chart stays
  usable and its dependency warning offers a separate `Retry`. A read stopped after 50 pages says
  that only part of the list's dependencies are shown. Read rules (`GanttViewStore`):
  - No read runs while `Hide dependencies` is on (the toggle and the chart menu); hiding aborts
    the read in flight and drops its edges, and showing them reads once, so a toggle never
    leaves edges older than the moment they were shown.
  - While shown, a read starts on a list notice that can touch the edges (`list.tasks-changed.v1`
    of the list, `task.updated.v1` with `dependencies` among the changed fields), on
    `TaskDetailOpener.dependenciesChanged` and on `TaskDetailOpener.changed` (an `Undo` restored
    a task). `dependenciesChanged` is emitted, once, when a task detail session that wrote
    something able to change the edges closes or gives way (see Task's `FEATURE.md`: a dependency
    added or removed, a move into or out of a list, an archive, a deletion, each confirmed or of
    unknown outcome, such as a lost answer, a timeout or a `5xx`), or at once for such a write
    from the chart's own row menu and selection bar (`ViewTaskWritesStore`: a move, its `Undo`, a
    deletion, its restore).
  - A write of unknown outcome (`TaskDetailOpener.dependenciesUncertain`) may still commit after
    that read: two follow-up reads start 5 s and 15 s after its report (a later report restarts
    them), so a missed notice cannot leave its edge out for good.
  - Delivery assured: the store tracks whether no change by someone else can have been missed
    since its last read. It is true only while the realtime connection is `connected`, the list's
    room is joined (`RealtimeConnection.joined`, from the join acknowledgement on) and its watch
    has not failed, without interruption, and a read that began after that point has completed
    (a failed read clears it). Any other status, a failed room watch, a reconnection, the first
    connection (until the room is joined and a read then completes) or a missing connection
    ends it. While assured, a task detail closing without a write and a tab returning after
    less than 30 s read nothing. While not assured, every task detail close and every tab return
    reads, as before; the realtime connection absent or disabled therefore reads on each. Each
    time the delivery becomes assured (the room's join acknowledged after a connection or a
    reconnection; `reconnected` alone never counts, the rejoin may still be queued) one
    read follows, which also closes the gap before the join: with a healthy connection a page
    opens with two reads, the second about a second after the first. A tab returning after 30 s
    or more always reads once.
  - The triggers share one 1 s window (`auditTime`): a burst of notices, writes and a tab return
    gives one read, started when the window ends.
  - One read runs at a time. A trigger during a read queues a single new read for when it
    settles (a request issued after the change cannot be older than it); a read left behind by
    another list or organization, or by hiding the dependencies, is aborted and its late answer
    is dropped, so an older answer never replaces a newer one.
- Empty: a read without a task keeps the grid down to the chart's bottom and centres the
  `ganttEmpty` template over it (`cw-timeline`'s `emptyTemplate`, a mockup-style `cw-empty`):
  `No task matches the search or the filters.` and `Clear filters` (search, filters and
  `Milestones`) when the view is narrowed, else `No task in this list` and `Create a task`. Under
  768 px the shorter chart drops the empty state's icon so it fits under the ruler.
- Writes go through `ViewTaskWritesStore.updateFields`, with `<key> rescheduled` /
  `From 3 to 7 November.` and `Undo`, and send only what changed. `updateTask` moves an existing
  start by as many days as a new due date unless the patch sets `startDate` too
  (`openapi/public/tasks.yaml`, `updateTask`):
  - a move (drag, arrow keys) sends `dueDate` alone, so the gateway moves an existing start and a
    task without one gets none;
  - dragging the milestone diamond or using the arrow keys moves its `dueDate` alone. It has no
    resize handles. Alt or Shift with the arrows also moves the milestone as a whole.
  - a resized start (its edge, Alt and the arrows) sends `startDate` alone;
  - a resized end (its edge, Shift and the arrows) sends `dueDate` with the start shown, so the
    start stays; a task without a start gets the day its bar started from;
  - the `Schedule` button of an undated task sends both, three days from the day under the
    pointer or today (a milestone: `dueDate` alone); `Schedule` in the undated row's menu (the
    keyboard's way, since the button is not a tab stop) does the same from today. Enter on an undated row opens the task, as on
    any row, and writes nothing: the page stops the key in the capture phase, where `cw-timeline`
    would schedule.
- Menus: a right click, the Menu key or Shift F10 on a task row or its bar opens the shared
  `cw-task-menu` (handed to the row's name in the capture phase). On a parent row or an undated
  task's row, it opens the row menu instead: `Schedule` for an undated task, `Show` / `Hide the n
subtasks of CAD-482` for a parent (the chevron's toggle, so the keyboard reaches it) and
  `Task actions`, the shared task menu as a submenu. Elsewhere, the chart
  menu opens with `Go to today`, `Scale`, `Hide dependencies` / `Show dependencies` and `New task`.
- States: the first read shows the timeline's skeleton. A failed one reaches the route's error
  boundary, whose `Retry` reads again. A failed refresh keeps the chart under the inline error
  `The tasks could not be refreshed.` whose `Retry` reads the current query again. A read without
  a task shows `No task matches the search or the filters.` A read stopped at `LIST_TASKS_CAP`
  says `Only the first 2,000 tasks are shown.`; `Fit` then fits the dated tasks shown, and
  `Nothing to fit` says no dated task is among the tasks shown.
- Known gaps:
  - The bars' accessible names come from the brick, not the mockup's wording.
  - The chevron is not a tab stop (the treegrid keeps one); the row menu toggles it from the
    keyboard. `cw-task-menu` takes no extra item, so the task actions of a parent or an undated
    row are one level down.
  - The brick's T key and Page Up/Down derive the period from the day `today` last read.

| Unit                                                                                                                                                                                                                                                                          | Reason                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `spaces.gantt.truncated`, `spaces.gantt.fit-title-truncated`, `spaces.gantt.nothing-to-fit-truncated`                                                                                                                                                                         | The mockup reads every task; it draws no capped read.                                  |
| `spaces.gantt.dependencies-failed`, `spaces.gantt.dependencies-loading`, `spaces.gantt.dependencies-truncated`                                                                                                                                                                | The mockup does not read dependencies asynchronously or cap the read.                  |
| `spaces.gantt.assignees`                                                                                                                                                                                                                                                      | The name cell's reading of the decorative avatars, which the mockup only draws.        |
| `spaces.gantt.retry-subtasks`                                                                                                                                                                                                                                                 | The row menu's keyboard path to a failed subtask read, which the mockup does not draw. |
| `spaces.gantt.undated`, `spaces.gantt.week`, `spaces.gantt.late*`, `spaces.gantt.conflict*`, `spaces.gantt.moved`, `spaces.gantt.scale-announce`, `spaces.gantt.zoom-announce`, `spaces.gantt.percent`, `spaces.gantt.move`, `spaces.gantt.fitted*`, `spaces.gantt.milestone` | The brick's own texts, which the mockup does not show as copy.                         |

## Sheet view

The `Sheet` view (`ui/pages/sheet-view-page`, `App.dc.html` lines 1031-1100, 3768-3786,
7538-7680 and 7924-7933) edits the list's tasks in a grid. The title counts the tasks, sums
their estimates in hours and, when the space has a sprint points field, its points
(`12 tasks · 18 h · 34 points`); the `Columns` menu (`Columns · 2 hidden`) shows or hides every
column but the name, the custom fields marked `Custom`, and `Show all`. A virtual
`cw-data-table` shows one flat row per task, as the mockup's spreadsheet does (no group rows
whatever the view's grouping, no selection column, no desktop row `…` button): the name (the
status icon, named for assistive technologies, before it whenever the status column is not
shown: hidden by the user, `nameStatus` of the mockup; the key from 768 px; an open button, plus a
`…` button on phones and touch screens),
status, priority, assignees, due date, estimate, time spent, labels, list, then the space's custom
fields in their position order. The contract's `points` and `client` sheet
columns name the mockup's seed fields: the sheet draws the space's real custom fields instead.

The table takes the brick's sheet options (`@cadenway/ui` 0.21.0): `cellBorders` (a vertical line on
every cell), `[stickyColumns]="1"` (the name pinned at the left with the header and footer cells),
`phoneLayout="scroll"` (below 768 px the desktop grid keeps every column at the mockup's width and
scrolls sideways) and a `cwHeaderCell` template on the custom fields (`#` icon for a number, `T` icon
for a text).

- `SHEET_VIEW_PROVIDERS` (`state/sheet-view`) provides `TaskStatusChangesStore`,
  `SheetTasksApi` (`data-access/services/sheet-tasks-api`), also in place of `ListTasksApi`, the
  shared `ListTasksStore`, `SheetViewStore` and the task views' table texts. `SheetTasksApi` reads
  each ungrouped page as `ListTasksApi.page` does and publishes the estimate and custom field
  values of its tasks (`facts`), which `TaskSummary` does not carry (`sheet-task.adapter`); the
  list is read once. It also reads `listListCustomFields` and `getTaskTimeSummary`.
- `SheetViewStore` (route-scoped) keeps those facts by task (a read never replaces a newer
  version), the custom fields (a secondary read: a failure keeps the built-in columns with an
  inline Retry; once read, they go to `ListViewStore.followCustomFields`) and the time spent of
  the rendered rows. It builds the rows in the presentation's order (`customFieldSort` while the
  space has the field, else `sheetSort`; statuses in workflow order, priorities from urgent, empty
  cells last; a header cycles ascending, descending, none; `Time spent` does not sort, and a saved
  `sheetSort` on it shows the read order) and the footer's totals, and writes the sort and the
  hidden columns to the presentation (`setPresentation`).
- The sheet is always flat (`App.dc.html` builds `tblRows` from the visible tasks without
  grouping): one row per task, its id the task key. Its toolbar has no `Group by`
  (`LAYOUT_TOOLS.table`), and a grouping kept in the view's configuration, a saved view's
  included, is ignored there without error (it still applies on the other layouts). The rows are
  not selectable: the mockup's sheet has no checkbox column and no selection bar.
- In an editable list, clicking a cell, pressing Enter or pressing F2 opens its editor.
  Status, priority, assignees and list reuse the task menu. Labels allow multiple selections.
  The due date opens a calendar, and time spent opens the task's time panel. The name, estimate
  (a bare number is hours) and custom fields use typed inputs. A negative sprint points value
  keeps the input open with `aria-invalid`. Enter commits, Escape cancels, and Tab advances from
  a typed input. Tab from any editor moves the edit to the next editable cell (Shift + Tab to the
  previous one) and only focuses a menu or calendar cell: nothing opens on focus alone, so a
  keyboard user crosses the row without popups. A menu or the calendar opens on the cell's own
  click, Enter or F2, which hands the focus from the cell to its editor (`activatedFromCell`), or
  on Enter, Space, F2 or a click on the focused editor. The calendar opens with the focus on its
  active day (`cw-calendar [initialFocus]`), and Tab and Shift + Tab move between its controls in
  document order (the table's editor ignores the keys of an overlay rendered in its cell); Escape
  closes it and returns the focus to the cell. Read-only lists expose task details and personal or clipboard actions in the
  context menu. Typed values and dates go through `ViewTaskWritesStore.updateFields`
  (`If-Match`) with a toast and `Undo`; the
  reader shows the name and the due date at once, `SheetViewStore.editFacts` the estimate and the
  custom fields until a read reaches the version the write returned (dropped at once when a read
  answered before the write already reached it). Their `Undo` puts back the confirmed value the
  write replaced, read once the earlier edits of the task settle (never a pending or refused
  edit). An unchanged value writes nothing. The name's open button (shown on hover, always below
  768 px and on touch screens, `pointer: coarse`) opens the task; a click on the name text edits
  it. Keyboard users open a task without the pointer: Tab from the name cell reaches its open
  button (the table manages its tab order; it carries no `tabindex` of its own), or Shift + F10
  opens the task menu, whose `Open` item opens it.
- A right click, a long press or Shift + F10 opens `cw-task-menu` (`rowContextMenu`): status,
  priority, assignees, `Move to`, reminder, copies, deletion. Below 768 px and on touch screens a
  `…` button in the name cell (`Actions on CAD-482`) opens the same menu; the desktop keeps the
  mockup's context menu only.
- The footer counts the tasks and those done, and sums the estimates, the numeric custom fields
  and the time spent once every row's is read; until then the time spent's footer stays blank and
  tells assistive technologies `Total once every row is read`.
- States: the table's loading state (`Loading the sheet`) until the first read answers; a failed
  first read reaches the route's error boundary; a failed refresh shows inline with Retry; an
  empty read shows the mockup's `No task matches the search or the filters.`; a read stopped at
  2,000 tasks says so.
- A sortable header is titled `Sort by <column>` and a custom field's `Custom field · Sort by
<field>` (`headerTitle`), never its accessible name; `Time spent` does not sort and has none.
- Known gaps:
  - G6: `TaskSummary` has no `spentMinutes`. The sheet reads `getTaskTimeSummary` for each row the
    virtual table renders (`SheetSpentCell.shown`), four at a time, again when a task detail
    closes or changes; a failed read shows a `Retry` button in its cell and keeps the footer
    pending until it succeeds. Until a list-level aggregate exists, `Time spent` does not sort and its
    footer sum shows only once every row's summary is read (rows never rendered are never read).
    `spentMinutes` on `TaskSummary` (contracts, then task-service from time entries) is the fix.
  - No realtime notice covers custom field definitions or time entries (G13).

| Unit                                                                                 | Reason                                          |
| ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `spaces.sheet.updated`, `spaces.sheet.updated-value`, `spaces.sheet.updated-cleared` | The mockup shows no toast for a sheet edit.     |
| `spaces.sheet.fields-failed`, `spaces.sheet.truncated`                               | The mockup draws no failed read or capped list. |
| `spaces.sheet.spent-pending`                                                         | The mockup reads every time entry (G6).         |
| `spaces.sheet.title-no-points`                                                       | The mockup's space always has points.           |

## Workload view

The `Workload` view (`ui/pages/workload-view-page`, `App.dc.html` lines 958-1029, skeleton
572-582, day popover 3437-3453, logic 7435-7535 and 7903-7922) shows the load of each person over
two weeks of weekdays (10 columns) against 6 h a day (`cw-heat-grid`, 360 min per weekday as the
contract's `dailyCapacityMinutes`, 60 h per person). Rows: every member of the organization
(`ListPageStore.organizationMembers`, the signed-in member first, as the task menu orders them),
then any other assignee holding a task (`Former member`), then `Unassigned`. The heading names the
weeks; `Today`, `Previous week` and `Next week` move them by a week. A cell shows its hours, bar
and first two chips (status and key); the cell or `+n` opens the popover of the day's tasks with
their hours. A chip or a popover line opens the task's detail (`ViewTaskWritesStore.open`); its
context menu is `cw-task-menu`. The total column shows the hours, the note, the meter and
`Spent: …` / `No time logged`.

- Providers: `WORKLOAD_VIEW_PROVIDERS` holds Task's `TaskStatusChangesStore`, `ListTasksApi`
  (so it reads the workspace-scoped user), `ListTasksStore`
  (the list's tasks with the view's `taskQuery`, no due window: the menu's tasks and writes, the
  chips' shown status and milestone flag, and `followRows`) and `WorkloadViewStore`. The page
  provides `ViewTaskWritesStore` with `VIEW_TASK_WRITER` set to `ListTasksStore`, and the
  English texts of `cw-heat-grid`.
- `WorkloadViewStore` (`state/workload-view`, route-scoped) reads `queryGetListWorkload` through
  `WorkloadApi` (`data-access/services/workload-api`, mapped by `data-access/adapters/workload`)
  with the view's filters and the Monday of the first week, every page joined (a repeated or
  endless cursor fails the read), and `getListTimesheet` for both weeks (`spent`, a secondary
  read with its inline error and `Retry`). A first read that fails, of the workload or of the
  tasks, reaches the route's error boundary; a failed refresh keeps the grid and offers `Retry`.
  Another week shows the skeleton; another query keeps the grid until it answers; another list or
  organization empties it at once. Each time `ListTasksStore` reads the same query again in
  place (realtime, a completed status write, a closed detail, a write of the view), the workload
  and the time spent are read again.
- `loads` (`utils/workload/workload.util.ts`) files each task under the people the view shows it
  with: when they differ from the read ones (a write of the menu, a reassignment in flight, a
  newer read of the task), the task's minutes of each day are split evenly between them until
  the next read; a task shown cancelled, moved or deleted leaves the grid.
- Reassignment: `cw-heat-grid`'s `dragItems` makes each chip a drag (at once with a mouse, after
  300 ms on a touch screen) and tints the target cell and its row header; `itemDraggable`
  (`@cadenway/ui` 0.20.0) leaves out the chip of a task past the reader's cap, which neither drags
  nor offers the keyboard move. A chip dropped on a
  cell of another row (`itemDrop`; another day of its own row changes nothing) calls
  `WorkloadViewStore.reassign`, which records a targeted change of the task's assignees:
  the target to assign (unless it is `Unassigned`) and the source to unassign, merged into the
  change of the drags still running (a later drag overrides an earlier one for the same person),
  and shows it at once. One worker per task then sends one write at a time through
  `ListTasksStore.act`, each computed for the change's own people from the assignees as shown
  when its turn comes: assignments first, then removals. Anyone the change does not name is never
  touched, so a person assigned meanwhile (the menu, another user, a refresh) stays. A drag made
  while the worker runs only adjusts the change, so a task dragged from A to B and back to A
  before the first write answers is assigned to B, then B is removed: A is never unassigned.
  Once settled:
  - `CAD-482 reassigned` / `From X to Y.` (the latest drag's rows) offers `Undo`, a separate
    operation: it waits for a reassignment of the task still running to settle, then reverses
    the net effect on the people that reassignment wrote only (anyone else stays), sent with the
    version it left. A task changed since (by a later drag or elsewhere) is left as it is with
    `CAD-482 changed since`, and nothing is written. A reassignment whose writes cancel out shows
    no toast;
  - a refused or unanswered first write sends nothing more (`The task could not be reassigned`,
    or the unknown outcome warning, and the tasks are read again);
  - a refusal after an applied write (the removal, typically) warns
    `CAD-482 was assigned to Y but stays assigned to X.` with an `Undo` of what was applied
    (removing the target at the version it left).

  Leaving the view dismisses the `Undo` toasts. From the keyboard, the chip's menu (right click,
  Menu key, Shift F10, long press) offers `Reassign…`, which starts the grid's keyboard move of
  the chip (`move`): the arrows choose a cell, Enter drops the chip there through the same
  `itemDrop`, Escape cancels, each step announced (`Moving: …`, `Dropped in …`,
  `Move cancelled.`). The menu's `Task actions` opens `cw-task-menu` as a submenu.

- `N` creates a task in the list while the view lives. Without any task matching the view, the
  mockup's filter text shows under the grid.
- Dependencies added: `ListsService.queryGetListWorkload`, `TaskTimeService.getListTimesheet`,
  `@cadenway/ui` `heat-grid`, `menu` and `status-icon`.
- Known gaps:
  - The task actions of a chip are one level down (`Task actions`): `cw-task-menu` takes no
    extra item.
  - The popover of a cell cannot be closed by the page: opening a task from it relies on the
    popover closing as the detail takes the focus.
  - Workload rows carry no milestone flag (G15) and no version: both come from `ListTasksStore`,
    which stops at 2,000 tasks (`LIST_TASKS_CAP`). A task past it shows as an ordinary task, with
    no menu and no drag; its chip's title says it cannot be reassigned from this view, and the
    view shows `Tasks past the first 2,000 cannot be reassigned from this view.` while the
    reader is truncated.
  - `Spent` covers the two weeks shown (the timesheet's weeks); the mockup sums every entry of
    the list. The popover's per-task `on <estimate>` hint is not shown: task summaries carry no
    estimate. Time entries have no realtime notice (G13).
  - The capacity is fixed (no per-person capacity in the contract).
- Copy not taken word for word from the mockup:

  | Unit                                                                                                       | Reason                                                  |
  | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
  | `spaces.workload.reassign-failed`, `spaces.workload.reassign-unknown`, `spaces.workload.reassigned-partly` | The mockup draws no refused or unanswered reassignment. |
  | `spaces.workload.reload-failed`, `spaces.workload.spent-failed`                                            | The mockup draws no failed read.                        |
  | `spaces.workload.former-member`                                                                            | An assignee no longer in the directory.                 |
  | `spaces.workload.hours-minutes`, `spaces.workload.minutes`, `spaces.workload.hours`                        | The mockup's `fmtMin` and `fmtH` formats as units.      |
  | `spaces.workload.cell*`, `spaces.workload.of-capacity`, `spaces.workload.tasks-*`                          | The mockup's cell label, split into composable units.   |
  | `spaces.workload.truncated`, `spaces.workload.chip-title-unread`                                           | The mockup reads every task; the view reads 2,000.      |

## Activity view

`ActivityViewPage` (`ui/pages/activity-view-page/`, `App.dc.html` lines 1299-1361, 7676-7720,
7985-8001) shows the activity log of the open list in `cw-activity-feed`, without the view tools.

- Toolbar: a person select (`cw-select`: `Everyone`, then the member directory of
  `ListPageStore.organizationMembers`), the type chips (`cw-toggle-group`, multiple: `All`,
  `Statuses`, `Assignments`, `Creations`, `Comments`, `Priorities`, `Due dates`; turning `All` on
  or every kind off shows every kind) and the gateway's count of matching events (`N events`,
  `aria-live`). It wraps under 768 px.
- Feed: grouped by local day (`Today`, `Yesterday`, the long day) with its count, newest first.
  An entry shows its actor (a member's avatar; an icon for an automation, the Git provider or a
  service), the verb and its details (statuses from and to with their icons and the space's
  names, the new priority with its icon, the due dates), the comment's plain excerpt, the task
  chip (status, key, name) and the time (`activityTime`, line 7713: `Just now` within the minute, `N min ago` within the
  hour, then the time of day; the feed's `now` ticks every 30 s, so the times and the `Today`
  heading follow the clock). The chip opens Task's detail
  (`TaskDetailOpener.open(key)`, no preview: the entry does not say whether the task is a
  milestone).
- Task menu: the chip of a task the list holds opens the shared `cw-task-menu` (right click, Menu
  key, Shift F10, long press), with its cancellation dialog and deletion confirmation, written
  through the page-scoped `ViewTaskWritesStore` over `ListTasksStore` (`VIEW_TASK_WRITER`). The
  route provides `ListTasksStore`, `ListTasksApi` and Task's `TaskStatusChangesStore`; the page
  loads every task of the list, unfiltered (`level: all`, `sort: manual`), since the menu needs the
  task summary (priority, assignees, version) that an entry does not carry. Such a chip shows the
  task's status and name as the list shows them, a write applied at once. The chip of a task the
  list does not hold (moved out, or past the reader's 2,000-task cap) only opens the task.
- `ActivityViewStore`, route-scoped through `ACTIVITY_VIEW_PROVIDERS` with `ListActivityApi`
  (`ListsService.listListActivity`, 50 entries a page, the HTTP cache bypassed). The kinds and
  the person filter on the server (`kind`, `actorId`). The first page is the view's primary read
  (a `resource`): a failure before anything was shown for the list reaches the route's error
  boundary, whose `Retry` runs the route again; a later failure (another filter, a refresh) shows
  `The activity could not be loaded.` with `Retry` in place, keeping the entries when they answer
  the current filters. Older pages are read when the feed scrolls within 200 px of its end or
  with `Show more`, appended once each by id; a failed one offers `Retry`. Each page request has
  an identity: only the active one changes the entries, the cursor, `loadingMore` or the error
  when it settles, and a refresh or another read supersedes it. Another filter shows the skeleton
  until its answer; another organization or list hides the entries at once and late answers are
  dropped.
- Refresh: the store watches the list's room and reads the shown range again (as many entries as
  shown, in pages of 100, then any older entries loaded meanwhile, with the cursor of the oldest
  page; the feed tracks entries by id, so the scroll stays) 1 s after the first `task.updated.v1`,
  `task.status-changed.v1` or `list.tasks-changed.v1` (naming this list) of a window, once per
  window; so do a task created in the list from this tab (`TaskCreate.created`) and a task detail
  that closes or whose `Undo` restored a task (`TaskDetailOpener.closed`, `changed`). A refresh
  asked for while the first page is being read (the first read, another filter), which the
  resource cannot restart, is queued once and runs when that read answers, for the same list,
  organization and filters only; a failed read drops it.
- Bricks: `activity-feed`, `select`, `toggle-group`, `button`, `status-icon`, `priority-icon`,
  `context-menu`, `alert-dialog`; the page provides the feed's and the select's texts.
- Known gaps:
  - `Public form` (G8): the contract records an intake submission as a `create` by a `system`
    actor, with no intake actor type, requester email or actor-type filter. The select does not
    offer `Public form`, and a `system` actor shows as `System` with the gear icon.
  - `· deleted` (G9): closed by the contract, which leaves out of `items` and `total` the entries
    of a task the caller no longer sees, archived or in the trash; the chip always links.
  - Comments made in another tab appear on the next refresh only: `comment.created.v1` goes to
    task rooms, not to the list's room.
- Copy not taken word for word from the mockup: `spaces.activity.read-failed`,
  `spaces.activity.more-failed`, `spaces.activity.show-more` (the mockup draws no failed read and
  no paging), `spaces.activity.unknown-person`, `spaces.activity.automation`,
  `spaces.activity.system` (actors the mockup does not draw), `spaces.activity.select-placeholder`
  and `spaces.activity.select-empty` (the select's own texts), `spaces.activity.count-one` (a
  singular the mockup writes for 0 and 1 alike).

### Share dialog

`ui/dialogs/share-dialog` (`ShareDialog`, `App.dc.html` lines 2980-3016, 5448, 6871, 8830-8855)
provides its own `ListShareStore` (`state/list-share/`, component-scoped), which reaches the
gateway through `ListAccessApi` (`data-access/services/list-access-api/`, adapter
`data-access/adapters/list-access/`, models `models/list-share/`). The list page keeps the dialog
once it was opened, so the store lives with the list page, across closings and reopenings.

- Each opening on a list reads, at once, `ListsService.getList` (the `Organization access` switch,
  `organizationAccess`, and `callerRole`), `SpacesService.getSpace` (the owner and the
  visibility) and every page of `AccessService.listListGrants`; a failure is the dialog's inline
  error with `Retry`, distinct from its skeleton. Every page of `MembersService.listMembers`
  (names, addresses, guests) is read apart: a `403` leaves the names unknown and hides
  `Invite by email`; any other failure (network, 5xx) is its own inline error with `Retry`
  (`spaces.secondary.members-failed`) above the people, who stay listed without names.
- `People with access`: the space's owner first (`Owner`, no select: `Grant` has no owner, who
  is `Space.owner`), then the grants in the order access was given, then the people invited from
  the dialog. Grants of the space, which also open the list, are not listed. Guests carry
  `Guest`, and the guest sum follows. Without `edit` on the list, the roles read as words, the
  switch is disabled and the invitation hidden.
- Each person the directory names shows their status message next to the name (Account's
  `cw-status-message-label`). The dialog provides Organization's `ColleagueStatusStore` beside
  its `ListShareStore`: every directory read feeds it, it follows the people listed (none while
  the dialog is closed), reads a person again for a newer `member.status-message-changed.v1`,
  merges by version and hides a message at its `clearsAt` (see Organization's FEATURE.md,
  "Colleagues' status messages"). After a realtime reconnect the directory is read again while
  the dialog shows a list. A refused directory (`403`) shows no message.
- Writes are optimistic: a role (`setListGrant`), a removal (`removeListGrant`), the switch
  (`updateList` with `organizationAccess` only). The writes of one list and subject (a person, or
  the switch) are sent one after the other, whether the dialog is open, closed, reopened or shows
  another list: a reopened dialog shows the changes still on their way over its read, and its new
  changes wait behind them. No accepted change is dropped. A refusal puts back the last confirmed
  value, unless a newer change of the same subject is still on its way, and always shows its
  failure toast. Once the last change of a list ends, its access is read again if the dialog shows
  it (once more after a read already in flight), and that read replaces the changes it covers.
- None sends `If-Match`, which the contract makes optional on all three: each write sets one
  absolute value, so two people sharing at once never overwrite each other. Every change raises
  the list's version: each recorded write, even after the dialog closed, hands the version the
  gateway answered (`ETag`, or the patched list) to `ListPageStore.followListEdits` while the list
  page shows that list, so the header's later writes send the current `If-Match`; a grant change
  also reads the header's members again.
- Removing a grant asks `Remove X's access?` in a `cw-alert-dialog`, with the mockup's text. When
  the `Organization access` switch is on outside a private space, the confirmation of a member
  (never a guest) adds `They can still see it through the organization access.`: removing the
  grant leaves them what the rule of the organization gives. A grant of the space, which also
  keeps the list visible, is not checked, so the text can promise more than the removal does for
  such a person.
- `Invite by email` (G10): the contract has no invitation by email carrying a list role, and no
  feature publishes an organization invitation entry. The address therefore resolves, without
  regard to case, against the member directory: a member or guest gets the chosen role
  (`setListGrant`) at once, then `Invitation sent` / `<email> can now edit the list.`; an address
  outside the organization gets `This person is not in the organization: invite them first.` and
  nothing is sent; the owner's gets a note that they already have access. The mockup's external
  invitation (`Adresse externe : …` note and `Invité ajouté` toast) is not built.
- `Organization access` is hidden in a private space, where it changes nothing
  (`openapi/public/lists.yaml`).
- `Copy the link` copies `<origin>/<locale>/<slug>/l/<listId>` with `List link copied` (`navigator.clipboard`).
- Gaps: no presence on the avatars (Account's `PRESENCE` publishes the person's own presence
  only); no realtime follow of `list.access-changed.v1` while the dialog is open. The dialog is
  `size="md"` (the mockup's `max-w-lg`).

## Timesheet view

`TimesheetViewPage` (`ui/pages/timesheet-view-page/`) and `TimesheetViewStore`
(`state/timesheet-view/`, route-scoped on `timesheet` with `TimesheetApi` through
`TIMESHEET_VIEW_PROVIDERS`) show the time recorded on the list's tasks over one week, Monday to
Sunday (`App.dc.html` lines 1363-1449, 7813-7880; skeleton lines 613-624).

- Data: `TaskTimeService.getListTimesheet` (`weekStart`, pages of 100, read to the end, no HTTP
  cache), mapped by `data-access/adapters/timesheet` to `models/timesheet`. Per-person sums, the
  figures and the chart series are computed in the client; people are named from
  `ListPageStore.organizationMembers` (a former member reads `Unknown user`), sorted by name. A
  failed members read shows `The names of the people could not be loaded.` with `Retry`
  (`organizationMembers.reload()`).
- Filters: `getListTimesheet` takes none. The store follows `ListViewStore.taskQuery`
  (`followQuery`) and keeps, in the client, the rows matching the search (task key or name), the
  statuses and the assignees, read as the person who recorded the time (`me` is the signed-in
  user, `Unassigned` keeps nobody); every total, figure, chart and estimate is computed again from
  the rows kept (`week`). A week with time but none kept shows `No task matches`. Priority and
  label filters cannot apply, and the view says so (`Priority and label filters do not apply to
recorded time.`). The toolbar shows `Filter`, `Search`, `Create a task` and `Save the view`
  (`LAYOUT_TOOLS.timesheet`); the view publishes no rows summary (`followRows`).
- Week: it opens on the caller's current week; `Previous week` and `Next week` move it, the title
  (`Week of Nov 2 to Nov 8`) is announced politely, `This week` or `Back to this week` follow.
  Another list starts over on the current week; another organization reads again.
- Figures (`cw-stat`): `Week total` (its tasks), `Average per working day` (Monday to Friday
  divided by the working days with time), `Longest task` (across people) and
  `Estimated on these tasks` (`p% consumed`, or `No estimate`), each with the mockup's icon before its label
  (`cwStatIcon`). The weekly response supplies the current estimate, counted once per task
  across the visible author rows. For an older server that omits the field, only the missing
  estimates use `getTaskTimeSummary`, four at a time. A legacy read failure shows `Retry` under
  the figures.
- Table (`table[cwTable]`, 760 px wide at least, scrolling below): `Person and task` × the seven
  days × `Total`; a person row (avatar, name, daily sums tinted by amount), then the person's
  tasks, whose row-wide button (`Open CAD-482 · …`) opens Task's detail over the view with the row
  as preview; a `Total` footer. Weekend days are shaded, today ringed. Past 15 body rows
  (`BOUNDED_ROWS`) the table scrolls in a frame 36 rem high, its header and footer sticky. It is
  not virtualized: the CDK viewport's transformed wrapper would break the sticky header and footer,
  and person and task rows differ in height. Measured on 2026-11-26 (Chromium through Playwright,
  built styles, static markup): 1,000 rows lay out and paint in about 100 ms, 2,000 in about
  200 ms, 4,000 in about 400 ms, scrolling at 60 frames per second at every size; Angular's
  rendering of the rows (jsdom unit test) takes about 120 ms for 500, 270 ms for 1,000 and 340 to
  720 ms for 2,000. Showing a week becomes noticeably slow from about 1,000 rows (one per person and
  task with time).
- Charts: `Time per day` (`cw-chart` stacked bars, one series per person, largest first, the fifth
  and later summed into `Others`) and `Breakdown by person` (a dot and a `cw-meter` filled in the
  person's chart color, `tone`, per person); they stack under `lg`.
- States: the skeleton while a week is read (the header stays); a week without time shows
  `No time recorded this week`. Until a week of the list was read once (`hasRead`), a failed read
  reaches the route's error boundary, whose `Retry` renders the page again, which reads again. Later,
  a failed read of another week shows `The timesheet could not be loaded` with `Retry` in place of
  the week; a failed refresh keeps the week shown (`sheet`, the last answer for the list and week)
  with a `Retry` line.
- Refresh: time entries have no realtime notice (G13). The week (and its estimates) is read again
  1 s after the first of: a notice of the list's room naming this list or a task update or status
  change, the task detail closing or giving way (`TaskDetailOpener.closed`, `changed`: time is
  recorded from the detail), the tab becoming visible again; once per window.
- Writes: none. The mockup's timesheet only reads; time is recorded from the task detail (Task).

Known gaps:

- `ListTimesheetPage` sums entries per person, task and day and carries no entry count: the
  `Week total` hint counts tasks (`3 tasks`) instead of the mockup's entries (`n saisies`).
- G13: no realtime notice for time entries; another tab's or person's entries show on the next
  refresh cause above.

Copy not taken word for word from the mockup:

| Unit                                                                                                                                 | Reason                                           |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `spaces.timesheet.kpi-tasks`, `spaces.timesheet.kpi-tasks-one`                                                                       | The gateway gives no entry count (see the gaps). |
| `spaces.timesheet.kpi-days-one`                                                                                                      | Singular form the mockup writes in the plural.   |
| `spaces.timesheet.failed`, `spaces.timesheet.refresh-failed`, `spaces.timesheet.estimates-failed`, `spaces.timesheet.members-failed` | The mockup draws no failed read.                 |
| `spaces.timesheet.filters-unapplied`                                                                                                 | The mockup applies no filter to the timesheet.   |
| `spaces.timesheet.chart-*`, `spaces.timesheet.stat-*`, `spaces.timesheet.meter-*`                                                    | The bricks' own default texts.                   |
| `spaces.timesheet.share-percent`                                                                                                     | The mockup's `38%`, as a unit for its placement. |

## Form view

The `Form` view (`ui/pages/form-view-page`, `App.dc.html` lines 1102-1297) designs the list's
request form. The preview is Intake's renderer (`IntakeForm` from `@features/intake`), in a
browser frame whose address is the public link (`<origin>/<locale>/f/<publicKey>`, `Not published` until
published), with the organization badge of `WORKSPACE_CONTEXT`. It follows the settings live and
is inert: a valid request is not sent, and a toast says so. The settings aside shows from 1024 px:
the name and description, a `Required` checkbox and a show switch per field (the title is locked),
the created task's default status (the space's statuses and names) and assignee (`Unassigned`, then
`ListPageStore.organizationMembers`), the destination note, `Copy the public link` (enabled once
published), `Open the preview` (which hides the aside until `Close the preview`) and the
publication (`Publish the form`, `Unpublish the form`). A list the caller cannot edit
(`TaskList.canEdit`) shows an empty state and reads nothing.

- `FormViewStore` (`state/form-view`, route-scoped through `FORM_VIEW_PROVIDERS`) reads
  `getIntakeFormConfiguration` through `IntakeFormApi` (`data-access/services/intake-form-api`);
  that primary read fails to the route boundary, and a view re-entered after a failure reads
  again. A change shows at once; 500 ms after the last one, what differs from the newest recorded
  settings is sent with `updateIntakeFormConfiguration` against their version (`If-Match`); a blank
  title is not sent. Settings changes, `publishIntakeForm` and `disableIntakeForm` (followed by a
  read, since it answers without a body) share one write queue: they run one after the other, a
  publication first sends the change waiting before it and is not sent when a settings write
  before it is refused or unconfirmed (`The form was not published: …`), a withdrawal goes ahead
  anyway, and an answer older than the version already known is ignored. A change still waiting when the view is left, or when another list is
  shown, is sent at once and completes after the store is gone. A refused change toasts `The form
settings could not be saved` (`This status or assignee cannot be used in this list` for
  `422 intake-form.defaults-invalid`) and reads the settings again: the settings it sent go back
  to the recorded values unless edited since, and the edits made since are sent against the
  settings read.
- The mockup's `on`/`req` pair maps to the contract's mode: a hidden field is `disabled`, a field
  shown again is `optional`.
- Known gaps: the destination note gives no next reference (`prochaine référence <id>`), which
  needs a published next-key read (G14); no realtime notice tells another editor's changes (G13);
  the preview shows the organization badge that the public page cannot show.

| Unit                                                                                                                                                                                              | Reason                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `spaces.form.publish`, `spaces.form.unpublish`, `spaces.form.published`, `spaces.form.unpublished`, `spaces.form.unpublished-address`, `spaces.form.publish-failed`, `spaces.form.disable-failed` | The mockup has no publication.                             |
| `spaces.form.destination`                                                                                                                                                                         | The mockup's note without its next reference (G14).        |
| `spaces.form.preview-only*`                                                                                                                                                                       | The mockup's preview creates a task; this one never sends. |
| `spaces.form.read-only`                                                                                                                                                                           | The mockup draws no list the caller cannot edit.           |
| `spaces.form.save-failed`, `spaces.form.defaults-invalid`, `spaces.form.link-failed`                                                                                                              | The mockup draws no refused write.                         |

## Calendar view

The `Calendar` view (`ui/pages/calendar-view-page`, `App.dc.html` lines 775-828, logic lines
6380-6415, day menu lines 7324-7330) shows the list's tasks on their due date in
`cw-calendar-view`: a month grid of six weeks starting on the account's week start (Monday until
the account serves it, Sunday or Saturday) (or the brick's week view), three tasks
a day, then `+N others`. From 1280 px the calendar and the `No due date` panel sit side by side and
scroll vertically independently. At smaller widths the panel sits below the calendar in a shared
vertical flow, and horizontal scrolling for the 720 px grid stays inside the calendar pane.
The grid is the mockup's `outlined` look; its header is the
`title` toolbar (the month as an `h2`, then `Today` and the arrows in the `Calendar navigation`
group) and the brick's month and week toggle. The mockup draws no toggle (month only); the toggle
stays because the week view exists and has no other pointer control (the M and S keys also switch).

- `CalendarViewStore` (`state/calendar-view`, route-scoped through `CALENDAR_VIEW_PROVIDERS`, with
  `ListTasksApi`, Task's `TaskStatusChangesStore` and two `ListTasksStore` instances) holds the
  shown month or week (today's when the view opens) and merges two reads with the view's
  `taskQuery`. The grid's read (`ListTasksStore`) keeps the due window of the grid shown
  (`calendarWindow`, `utils/calendar-view`) and reads again when another month or week shows.
  Since the gateway has no "no due date" filter (G4), a second instance read without a window
  (`UNWINDOWED_TASKS`, `useClass: ListTasksStore`) feeds the panel, which keeps its undated tasks
  on the client; the view publishes that read's summary (`followRows`), whose count is every task
  of the query. Neither read fills in for the other: the grid draws the dated tasks of its read,
  the panel the undated tasks of the unwindowed read, so a task the grid's read dropped (deleted,
  moved out of the window) never comes back from the other read's older copy. The only exception
  is a task this view scheduled from the panel: the grid shows it from the unwindowed read (its
  optimistic due date, then the date read back) until the grid's read holds it.
- The store is the page's `VIEW_TASK_WRITER`: `ViewTaskWritesStore` writes through the read that
  shows the task (the grid's read once it holds it), so the menu's writes and the reschedules show
  at once. Every answered or uncertain write then reads both again, keeping the pending patches
  (and their `Undo`) until a read reaches their version. A failed first grid read reaches the
  route's error boundary. A temporary refresh failure keeps the last confirmed rows and shows
  `The tasks could not be refreshed.` with `Retry`. If either read confirms a loss of access,
  both the grid and the panel clear their data and show the route's access-denied state. The panel is a secondary
  read, shown only once it answered the current list and query: skeleton while it reads (after a
  filter change too, without the previous query's tasks), inline error with `Retry` (alone when
  the new query failed), `All tasks have a due date.` when it has no task, `No task` when the
  list has none. A grid read stopped at 2,000 tasks says so under the grid;
  an unwindowed read stopped there says in the panel that undated tasks may be missing, instead of
  `All tasks have a due date.`.
- Rescheduling: a task of the grid dropped on another day (`itemMove`: pointer, or Space, the
  arrows and Space) and a task of the panel dropped on a day (`itemSchedule`: its drop list
  connects to the grid's days, and Space on it calls `scheduleWithKeyboard`) go through
  `ViewTaskWritesStore.updateFields` with `rescheduleChanges`: the due date alone for a dated task
  (the gateway moves the start by the same days), plus the start for an undated task whose start
  would come after the new day. The task moves at once; the toast `<key> rescheduled` /
  `Due: <long day>.` (`Due: Today, <day>.` for today, `Due: <long day> (late).` for a past day of an
  open task, `rescheduledDueText`; the mockup marks any past day late) offers `Undo`; a refusal
  puts the task back with the failure toast.
- A task's click or Enter opens its detail (`TaskDetailOpener`). A right click, the Menu key or
  Shift F10 on a task opens `cw-task-menu`: on the panel through `[cwContextMenuTriggerFor]`, on
  the grid and in the `+N others` popover (a CDK overlay, whose rows render the view's item
  template) through a capture-phase handler on the page and the CDK overlay container that opens the menu on the frame the brick
  draws, so the day menu does not open; from the popover, which the menu closes, the focus goes
  back to the day's `+N others` button. A day's `+`, `N`, the popover's `Add a task on …` and the day menu's
  `New task on that day` open Task's create dialog in the list, due that day; the day menu's
  `Go to today` shows today's month. `N` elsewhere creates in the list (`useDefaults`).
- Known gaps:
  - Both reads hold every dated task of the grid: the unwindowed one already reads the whole list
    (capped at 2,000), so the windowed read only guarantees the grid of a list over that cap. A
    "no due date" filter (G4) would let the panel read the undated tasks alone.
  - The panel comes from that capped read: in a list over 2,000 tasks it may miss undated tasks of
    the pages left out, and shows a notice instead of claiming every task has a due date. Listing
    every undated task needs a "no due date" filter on `queryListTasks` (G4: contracts, then
    task-service, then the gateway).
  - A write patches the read that shows the task; the other read shows it after the reads that
    follow the write. An `Undo` that takes a due date away hides the task from the grid at once,
    and the panel shows it once the unwindowed read answers.
  - The brick's week view and its texts are not in the mockup.
- Copy not taken word for word from the mockup:

  | Unit                                                                                                                                                                                                                                    | Reason                                                                       |
  | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
  | `spaces.calendar.previous-week`, `next-week`, `views`, `month`, `week`, `unscheduled`, `all-day`, `hour`, `more-one`, `count-one`, `count-other`, `add-on`, `close`, `week-grid`, `range`, `grabbed`, `moved`, `cancelled`, `scheduled` | The brick's own texts (its French defaults), which the mockup does not show. |
  | `spaces.calendar.undated-failed`                                                                                                                                                                                                        | The mockup draws no failed read.                                             |
  | `spaces.calendar.truncated`, `spaces.calendar.undated-truncated`                                                                                                                                                                        | The mockup has no list over the read's cap.                                  |

### Sprint report

`SprintReportDialog` (`ui/dialogs/sprint-report-dialog/`, `App.dc.html` lines 2729-2776 and
5512-5561) shows the report of the sprint it is given:

- Store: `SprintReportStore` (`state/sprint-report/`), component-scoped on the dialog. Each
  opening reads `ListsService.getSprintReport` again through `SprintReportApi`
  (`data-access/services/sprint-report-api/`), with the caller's `today` and browser time zone,
  every burndown page joined (100 days a page, 10 pages at most), bypassing the HTTP cache.
  Closing keeps the shown report for the closing animation; the next opening starts from
  skeletons. A failed read shows an inline error whose `Retry` reads again; a sprint without
  tasks shows `No task in this sprint`.
- Header: `<sprint> report` and `<start> – <end> · day n of m`, from the list until the report
  answers; the day is held within the sprint.
- Figures (`cw-stat`): `Points committed` (the opening commitment, with the tasks of the current
  scope), `Points delivered` (with their share of the delivered and remaining points),
  `Points remaining` (with the open tasks) and `Projected end`: `On track` when at most 0.5
  point would remain, else `≈ n pts` and `would remain on <end>`, from the gateway's forecast,
  or, once the sprint has closed (after its last day), what remains; without a forecast it is
  unknown until then, the last day included. A figure the gateway cannot establish shows a dash.
- `Burndown` (`cw-chart` lines): `Actual`, dashed `Ideal` and `Projection`, one category per day,
  and a `Today` marker while the caller's day is in the sprint.
- `Velocity` (`cw-chart` grouped bars): the earlier sprints the gateway returns (four at most),
  then this one, named `S13` (the mockup's `Sprint ` to `S`, made unique), gray committed and
  jade delivered, this sprint's delivered bar in violet (`chart-1` through `barColor`), with the average delivered by the earlier sprints that have history.
- `Delivered` and `To carry over`: the counts, the first six tasks with their points and
  `+ n others`; a task closes the report and opens its detail (`TaskDetailOpener`).
- `cw-dialog` `xl` (the mockup's `max-w-4xl`), scrollable, filling the screen under 768 px. The
  figures take four columns from 1024 px, two below; `Velocity` sits beside the summary from
  1024 px (`1fr` and `1.3fr`) and above it below, as in the mockup.
- Known gap: the `done / committed` line under each velocity bar is in the tooltip and the
  chart's data table only.

## Space statuses dialog

`SpaceStatusesDialog` (`ui/dialogs/space-statuses-dialog/`, `App.dc.html` lines 3302-3317 and
8587-8608) provides `SpaceStatusesStore` (`state/space-statuses/`, component-scoped), which writes
through `SpaceStatusesApi` (`data-access/services/space-statuses-api/`, `updateSpace` with the
`statuses` member only and `If-Match`).

- The ten statuses in workflow order under their category headings: icon, name field (the default
  label as placeholder, 24 characters at most once trimmed; empty puts back the default), hint
  (from 640 px) and a switch `Stop using …` / `Use …`. `To do` and `Done` stay used
  (`… (required)`, disabled). The text counts the statuses used out of 10. Every control is
  disabled without `SpaceDetails.canEdit`; skeleton rows show while `space` is null.
- A switch and `Reset to defaults` (`statuses: null`) write at once; a name is written when its
  field changes (blur or Enter), not on every keystroke as in the mockup. An unchanged value sends
  nothing. Each change shows at once; the writes run one after the other, each from the version the
  previous one recorded, and an accepted change is sent even once the dialog or the page is
  destroyed. A refusal (a 4xx with a problem code) takes back its own change only, with the failure
  toast (one shown at a time). Without an answer (network, timeout, 5xx) the space is read again
  (`getSpace`) before the next change: the change counts as saved when that read holds it, else it
  is taken back with the failure toast, and the next changes are sent from the version read; when
  that read fails too, the change is taken back with `The change could not be confirmed…`. A field
  or switch whose change ends unsaved shows the recorded value again. `Done` closes the dialog;
  writes in flight go on.
- Once the last write ends, `ListPageStore.space.reload()` (once more after a read in flight) and
  `SpacesNavigationStore.refresh()` read the space again, even after the dialog is destroyed, so
  the status words, the hidden groups and the version `Edit the space` sends follow. A list page
  opened on the same space before the last write ends reads the space on its own and may show the
  previous statuses until it reads again. A newer read of the space replaces the statuses only while no change is pending.
- Copy not taken from the mockup: `spaces.statuses.save-failed` and `spaces.statuses.save-unknown`
  (the mockup draws no refused or unanswered write).
- Known gaps: `space.updated.v1` is not relayed by the realtime gateway, so another tab sees the
  change only after it reads the space again; a write refused with `412` (the space changed
  elsewhere) is taken back and the reads that follow bring the newer version. The dialog is
  `size="md"` (the mockup's `max-w-lg`).

## Public entry points

| Entry point                | Consumers                                                        |
| -------------------------- | ---------------------------------------------------------------- |
| `spaces.routes`            | workspace                                                        |
| `providers`                | workspace                                                        |
| `ports/list-directory`     | search, task, home, my-tasks, dashboards, goals, trash, archives |
| `ports/space-directory`    | docs, goals, archives                                            |
| `ports/navigation-refresh` | trash, archives, onboarding                                      |
| `utils/space-look`         | onboarding                                                       |
| `utils/file-download`      | onboarding                                                       |

`providers` publishes, for the `/:org` route that loads the shell:

- `provideSpacesNavigation()`: the workspace's `SpacesNavigationStore`, `LIST_DIRECTORY`,
  `SPACE_DIRECTORY` and `NAVIGATION_REFRESH`. It reads nothing by itself: each read starts once a
  rendered consumer asks for it (`SpacesNavigationStore.request`), so the settings shell, whose
  rail shows the favorite spaces, reads only the spaces and the favorites;
- `withSpacesRailItem()` (`railNavigation`, order 30, in both shells): `Spaces`, which opens the
  last list or space overview shown in the tab (else the first space) and is current on a spaces
  screen;
- `withFavoriteSpacesRail(options?)` (`railNavigation`, order 90, after every application item, as
  `App.dc.html` lines 37-53 draw it): on desktop, a separator and one button per favorite space,
  current on its overview, whose context menu is the space menu. `{ variant: 'settings' }` in the
  settings shell keeps only `Open the overview` and `Remove from favorite spaces` in that menu, as
  `Compte.dc.html` lines 759-767 draw it, since no sidebar hosts the space dialogs there;
- `withSpacesSidebar()` (`sidebar`, order 0): `Favorites`, `Spaces`, the suggestions and the
  host of the navigation's dialogs;
- `withSprintProgress()` (`sidebarFooter`, order 0): the current sprint's progress;
- `withSidebarFooterLinks()` (`sidebarFooter`, order 50): `Trash` and `Archives` with
  their counts, linking to `/:org/trash` and `/:org/archives`.

`ports/list-directory` publishes `LIST_DIRECTORY` (`ListDirectoryPort`: `lists`, a signal of
`ListDirectoryEntry` — id, name, space id and name, Bold icon and tone class — in sidebar order),
computed from the navigation's reads, for the command palette's `Lists`, the task detail's
`Move to…` and the list names of the step 6 pages (Home, My tasks, Dashboards, Goals, Trash,
Archives). It holds no archived list. Its first injection starts the spaces and their overviews,
so a consumer that may stay hidden (the closed palette) takes it only when it shows.

`ports/space-directory` publishes `SPACE_DIRECTORY` (`SpaceDirectoryPort`: `spaces`, a signal of
`SpaceDirectoryEntry` — id, name, Bold icon or null for the initial, tone class and `callerRole`,
the caller's role on the space itself (`edit`, `comment`, `view`, or null when only some of its
lists are shared with the caller) — in sidebar order), computed from the navigation's spaces read
(which its first injection starts),
for the documents' space names and `New document`, the space of an archived list and the goals a
member may create. An absent gateway role reads as `edit`, an unknown one as `view`. Its
`currentSpaceId` (optional in the port) is the space of the last spaces address the rail item
remembered (`lastSpacesUrl`): the overview's space, or the space whose overview holds the list
(null until the overviews hold it); `currentListId` (optional too) is the list of that address
when it is a list, so a consumer can read the list's space itself; an organization switch clears
both.

`ports/navigation-refresh` publishes `NAVIGATION_REFRESH` (`NavigationRefreshPort`): `refresh()`
reads the spaces (the overviews follow them), the favorites and the trash and archive counts
again, after another feature's write that may bring a list or a space back (a restore, an
unarchived list); `refreshCounts()` reads only the trash and archive counts of the sidebar footer
again (a purge, an emptied trash, an unarchived task). Both only schedule reads: a read in flight,
even the first one, is followed by one more; a read no consumer asked for stays idle.
Onboarding's assistant calls `refresh()` once the first space is provisioned, so the sidebar shows
it before the assistant opens its first list.

`utils/space-look` publishes `prefixFromName(name)`, the key prefix proposed for a space name (its
first three unaccented letters in capitals, completed with `X`, empty for a blank name), and
`lookColorChoices()`, the thirteen colors of `LOOK_COLORS` in the mockup's order as
`LookColorChoice` (value, name under the `spaces.look.*` ids, literal swatch class), with the
`LookColor` type. The space dialog and the look picker use them too. Onboarding's assistant
proposes the same prefix for the first space, draws the same swatches without `gris` and names the
colors with the same words.

`utils/file-download` publishes `saveTextFile(document, fileName, content, type?)`, which hands a
text file to the browser's download through a temporary object URL (false when the browser has no
`URL.createObjectURL`). The list export uses it, and Onboarding saves an import's report with it.

## Dependencies

- Account's `ports/account-preferences`: the List view's row density and the Board cards'
  (`injectListDensity`), and the week start (`injectCalendarFirstDay`: Sunday, Monday or
  Saturday): the Calendar view's grid (`cw-calendar-view` `weekStartsOn`) and the due window it
  reads start on it (`calendarWindow` computes a week from any day, 0 to 6), and the date pickers
  of the list dialog (sprint start and end) and of the form view preview (Intake's `weekStartsOn`
  input) start their weeks on it. The Timesheet and Workload weeks stay Monday-first:
  their reads take the Monday of the window (`ReportWeekStart`). Core's `MotionService` tells
  the list rows and the view writes whether motion is reduced (device or account). The dates of
  the views keep their own formats for now: the 29 `formatDate`, `DatePipe` and
  `Intl.DateTimeFormat` call sites of this feature are not converted to the account's format.
- `@cadenway/api-client` through `data-access/`: `SpacesService` (`listSpaces`, `getSpace`,
  `createSpace`, `updateSpace`, `deleteSpace`, `getSpaceOverview`, `listSpaceMilestones`,
  `listFavorites`, `createFavorite`, `deleteFavorite`), `ListsService` (`getList`, `createList`,
  `getListCounts`, `updateList`, `duplicateList`, `exportListTasks`, `deleteList`, `listListDependencies`,
  `listSavedViews`, `createSavedView`, `updateSavedView`, `duplicateSavedView`, `deleteSavedView`),
  `ArchivesService` (`archiveList`, `unarchiveList`, `listArchivedLists` and `listArchivedTasks`
  for the footer count), `TrashService.listTrash` (the footer count),
  `AccessService.listListGrants`, and for the `Share` dialog (`ListAccessApi`) `setListGrant`,
  `removeListGrant`, `ListsService.getList` and `updateList` (`organizationAccess`),
  `SpacesService.getSpace` and `MembersService.listMembers`,
  `MembersService.listMembers`, `TasksService` (`listLabels`, `executeBulkTaskAction`,
  `listSubtasks`, `updateTask` with `If-Match` for the task views' single-field writes) and
  `TaskQueriesService` (`queryListTasks` for the rows, the flat reads with an optional
  `dueFrom`/`dueTo` window and the milestone count, `countTaskGroups` for the groups). Every rows
  read bypasses the HTTP cache. `duplicateList`, `duplicateSavedView` and `exportListTasks` send the
  build's locale (`LocaleService.current`) as `language`: the copy suffix and the CSV headers and
  labels follow it.
- Task (`@features/task`): `TaskSummary`, `TaskStatusChangesStore`, `TaskActionsApi` and the
  `TaskBulk*` models (the rows' writes), the status words, hints and categories,
  `TaskCreate`, `TaskDetailOpener` (`open`, `closed`, `changed`), `cw-task-title-cell`,
  `cw-task-due-date`, `cw-task-label-chips`, `cw-task-cancel-dialog`, `cw-task-menu` with its
  `TaskMoveTarget` (`Move to` of the menu and of the selection bar), `personOf` and the status
  rules.
- `@core/routing` (`AppLinkService`): the copied list and task addresses and the public form link
  carry the current locale segment (`<origin>/<locale>/<slug>/l/<listId>`).
- `@core/locale` (`LocaleService.current`): the build's locale `SpacesApi.createSpace` sends as
  `language`.
- `@core/api` (problem readers), `@core/realtime` (`watch({ kind: 'list' })`), `@shared/layout-slot`
  (`SlotFeature`, `SHELL_SIDEBAR`) and `@shared/route-errors`.
- Errors' `.` entry: the `RouteErrorData` type of the `list` route's `data`.
- Workspace's `ports/workspace-context` (the signed-in member, `Me` in the assignee filter, and
  the role that enables `Automations`).
- Organization's `ports/plan-seats` (`PLAN_SEATS`, injected as optional by the sidebar): the plan
  and free seats of `Invite your team`, from the shell's one subscription read, null for the
  roles other than owner.
- Organization's `colleague-status` (`ColleagueStatusStore` and its models; the directory adapter
  maps each member to `MemberStatusRead`) and Account's `ui/components/status-message-label`: the
  status messages of the share dialog's people; `@core/realtime`'s `reconnected` for its
  directory.
- `@cadenway/ui` (`alert-dialog`, `app-rail`, `avatar`, `breadcrumb`, `button`, `checkbox`,
  `context-menu`, `data-table`, `date-picker`, `dialog`, `empty`, `priority-icon`, `inline-edit`,
  `input`, `menu`, `popover`, `progress`, `radio-group`, `sidebar`, `skeleton`, `status-icon`,
  `switch`, `tabs`, `textarea`, `toast`, `toggle-group`, `toolbar`) and `@cadenway/icons`.

## Invariants

- Spaces, lists, sprints and saved views share the same appearance icon catalogue and labelled,
  keyboard-selectable options. The 32 px options wrap with the same 8 px gap as the color swatches.
  Choosing the first option keeps the resource's default icon. On read, values outside the catalogue
  fall back to that default.
- The view tabs (`ViewTabs`) stay on one row at every width: the row of tabs, saved views, the
  applied view's options and `View` scrolls sideways when it does not fit (a phone, a 1024 px
  window with the sidebar open) instead of wrapping (the mockup wraps it below 768 px) or letting
  `View` overlap the last tabs; it has no scrollbar below 768 px and the thin one of the tokens
  from 768 px, and scrolls the active tab into view whenever it changes. The tab list keeps the
  `cw-tabs` brick's roles, roving focus and arrow keys.
- Stores and scopes:
  - `SpacesNavigationStore`, route-scoped on `/:org` (`provideSpacesNavigation()`): the spaces,
    one overview per space read at most four at a time, each page given 10 s (a failed one
    offers Retry), the favorites and the open spaces. Each read starts only once a rendered
    consumer asks for it with `request` (the overviews start the spaces): the sidebar asks for
    the spaces, their overviews and the favorites, the sprint progress for the overviews, the
    footer links for the trash and archive counts, the favorite spaces rail for the spaces and
    the favorites, the `Spaces` rail item for the spaces, the list and overview pages for the
    spaces and the favorites, `ViewTaskWritesStore` and `SpaceOverviewStore` for the overviews.
    A request is never withdrawn, and each read's params follow only its own flag, so a later
    request never reads the others again. Keyed on the committed organization id: a
    switch closes every space and
    reads again. A task created from this tab (`TaskCreate.created`) reads the overview of its
    list's space again, one creation after the other, each page given 10 s; a failed read, an
    unknown space or a full read in flight makes every overview be read again after it.
    Favorites change optimistically and a refusal restores the previous list. The
    current sprint is the first sprint, in sidebar order, whose dates hold the caller's today.
    It also holds the trash and archive counts (one item read each, for their
    `total`), the last spaces address of the tab, and the open dialog (`dialog`, opened with
    `openDialog` by the rail, the sidebar, the overview and the list page, rendered by the
    sidebar). Its writes: `updateSpace`, `deleteSpace`, `updateList` and `archiveList` change the
    sidebar at once and restore it when refused (`updateSpace` and `updateList` send the shown
    version as `If-Match`); `createSpace` (`409 space.prefix-taken` reported to the dialog; it
    sends the build's locale as `language`, `en` or `fr` under `/fr/` (contracts 0.61.0), which
    names the first list "First list" in English; this ships only once the gateway that forwards
    `language` unchanged, Cadenway/cadenway-api-gateway#78, is deployed) and
    `createList` each keep one idempotency key per organization and draft (and space, for a list),
    reused by a retry and renewed when the dialog closes or the organization changes, and read the
    sidebar again and open the new space; `unarchiveList` and `removeList` serve the undos. The recorded lists and
    spaces are emitted by `listEdited` and `spaceEdited`, which `ListPageStore.followListEdits` /
    `followSpaceEdits` and the overview page follow.
  - `ListPageStore`, route-scoped on `l/:listId`: the list (primary read) and its space, counts,
    milestone count, members, labels and saved views (secondary reads), the header's and the
    selection bar's writes. The header's member names and the member directory
    (`organizationMembers`) share the directory's first page while both read it
    (`ListsApi.listMembers` and `organizationMembers`), so a list page opens with one request:
    the header asks for it together with the list's grants, not once they answer.
    The shared page is bound to the organization id and `OrganizationPin` revision it was asked
    in; `organizationMembers` requests no further page once the context changed and rejects with
    `OrganizationSwitchPendingError`. It watches the list's realtime room while the page lives and
    refreshes the counts 300 ms after a notice, once per window, so a steady flow cannot hold them
    back; since the socket hands every notice to every watch, it ignores a notice naming another
    list or space and the comment and Git link notices, while a task update or status change
    (`{ taskId, changed }`) and `list.tasks-changed.v1` naming this list (a task joined or left it)
    count. A task created in the list from this tab (`TaskCreate.created`) refreshes the counts at
    once; its echoed notice reads them once more.
  - `ListViewStore`, route-scoped on `l/:listId`: filters, sort, grouping, subtask display, search,
    `Milestones` and the applied saved view. It exposes `taskQuery` (the `queryListTasks` body
    without cursor and limit) and `groupQuery` (the `countTaskGroups` parameters, null when not
    grouped) for the rows. A saved view applies over the standard tab, which gets its configuration
    back when the view is left; the search, `Milestones` and the subtask display stay local and never
    make a saved view `Modified`. Another list starts over from the default configuration.
    It holds the routed layout, which the list page publishes from its child route
    (`showLayout`, which forgets the rows' summary when the layout changes), and the tools that
    layout shows (`tools`, `LAYOUT_TOOLS`). The presentation (`setPresentation`) is saved with a
    view, but only the shown layout's part counts (`presentationFor`): hidden board columns on
    the board, hidden sheet columns and the sheet sort on the sheet make a standard tab savable
    and an applied view `Modified`, and are the only part written (a `Save` leaves the other
    layouts' stored members untouched). Presentation values a newer client stored (unknown
    statuses, columns or sorts) are kept beside the view (`SavedView.unknownPresentation`) and
    merged back on `Save`, so this client never erases them. The `Undo` of a deletion creates the
    view again with everything it stored (`ListsApi.restoreSavedView`): the whole presentation,
    every layout's members, known and unknown.
    The export follows the sheet sort on the sheet (`sheetExportSort`, the custom field's
    first while the list has it). The sheet publishes the list's custom fields
    (`followCustomFields`); until then (`customFields` null) every stored field id counts.
    The shown view publishes its rows' summary to it (`followRows`, until the view is destroyed),
    so the list page's tools read `rows`: the tasks shown with the filters and whether the tasks
    read have subtasks.
  - `ListRowsStore`, route-scoped on `list`: the rows of the `List` view. Grouping is a filter:
    the primary read takes `countTaskGroups`, then cursor pages of each group in the gateway's
    order, until 50 tasks of open groups are read; `loadMore` reads the next page when the table
    nears its end. When the grouped field is filtered, only selected group values are shown and
    each group is read with its value as a server-side filter. A task assigned to several people
    appears only in the selected assignee groups; `me` resolves to the signed-in user. A folded group (`Cancelled` by default when
    grouping by status) prefetches its first page, and reads on when opened.
    Hidden status groups do not consume the initial loading target or pagination reads. When no
    renderable rows remain, the store reads visible groups until a row is available or every
    visible group is exhausted; a failed continuation offers Retry instead of an empty state.
    Another query reads again and keeps the rows until the answer (superseded reads are aborted);
    another list or organization (`WORKSPACE_CONTEXT`) empties them at once and drops late answers.
    Its `summary` sums the groups' counts (unknown while a count is, and when grouped by
    assignee, where a task counts in several groups) and tells whether a task read has subtasks or
    is one. A first primary read fails to the route's error boundary; a failed background refresh, next
    page or subtask read offers `Retry` in place. A row is filed under the task's settled status, so it joins its new
    group 460 ms after the last click (`STATUS_SETTLE_MS`), or immediately with reduced motion,
    while the icon and word change at once. The row retains focus when it moves. Grouping by
    assignee uses the gateway's order for each group, including a task with several assignees.
    Subtasks are read under visible opened parents (`listSubtasks`, four reads at a time), two
    levels deep; closed and folded parents are pruned and stale answers are ignored. `unfolded` opens every parent and a mode change
    forgets the parents opened by hand; `apart` reads `level: all` and shows the parent's key.
    Subtask creation is offered only when loaded ancestry proves the depth limit is not reached.
    It watches the list's realtime room and reads again in place 1 s after the first notice of a
    window, once per window (`list.tasks-changed.v1` included: a task created, archived,
    unarchived, trashed, restored or moved out); the status store keeps pending and in-flight
    changes over what it reads. A
    task created in the list (`TaskCreate.created`), a completed local status write, a bulk action
    a task detail that closes over the view or gives way to another (`TaskDetailOpener.closed`)
    and a task its `Undo` restored (`TaskDetailOpener.changed`; the detail's writes would
    otherwise reach the rows only through realtime) read the rows again,
    through the same 1 s refresh window.
  - `ListTasksStore`, route-scoped on the calendar, Gantt and sheet views once their packages
    provide it: the tasks of the list with the view's `taskQuery` and an optional due window, read
    page after page to the last one and stopping at 2,000 tasks (`truncated`). A superseded read
    is aborted; another list or organization empties the tasks at once and drops late answers; a
    failed first read fails to the route's error boundary. The same realtime window as the rows
    (1 s; for a read of more than three pages 1 s more per three pages, and 5 s for a truncated
    one or from fifteen pages), a completed status write, `TaskDetailOpener.closed` and `changed`
    read again; a task created in the list reads at once. Its `summary` feeds
    `ListViewStore.followRows`, with an unknown count while a due window applies. A view that
    shows subtasks under their parent (the Gantt) follows its unfolded parents with
    `followSubtasks` (`withSubtaskReads`): `subtasks` holds them unfiltered, with the view's writes
    applied, read again with each refresh of the same query, dropped with the list or
    organization; `taskOf` finds them for the writes.
  - `ViewTaskWritesStore`, page-scoped on each task view's page (`ListViewPage` today), over its
    reader store (`VIEW_TASK_WRITER`): what follows for the row menu and the selection bar.
  - `TaskStatusChangesStore` (Task), route-scoped on `list` and on the board, calendar, gantt,
    workload and sheet views, so pending changes die with the view.
  - `BoardViewStore`, `CalendarViewStore`, `GanttViewStore`, `WorkloadViewStore`,
    `SheetViewStore`, `FormViewStore`, `ActivityViewStore` and `TimesheetViewStore`, each
    route-scoped on its view through its `<VIEW>_VIEW_PROVIDERS` (each described in its view's
    section).
  - `SpaceOverviewStore`, page-scoped on `SpaceOverviewPage`. Its lists come from the sidebar's
    overview of the same space, shown at once even while the sidebar reads again, and follow it
    once it changes. The page reads on its own only when the sidebar has no value for the space,
    without waiting for the sidebar; it then ignores a sidebar value from a read begun before its
    own (`SpacesNavigationStore.overviewOrder`), lends its read to a sidebar that holds no
    overview yet (`shareOverviewRead`: the sidebar's next read of the space takes its answer
    instead of reading it again, waiting no longer than its own page timeout of 10 s and never
    past its cancellation, and reads it itself if the lent read fails or stalls; on a full load the
    page lends before the navigation follows its first organization, and only a later switch
    forgets what was lent or offered), gives its result to the sidebar
    (`offerOverview`, which a sidebar read begun earlier never replaces), and takes a newer
    sidebar value received during its read when that read ends, even if its own failed, so both
    converge on the newest counts.
- Route errors: the gateway answers `404 space.not-found` or `list.not-found` for a deleted
  resource and for a private one the caller does not see alike, and the access request never
  reveals which; that answer renders `Access denied` with `Request access`. Any other `404` or
  a `400` (malformed id) is not found; anything else is unavailable with its status and reference.
- The sidebar's counts come from `getSpaceOverview`, one call per space, which the contract
  designates for the sidebar; `getListCounts` serves the list header.
- Shell contributions and pages take link slugs from the committed `WORKSPACE_CONTEXT`.
- The list page claims the shell's sidebar toggle (`claimToggle`) and renders it in its breadcrumb
  row while the sidebar is collapsed.
- The dismissed suggestions are kept in browser storage under `cadenway-tips`, as in the mockup.
  `Invite your team` shows only while the plan has free seats.
- Context menus (right click, Menu key, Shift F10, long press; `[cwContextMenuTriggerFor]`, the
  innermost wins): a list (and a favorite list) offers `Open`, `New task`,
  `Edit the list` / `Edit the sprint`, the favorite toggle, `Copy the link` and
  `Archive` (with `Undo`); a space (in the sidebar and the rail) `Overview`,
  `Edit the space`, the favorite spaces toggle, `New list`, `New sprint`, fold or
  unfold, `Delete the space` (its typed name first; the confirmation closes once the space is
  deleted, and a refusal leaves it open with its toast, `closeOnConfirm` off); a favorite saved
  view `Open`; the
  sidebar background `New space`, `Expand all spaces` and `Collapse all spaces`. Rights: list items need `canEdit`, space edits `SpaceDetails.canEdit`, the deletion
  and the confidentiality `canManage`.
- Dialog outcomes: `Space created` opens its first list; `Space updated`, `List updated` and `Sprint updated` offer `Undo`, which writes the previous values back from the recorded version (a refusal shows the
  failure toast); a created list or sprint opens. `New sprint` proposes `Sprint N+1`, the day after the end
  of the space's last sprint (else today), 14 days, the lightning and `Amethyst`.
- List page undos: `List archived` brings it back (`unarchiveList`) and opens it; `List duplicated` deletes the copy; `View deleted` creates the view again at its place (with a new
  id) and applies it again when it was applied.
- Deleting a list asks for its typed name (`cw-alert-dialog` with `confirmText`), then opens the
  home screen; archiving opens the space overview. The export downloads the gateway's CSV with the
  view's filters, sort and level.
- `Create a task` (`ViewTools.taskCreated`), each group's trailing `Add a task` row (with the group's status,
  priority or assignee, nobody for `Unassigned`), the empty state's `Add a task`, the
  list menu's `New task` and `N` (`TaskCreate.useDefaults`) open the create dialog in the
  open list.
- A row: a click on the name, Enter or the `Open <KEY>` button opens the task's detail over the view
  (Task's `TaskDetailOpener`, `?task=<KEY>` merged into the address, the row as the header's
  preview; `App.dc.html` line 695); a milestone of the overview opens it the same way. The table's
  `rowContextMenu` opens on right click, the Menu key, Shift F10 or a long press, including on
  cell padding (`App.dc.html` line 659). It acts on the task, or on the selection when the row belongs to
  a selection of several tasks: `Open`, `Status` (by category, with hints; `Cancelled` asks one
  reason for the tasks not cancelled already), `Priority`, `Assign` (ticked when every task
  has the person, picking them again removes them), `Move to`, `Remind me tomorrow morning`
  (9 h tomorrow, `setTaskReminder`), `Duplicate`, `Copy the link` (`/<slug>/t/<KEY>`),
  `Copy the identifier` and `Delete` (confirmed). `App.dc.html` draws that button as `…` labelled
  `Actions sur <KEY>`, yet it opens the task: it shows the open icon of the sheet's `Open <KEY>`
  (`phosphorArrowSquareOutBold`, line 1070) so that it does not promise a menu. It and the add-subtask button show on
  row hover or focus. The add-subtask button (`Add a subtask to <key>`, offered while the depth
  and the 25-subtask limits allow) opens the task's detail on its `Subtasks` tab with the
  new-subtask field focused (`TaskDetailOpener.open(key, preview, { tab: 'subtasks' })`,
  `App.dc.html` lines 6291-6294). A right click elsewhere in the view opens the list menu: `New task`,
  `Group by`, `Sort by`, `Select all`, `Export as CSV` and `Edit the list` (`Edit the sprint` for a sprint, `App.dc.html` line 7310), which opens the list
  dialog through `SpacesNavigationStore.openDialog`. `Name` sorts by name,
  ascending then descending. The row's icon animates from its previous status.
  Grouped lists indent task names under their headings, with additional indentation for each
  level of subtasks. Selection checkboxes stay aligned in their own column.
- `ListViewPage` holds the table's selection. Each group header shows a checkbox alongside its
  fold control. It selects or clears the matching tasks in that group and preserves the other
  groups' selections. A partial selection shows the mixed state. Selecting a group reads its
  remaining pages with the active filters before applying the selection, including when the group
  is folded. Nested child rows follow their individual checkboxes and join group selection when
  the view shows subtasks separately. Empty groups have a disabled checkbox. Escape cancels a
  pending selection and its page request, even when no task is checked yet. A refresh waits for
  an active group selection and reads previously complete groups to the end so that an inserted
  row cannot displace a selected task beyond the loaded pages. Changing the query clears its selection.
- The row menu (`cw-task-menu`) and the selection bar
  write through `ViewTaskWritesStore` and `ListRowsStore.act` (`withViewTaskWrites`), which sends
  Task's `TaskActionsApi.bulk`: chunks
  of 50 `executeBulkTaskAction` calls one after the other, each with an idempotency key reused for
  one retry after an uncertain response; each send and retry checks the starting organization and
  the store's lifetime, and the remaining tasks are reported as not sent when either changes.
  Writes are serialized per task: an action waits for the earlier actions of its tasks, then sends
  each task at its newest known version (the last read, or the version the gateway returned to an
  earlier action), so a second action never fails on a version the first one superseded; a waiting
  status change gives way to a newer status change of the same task, which alone is sent. The
  rows change at once (`_patches`, one patch per action and task, merged in order; a confirmed
  patch applies until a read reaches the version the gateway returned, one without a returned
  version, such as a deletion, until the next read begun after it; for a subtask written while
  its parent's subtask read showed it, the patch records that parent and only a read of its
  subtasks counts, never a read of the view's tasks, which does not contain it, whether the
  subtasks are shown at the time or not, and the writes settle as soon as it loads, a `Retry`
  included): the icon, the word or the
  people at once, the group 460 ms after the task's last action, a moved or deleted row leaves at
  once; `Mark done` and a move empty the selection at once. A refused or unsent task loses only
  that action's patch; a refused chunk stays selected and a second toast counts it; a task without
  a certain outcome is settled as described below, and the warning
  (`The outcome is unknown. The tasks are being refreshed.`) shows once it stays unknown. Each
  applied action reads the list's
  counts again (`ListPageStore.refreshCounts`) and shows a toast whose `Undo` writes back the
  values confirmed before the action (statuses with their reasons and the cancellation notes
  recorded by the view, priorities, assignees, lists) or restores the trash entries of a deletion
  (`restoreTrashEntry`, four at a time, like the reminders). An `Undo` is bound to the version its
  action left each task at (`ListActOutcome.after`): a task known to have changed since, through
  this view or a read, is skipped and a warning names it (`CAD-482 changed since`), and the others
  are sent at that version, so a change not read yet makes the gateway refuse them; an `Undo`
  reports tasks not sent, uncertain or refused like the action and reads the rows again after a
  refusal. Leaving the view
  dismisses its `Undo` toasts, as `TaskStatusChangesStore` does for the status toasts. A copy's
  toast offers `Open`. A single-field write (`update`: dates, estimate, name, custom fields) is
  serialized with the actions and sent with `updateTask` and `If-Match`; the name and the dates
  show at once (without a start in the write, a new due date moves the start by the same days and
  a removed due date removes it, as the task service does), the estimate and custom fields once
  read, since task summaries do not carry them. A refusal that may come from a version the view
  has not read (a `412` of a single-field write, any refused chunk of a bulk action, whose answer
  gives no reason) reads the tasks again; a refused single-field write shows
  `The task could not be changed`.
- Invariants of the write engine (`withViewTaskWrites`) for a task without a certain outcome (no
  answer, a timeout, a `5xx`, or a refused idempotent retry of `TaskActionsApi.bulk`):
  - Nothing reads the view while the request may still commit, and a read of the view never
    settles it: the task keeps its patch, still pending, so a read that answers meanwhile (a
    realtime notice, a reload) never shows the old values over it, and a read that does not
    contain the task (a subtask, a task past the first page) cannot release it.
  - The task holds its next writes: they stay queued behind it, with their patches shown, until
    its outcome is settled. Elapsed time alone never releases it; leaving the view or changing
    its scope does.
  - A single-field write (`update`, `If-Match`) and a bulk `status`, `priority`, `assign`,
    `unassign` or `move` are sent again unchanged, at the same version, after 1 s, 2 s and 4 s
    (`RESEND_DELAYS_MS`); each sets a target state at a version, so a request that committed
    meanwhile makes the resend refused instead of applying it twice. A success settles it as
    applied. A refusal reads the task back (`ListTasksApi.readBack`, `getTask` without the cache).
    Only a read at a version past the one sent is conclusive, since the original request, checked
    against that version, can no longer commit: applied when the task holds what the write sets
    (for a cancellation with a note, that note too), refused otherwise (the error toast, the patch
    removed, no note recorded for `Undo`). A `408`, any other refusal, no answer or a read at the
    version sent leave it uncertain, and the resends go on.
  - A bulk `trash` and `duplicate` are never sent again from the view: the gateway's bulk action
    takes an `Idempotency-Key` that replays a recorded answer for 24 hours, but
    `TaskActionsApi.bulk` (owned by Task) draws a key per chunk and keeps it for its own single
    retry, so a send from the view would carry a new key and could copy a task twice.
  - A copy without a certain outcome never holds its source, which it does not change: the source
    is released at once, the warning shows, and the view is read once 2 s later so a created copy
    shows.
  - What stays uncertain once the resends are spent is reported in `unknown` and warns. From 2 s
    later (`RECONCILE_DELAY_MS`, doubling up to 30 s) each such task is read back on its own
    until a read settles it, and only then do its patch and its hold go. Each task settles as its
    own read answers; a read unanswered after 10 s (`READ_BACK_TIMEOUT_MS`) is aborted and counts
    as failed, and leaving the view or changing its scope aborts the reads in flight: a `versioned` write
    (above) by any read of the task, applied when it is past the version sent and holds the
    written values; a deletion once the task reads in the trash (`404 task.trashed`, applied) or
    past the version sent (the deletion can no longer commit), or once a read after the 30 s
    wait still finds it at the version sent (the deletion never reached the server, or the view's
    next read shows it).
  - A read back past the version the view knows is applied in full: its values show over the
    view's older read until the view reaches that version, its cancellation note is recorded for
    `Undo`, and the task's next write is decided on, snapshotted for `Undo` and sent at that
    state, never at the read's version over the view's older values.
  - A `versioned` task released by a read still at the version sent is read again 10 s and 30 s
    after its release (`FOLLOW_UP_READS_MS`), without holding its writes, until the view or its
    scope changes: a read past that version is applied in full, and the view is read again.
  - A write that only a read back of its task settled is applied without an `Undo`: a matching
    value at a later version does not prove this request wrote it, so the task is absent from
    the outcome's `before` and `after`, and the toast offers no `Undo`. An `Undo` is offered only
    for tasks whose version comes from the write's own successful answer.
  - A released task's next write is sent at the version of the state it shows (the view's read, a
    write's answer or a read back applied in full). Every write carries that version, so an
    original request committing after the release makes the next write refused (`412`), which
    reads the tasks again, instead of overwriting what the original wrote.
- The table declares gateway groups in order, omitting hidden and empty groups except the five default empty status groups in an unfiltered view. Filtered empty results show the empty state. `nearEnd` requests further pages with a threshold accounting for unread group lines. Under 768 px the grid keeps selection, name and due date.

## Organization pin

`listSpaces`, `getSpaceOverview`, favorites, `getListCounts`, saved views, `listLabels`,
`listMembers` and `listListGrants` carry `If-Organization-Match` since contracts 0.42.0 (B20): the
gateway checks them and `ORGANIZATION_PIN_OPERATIONS` lists them.

## Known gaps

- Task summaries (`queryListTasks`) carry no cancellation note: the `Undo` of a change from
  `Cancelled` puts back the note only when this view recorded it (a cancellation made here);
  otherwise it restores the reason without a note.
- Row writes and the status icon's writes (`TaskStatusChangesStore`) are serialized separately;
  each reads the other's confirmed version only once it is read or settled.
- A write released by a read at the version sent whose original request commits after the last
  follow-up read (30 s) shows its old values until a realtime notice or the view's next read
  reconciles it; the next write on the task is refused (`412`) and reads it again.
- An uncertain deletion that commits after its bounded read schedule, and an uncertain copy that
  commits after its single delayed read of the view, show on the view's next read or realtime
  notice: the gateway has no operation-status endpoint to ask about a lost request.

- A private space shows its lock right after its name (`cwSidebarSpaceBadge`, `role="img"`
  named `Private space`, part of the space's accessible name). The lists and favorite lists of
  the sidebar tint their icon with their color (`cwSidebarItem` `color`); a favorite saved view
  keeps the default tone. A favorite saved view shows the funnel:
  `Favorite` carries no icon. A current list shows the Fill weight of its icon; a current favorite
  saved view keeps the Bold funnel (`activeIcon` null), as the mockup does (`App.dc.html` line 8295).
- A favorite saved view's menu holds `Open` only: renaming, duplicating and deleting a view
  live on its list page.
- The Git section of `Automations` stays hidden until B6 is decided. The Slack and
  Figma suggestions need integrations no service provides.
- The tabs show every released layout: the mockup's views added per list (`Added` / `Add`,
  `App.dc.html` lines 6187, 8792-8795) have no list setting in the contract (G12) and are not
  kept.
- `View deleted` restores the saved configuration, not unsaved changes of the applied view.
- The trash and archives screens are not built: the footer rows link to their future addresses.
- The plan names of `Invite your team` are spaces units (`spaces.tips.plan-*`): Organization
  publishes `planName` to Workspace only.
- Realtime notices without a list or space id cannot be attributed to the open list and do not
  refresh its counts; the notice contract needs to include that context.
- The sheet edits on a click, Enter or F2 (`editOn="click"`), as the mockup's hint says; Enter on
  the name edits it, and the task opens from the name's open button, reached with Tab from the
  name cell, or from `Open` in the task menu (Shift + F10).
- The filter dialog counts the visible tasks (`n of m tasks`, `ViewTools.visibleCount`), hides
  `Subtasks: …` without subtasks (`hasSubtasks`) and offers the signed-in member once as `Me`
  (`userId`). The mockup's `listHasKids` looks at every task of the list; `hasSubtasks` looks at the
  tasks read (shown while unknown), and the count stays blank when grouped by assignee.
- The row's status icon and name open the task. Assignees, priority, due date and labels are display
  only in the cells; the row menu changes them. A row can create a subtask with its parent key.
- The row menu's `Move to` and the selection bar list the lists of the sidebar's overviews
  only.
- `ListViewPage` copies the list page's CSV record count for `Export as CSV`.
- `queryListTasks` items are mapped by `list-task.adapter`, a copy of Task's `task-summary`
  adapter: a DTO adapter cannot be published across features.

## Copy not taken word for word from the mockup

| Unit                                                                                                                           | Reason                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `spaces.retry`, `spaces.sidebar.failed`, `spaces.overview.milestones-failed`, `spaces.secondary.*`, `spaces.saved.read-failed` | The mockup draws no failed read.                                           |
| `spaces.favorite.failed`, `spaces.list.*-failed`, `spaces.saved.failed`, `spaces.saved.delete-failed`, `spaces.bulk.failed`    | The mockup draws no refused write.                                         |
| `spaces.saved-view.missing`                                                                                                    | The mockup does not show a missing saved-view address.                     |
| `spaces.save-view.name-required`                                                                                               | The mockup disables the save button rather than showing an error.          |
| `spaces.list.export-failed`                                                                                                    | Taken from the mockup's `Export not possible here` title only.             |
| `spaces.labels.*`, `spaces.table.*`                                                                                            | The bricks' own default texts, which the mockup does not show as copy.     |
| `spaces.rows.more-failed`, `spaces.rows.subtasks-failed`                                                                       | The mockup draws no failed read.                                           |
| `spaces.bulk.partial*`                                                                                                         | The mockup draws no refused chunk of a bulk action.                        |
| `spaces.rows.remind-failed`, `spaces.rows.copy-failed`, `spaces.bulk.restore-failed`                                           | The mockup draws no refused reminder, copy or restore.                     |
| `spaces.rows.empty`, `spaces.rows.add`                                                                                         | The empty list without filters, from the board's `No task`.                |
| `spaces.sidebar.overview`                                                                                                      | The mockup's `Overview of …`, with the space name.                         |
| `spaces.list-view.region`, `spaces.sprint-progress.label`, `spaces.saved.modified-group`                                       | Accessible names of regions the mockup names differently or does not name. |
| `spaces.route.overview`, `spaces.route.list`                                                                                   | Route titles.                                                              |
| `spaces.tips.*`                                                                                                                | Three of the five suggestions: the others need integrations.               |
| `spaces.tips.invite-text-one`, `spaces.list.*-one`, `spaces.space.delete-*-one`                                                | Singular forms the mockup writes in the plural.                            |
| `spaces.space.save-failed`, `spaces.space.delete-failed`, `spaces.list.save-failed`, `spaces.list.unarchive-failed`            | The mockup draws no refused write.                                         |
| `spaces.space-dialog.name-required`, `spaces.list-dialog.name-required`                                                        | The mockup disables the submit button rather than showing an error.        |
| `spaces.list-dialog.date-*`, `spaces.list-dialog.pick-date`, `spaces.footer.*`                                                 | The date picker's texts and the footer rows' names.                        |
| `spaces.look.*`                                                                                                                | `LOOK_COLORS` names and the default choices of `lookPicker`.               |
| `spaces.share.*-failed`, `spaces.share.read-failed`                                                                            | The mockup draws no failed read or refused write.                          |
| `spaces.share.not-member`                                                                                                      | The contract's `access.grantee-invalid` title (G10).                       |
| `spaces.share.already-owner`                                                                                                   | The mockup does not draw the owner's address.                              |
| `spaces.share.remove-inherited`                                                                                                | The mockup has no wording for access kept through the organization.        |
| `spaces.share.guests-one`                                                                                                      | Singular form the mockup builds in its script.                             |
| `spaces.share.access-of`, `spaces.share.remove-label`                                                                          | Accessible names, from the mockup's `aria-label`s.                         |

| `spaces.task-writes.field-failed` | The mockup draws no refused single-field write. |

| `spaces.sprint-report.failed`, `spaces.sprint-report.empty`, `spaces.sprint-report.chart-empty` | The mockup draws no failed read or empty sprint. |
| `spaces.sprint-report.projected-unknown` | The mockup always has a projection. |
| `spaces.sprint-report.chart-*` (except `chart-empty`), `spaces.sprint-report.stat-*` | The bricks' own texts, which the mockup does not show as copy. |
| `spaces.sprint-report.today` | The today marker's label; the mockup's line has none. |
| `spaces.sprint-report.tasks-one`, `spaces.sprint-report.open-tasks-one` | Singular forms the mockup writes in the plural. |

## Automations dialog

`AutomationsDialog` (`ui/dialogs/automations-dialog/`, `App.dc.html` lines 3246-3301, logic lines
8532-8585) shows the organization's "when… then…" rules, which apply to every task of the workspace.

- `AutomationsStore` (`state/automations/`), component-scoped on the dialog, reads nothing until
  the dialog opens. Each opening reads the rules (every page) and the last runs again; it reads the
  members once, through `ListsApi.organizationMembers`. Another organization reads all of them
  again. A failed rules read shows an inline error with Retry (`No automation yet.` is kept for a
  successful empty read). A failed runs or members read shows its own inline error with Retry.
- Writes go through `AutomationsApi` (`data-access/services/automations-api/`,
  `AutomationsService`: `listAutomationRules`, `createAutomationRule`, `updateAutomationRule`,
  `deleteAutomationRule`, `listRecentAutomationRuns`), mapped by
  `data-access/adapters/automation-rule/` to `models/automation-rule/`.
  - The confirmed rules (`confirmedRules`) are kept apart from the read in flight. They are the
    newest read, with the results of this dialog's writes that settled after that read started
    applied over it: a newer version, a created rule, a deleted rule. They keep their value while
    an opening reads again, so a write always uses the newest known version and is always sent.
  - A switch changes at once. The writes of a rule are serialized, each sent with the version the
    previous one left (`If-Match`). Only the last state asked is sent, and coming back to the
    recorded state sends nothing. A definite refusal (`4xx`) restores the recorded state and shows
    an error toast. A `412 request.version-mismatch` or `404 automation.rule-not-found` also reads
    the rules again.
  - A lost answer (no response, `408`, `5xx`) may still be applied, so it is not a refusal: the
    original write may still be running when a read happens. The store resends the same write
    with the same `If-Match` version, after the waits of `AUTOMATION_RETRY_DELAYS` (three
    resends over about 6.5 s by default). A resent switch that succeeds applies. One refused on
    its version (`412`) means the version moved, so a read of the rules tells whether the wanted
    state holds (`applied`), or not (`not-applied`, `The automation was not changed`).
  - When the resends do not settle it, the outcome is `unknown` and the dialog warns. The wanted
    state stays shown (a deleted rule stays hidden), and the rule's controls are disabled
    (`unresolvedRuleIds`): the rule takes no other write. The store reads the rules again; the
    first read started after the resends gave up settles the rule.
  - A deletion is confirmed by `cw-alert-dialog` (`Delete this automation?`), then hides the rule
    at once. It succeeds only once the gateway deletes the rule or reports it absent. A refusal
    brings it back with an error toast. A lost answer is resent with the same version: a `404`
    (already gone) means it applied, a `412` that the rule is still there.
  - A creation sends one `Idempotency-Key` per draft and organization. A definite refusal
    (`4xx`), a recorded rule, another draft or a closed builder renews it. The created rule is
    added last and shows `Automation created`. A refusal keeps the builder and its values.
  - A lost creation answer (no response, `408`, `5xx`, `409 idempotency.request-in-progress`) is
    resent with the same key, which the gateway replays, after the same waits. When the resends
    do not settle it, the store reads the rules again and keeps the draft and its key, even when
    the builder closes (`creationUnknown`). The builder then warns that the rule may already
    exist. Submitting again sends the same key, so the rule is never created twice. Submitting
    another draft first resends the kept one with its key.
    A comment over 5,000 characters (the contract's limit) blocks `Create the rule` and shows
    `spaces.automations.comment-too-long`. The field also carries the native `maxlength` that
    Signal Forms derives from the rule.
- Statuses use their default words: a rule is not tied to a space, so the `space` input does not
  rename them.
- Extension point for gap B6: the mockup's `Git automations` section (lines 3274-3296) is not
  rendered. Its place is between the builder and `Last runs`. It needs a contract first (e.g.
  `getSpaceGitAutomations` / `updateSpaceGitAutomations` with `If-Match`), then its producer and
  gateway route, then new `AutomationsApi` methods and store state, and a product decision on
  its scope: per space as planned, or global as in the mockup.
- Known gaps:
  - `automation.executed.v1` is not relayed by the realtime gateway, so `Last runs` refreshes
    only when the dialog opens.
  - The mockup shows no member's view: the opener is disabled for members (list header).
- Copy not taken word for word from the mockup:

  | Unit                                                                                              | Reason                                                   |
  | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
  | `spaces.automations.load-failed`, `runs-failed`, `members-failed`                                 | The mockup draws no failed read.                         |
  | `spaces.automations.create-failed`, `toggle-failed`, `delete-failed`                              | The mockup draws no refused write.                       |
  | `spaces.automations.toggle-not-applied`, `toggle-unknown`, `delete-not-applied`, `delete-unknown` | The mockup draws no lost answer.                         |
  | `spaces.automations.create-unknown`, `create-unknown-toast`                                       | The mockup draws no lost answer.                         |
  | `spaces.automations.comment-too-long`                                                             | The mockup has no wording for a comment over the limit.  |
  | `spaces.automations.former-member`                                                                | A rule or run naming someone no longer in the directory. |
  | `spaces.automations.loading`                                                                      | Accessible name of the skeleton rows.                    |
  | `spaces.automations.text-one`                                                                     | Singular form the mockup writes in the plural.           |
  | `spaces.automations.run-minutes`, `run-hours`                                                     | The mockup only shows `just now`.                        |
