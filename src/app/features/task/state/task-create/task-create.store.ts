import { inject, type ResourceRef, type Signal, type Type } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { CwToastService } from '@cadenway/ui/components/toast';
import { firstValueFrom, merge, type Subscription } from 'rxjs';

import { isUnknownWriteOutcome, OrganizationPin } from '@core/api';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { TaskCreateApi } from '../../data-access/services/task-create-api/task-create-api.service';
import { TaskSectionsApi } from '../../data-access/services/task-sections-api/task-sections-api.service';
import type { Person } from '../../models/person/person.interface';
import type { TaskAttachment } from '../../models/task-detail-sections/task-detail-sections.interface';
import { TaskCreate } from '../../services/task-create/task-create.service';
import type { StatusOption } from '../../models/status-option/status-option.interface';
import type {
  CreatedTask,
  ListDestination,
  SpaceSetup,
  TaskDraft,
  TaskTemplateOption,
} from '../../models/task-create/task-create.interface';

/**
 * Interface TaskCreateState
 *
 * @description
 * Whether the dialog asked for its data, the chosen destination, and the creation in flight.
 */
interface TaskCreateState {
  // #region Properties
  /**
   * Property _active
   *
   * @description
   * Whether the dialog opened once, which starts the reads.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _active: boolean;

  /**
   * Property _organizationId
   *
   * @description
   * Committed organization that owns the resources.
   *
   * @type {string}
   * @readonly
   */
  readonly _organizationId: string;

  /**
   * Property _listId
   *
   * @description
   * Chosen destination list, or null for the first one.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _listId: string | null;

  /**
   * Property creating
   *
   * @description
   * Whether a creation is in flight.
   *
   * @type {boolean}
   * @readonly
   */
  readonly creating: boolean;

  /**
   * Property _attempt
   *
   * @description
   * Idempotency key and body of the last creation that did not succeed, reused when the same body
   * is sent again.
   *
   * @type {{ readonly key: string; readonly body: string } | null}
   * @readonly
   */
  readonly _attempt: { readonly key: string; readonly body: string } | null;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing read yet.
 *
 * @type {TaskCreateState}
 */
const initialState: TaskCreateState = {
  _active: false,
  _organizationId: '',
  _listId: null,
  creating: false,
  _attempt: null,
};

/**
 * Function valueOf
 *
 * @description
 * The value of a resource, or a fallback while it has none.
 *
 * @param {ResourceRef<T | undefined>} resource - The resource.
 * @param {T} fallback - Value without one.
 * @returns {T} The value.
 */
function valueOf<T>(resource: ResourceRef<T | undefined>, fallback: T): T {
  return resource.hasValue() ? (resource.value() ?? fallback) : fallback;
}

/**
 * Constant RECONCILE_READ_TIMEOUT_MS
 *
 * @description
 * Bound of each page of the attachments read that looks for uploads of unknown outcome, in
 * milliseconds, as the other write-outcome reads (`READ_BACK_TIMEOUT_MS`): a stalled read fails
 * and leaves them unconfirmed, so the warning is never held back.
 *
 * @type {number}
 */
export const RECONCILE_READ_TIMEOUT_MS: number = 10_000;

/**
 * Interface CreationFence
 *
 * @description
 * The organization a creation with files is bound to, from the moment it starts until its
 * uploads settle.
 */
interface CreationFence {
  // #region Properties
  /**
   * Property organizationName
   *
   * @description
   * Name of the organization the creation started in, for the person.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationName: string;
  // #endregion

  // #region Methods
  /**
   * Method moved
   *
   * @description
   * Whether the creation's organization is no longer the one shown: another organization was
   * committed since it started (sticky, so a switch away and back still counts), a switch is
   * under way, or the pin or the dialog's organization changed.
   *
   * @returns {boolean} Whether the uploads must stop.
   */
  moved(): boolean;

  /**
   * Method release
   *
   * @description
   * Stops listening for organization changes; `moved` keeps its last answer for a committed
   * change.
   */
  release(): void;
  // #endregion
}

/**
 * Function fenceCreation
 *
 * @description
 * Binds a creation to the organization pinned when it starts. The pin's revision is not compared:
 * it also moves when the same organization is verified again, which must not drop the files.
 *
 * @param {OrganizationPin} pin - The workspace's organization pin.
 * @param {() => string} organization - The dialog's organization now.
 * @param {string} organizationName - Name of that organization, for the person.
 * @returns {CreationFence} The fence.
 */
function fenceCreation(
  pin: OrganizationPin,
  organization: () => string,
  organizationName: string,
): CreationFence {
  const pinned: string | null = pin.current();
  const organizationId: string = organization();
  let switched: boolean = false;
  const changes: Subscription = pin.organizationChanges.subscribe((): void => {
    switched = true;
  });
  return {
    organizationName,
    moved: (): boolean =>
      switched ||
      pin.isSwitching() ||
      pin.current() !== pinned ||
      organization() !== organizationId,
    release: (): void => {
      changes.unsubscribe();
    },
  };
}

/**
 * Interface TaskCreateStoreInstance
 *
 * @description
 * The data of the task create dialog and its creation.
 */
interface TaskCreateStoreInstance {
  // #region Properties
  /**
   * Property destinations
   *
   * @description
   * Lists the task can be created in.
   *
   * @type {Signal<readonly ListDestination[]>}
   * @readonly
   */
  readonly destinations: Signal<readonly ListDestination[]>;

  /**
   * Property destinationsLoading
   *
   * @description
   * Whether the lists are being read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly destinationsLoading: Signal<boolean>;

  /**
   * Property destinationsFailed
   *
   * @description
   * Whether reading the lists failed; the dialog shows `Retry`.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly destinationsFailed: Signal<boolean>;

  /**
   * Property destination
   *
   * @description
   * The chosen list, the first one by default, or null without any.
   *
   * @type {Signal<ListDestination | null>}
   * @readonly
   */
  readonly destination: Signal<ListDestination | null>;

  /**
   * Property nextKey
   *
   * @description
   * Key the task will take, or null while unknown.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly nextKey: Signal<string | null>;

  /**
   * Property statuses
   *
   * @description
   * Statuses of the destination's space, empty while unknown.
   *
   * @type {Signal<readonly StatusOption[]>}
   * @readonly
   */
  readonly statuses: Signal<readonly StatusOption[]>;

  /**
   * Property templates
   *
   * @description
   * Templates saved in the destination's space.
   *
   * @type {Signal<readonly TaskTemplateOption[]>}
   * @readonly
   */
  readonly templates: Signal<readonly TaskTemplateOption[]>;

  /**
   * Property people
   *
   * @description
   * People who can be assigned.
   *
   * @type {Signal<readonly Person[]>}
   * @readonly
   */
  readonly people: Signal<readonly Person[]>;

  /**
   * Property peopleLoading
   *
   * @description
   * Whether the people are being read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly peopleLoading: Signal<boolean>;

  /**
   * Property labels
   *
   * @description
   * Label names of the organization.
   *
   * @type {Signal<readonly string[]>}
   * @readonly
   */
  readonly labels: Signal<readonly string[]>;

  /**
   * Property labelsLoading
   *
   * @description
   * Whether the labels are being read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly labelsLoading: Signal<boolean>;

  /**
   * Property creating
   *
   * @description
   * Whether a creation is in flight.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly creating: Signal<boolean>;

  /**
   * Property peopleFailed
   *
   * @description
   * Whether the people read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly peopleFailed: Signal<boolean>;

  /**
   * Property labelsFailed
   *
   * @description
   * Whether the labels read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly labelsFailed: Signal<boolean>;

  /**
   * Property spaceFailed
   *
   * @description
   * Whether the space setup read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly spaceFailed: Signal<boolean>;

  /**
   * Property templatesFailed
   *
   * @description
   * Whether the templates read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly templatesFailed: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method activate
   *
   * @description
   * Starts the reads the first time the dialog opens and picks the preset destination.
   *
   * @param {string | null} listId - Preset list, or null for the first one.
   */
  activate(listId: string | null): void;

  /**
   * Method reset
   *
   * @description
   * Resets data for a committed organization change.
   *
   * @param {string} organizationId - Committed organization id.
   */
  reset(organizationId: string): void;

  /**
   * Method chooseList
   *
   * @description
   * Chooses the destination list.
   *
   * @param {string} listId - The list.
   */
  chooseList(listId: string): void;

  /**
   * Method retry
   *
   * @description
   * `Retry` after the lists could not be read.
   */
  retry(): void;

  /**
   * Method retrySecondary
   *
   * @description
   * Retries one failed secondary read.
   *
   * @param {'people' | 'labels' | 'space' | 'templates'} read - Resource to reload.
   */
  retrySecondary(read: 'people' | 'labels' | 'space' | 'templates'): void;

  /**
   * Method create
   *
   * @description
   * Creates the draft in the chosen list, or as a subtask of `parentKey`. A creation sent again
   * with the same body reuses its `Idempotency-Key`, so a retry never creates a second task. On
   * success the next key is read again.
   *
   * The files are then attached to the created task in the background, all at once, through the
   * attachments' signed upload; the returned promise does not wait for them. The creation is
   * bound to the organization pinned when it starts: once another organization is committed (a
   * switch away and back included), a switch begins, or the pin or the dialog's organization no
   * longer match, no upload starts and none goes on to its next stage (reservation, transfer,
   * completion); once the switch completed, one information toast names the files not attached, the
   * task and its organization (`2 files were not attached to CAD-495 in Atelier Nord`, `Attach
   * them again from the task.`). Otherwise an upload whose outcome is unknown
   * (`isUnknownWriteOutcome`: a lost completion may have attached its file) is looked for in the
   * task's attachments by the attachment id its reservation answered with, never by name. A read
   * can only confirm: a file found is attached; a file not found, without a known id (the
   * reservation's answer was lost) or not read stays unconfirmed, and a warning says it may not
   * have been attached. Only definite refusals are failures, toasted
   * (`Could not attach <name>`, or `Could not attach <n> files` with their names); the task stays
   * created, and when some were attached or any outcome was unknown `TaskCreate.attached` names
   * the task, so an open detail of it reads its attachments again.
   *
   * @param {TaskDraft} draft - Submitted draft.
   * @param {string | null} parentKey - Parent of a subtask, or null.
   * @param {readonly File[]} [files] - Files to attach once it is created.
   * @returns {Promise<CreatedTask>} The created task; rejects when the gateway refuses it.
   */
  create(draft: TaskDraft, parentKey: string | null, files?: readonly File[]): Promise<CreatedTask>;
  // #endregion
}

/**
 * Function createTaskCreateStore
 *
 * @description
 * Creates the store of the task create dialog.
 *
 * @returns {Type<TaskCreateStoreInstance>} Injectable store constructor.
 */
function createTaskCreateStore(): Type<TaskCreateStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps((store, api: TaskCreateApi = inject(TaskCreateApi)) => ({
      _destinations: rxResource<readonly ListDestination[], string | undefined>({
        params: () => (store._active() ? store._organizationId() : undefined),
        stream: () => api.destinations(),
      }),
      _people: rxResource<readonly Person[], string | undefined>({
        params: () => (store._active() ? store._organizationId() : undefined),
        stream: () => api.people(),
      }),
      _labels: rxResource<readonly string[], string | undefined>({
        params: () => (store._active() ? store._organizationId() : undefined),
        stream: () => api.labels(),
      }),
    })),
    withComputed((store) => {
      const destinations: () => readonly ListDestination[] = (): readonly ListDestination[] =>
        valueOf(store._destinations, []);
      return {
        destinations,
        destinationsLoading: (): boolean => store._destinations.isLoading(),
        destinationsFailed: (): boolean => store._destinations.error() !== undefined,
        destination: (): ListDestination | null => {
          const all: readonly ListDestination[] = destinations();
          return (
            all.find((list: ListDestination) => list.listId === store._listId()) ??
            all.at(0) ??
            null
          );
        },
        people: (): readonly Person[] => valueOf(store._people, []),
        peopleLoading: (): boolean => store._people.isLoading(),
        peopleFailed: (): boolean => store._people.error() !== undefined,
        labels: (): readonly string[] => valueOf(store._labels, []),
        labelsLoading: (): boolean => store._labels.isLoading(),
        labelsFailed: (): boolean => store._labels.error() !== undefined,
      };
    }),
    withProps((store, api: TaskCreateApi = inject(TaskCreateApi)) => ({
      _space: rxResource<SpaceSetup, { organizationId: string; spaceId: string } | undefined>({
        params: () => {
          const spaceId: string | undefined = store.destination()?.spaceId;
          return spaceId ? { organizationId: store._organizationId(), spaceId } : undefined;
        },
        stream: ({ params }: { params: { organizationId: string; spaceId: string } }) =>
          api.space(params.spaceId),
      }),
      _templates: rxResource<
        readonly TaskTemplateOption[],
        { organizationId: string; spaceId: string } | undefined
      >({
        params: () => {
          const spaceId: string | undefined = store.destination()?.spaceId;
          return spaceId ? { organizationId: store._organizationId(), spaceId } : undefined;
        },
        stream: ({ params }: { params: { organizationId: string; spaceId: string } }) =>
          api.templates(params.spaceId),
      }),
    })),
    withComputed((store) => ({
      nextKey: (): string | null => valueOf<SpaceSetup | null>(store._space, null)?.nextKey ?? null,
      statuses: (): readonly StatusOption[] =>
        valueOf<SpaceSetup | null>(store._space, null)?.statuses ?? [],
      templates: (): readonly TaskTemplateOption[] => valueOf(store._templates, []),
      spaceFailed: (): boolean => store._space.error() !== undefined,
      templatesFailed: (): boolean => store._templates.error() !== undefined,
    })),
    withMethods(
      (
        store,
        api: TaskCreateApi = inject(TaskCreateApi),
        sections: TaskSectionsApi = inject(TaskSectionsApi),
        toasts: CwToastService = inject(CwToastService),
        pin: OrganizationPin = inject(OrganizationPin),
        taskCreate: TaskCreate = inject(TaskCreate),
        workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT),
      ) => {
        // Files an organization switch kept from the task they were dropped for: never sent under
        // another organization, but the switch is the person's own action and the task and
        // files are theirs, so one information toast names them once the switch completed.
        // Files never attached (not sent, or refused for certain) and files whose outcome is
        // unknown are told apart: attaching an unknown one again could duplicate it, so it is
        // only said to be maybe missing, to be checked on the task first.
        const leftBehind: (
          taskKey: string,
          missing: readonly File[],
          unsure: readonly File[],
          fence: CreationFence,
        ) => void = (
          taskKey: string,
          missing: readonly File[],
          unsure: readonly File[],
          fence: CreationFence,
        ): void => {
          if (missing.length === 0 && unsure.length === 0) return;
          const organization: string = fence.organizationName;
          const namesOf: (files: readonly File[]) => string = (files: readonly File[]): string =>
            files.map((file: File): string => file.name).join(', ');
          const tell: () => void = (): void => {
            if (missing.length > 0) {
              const count: number = missing.length;
              const names: string = namesOf(missing);
              toasts.info(
                count === 1
                  ? $localize`:@@task.create.files-left-one:1 file was not attached to ${taskKey}:key: in ${organization}:organization:`
                  : $localize`:@@task.create.files-left-many:${count}:count: files were not attached to ${taskKey}:key: in ${organization}:organization:`,
                {
                  description:
                    count === 1
                      ? $localize`:@@task.create.files-left-text-one:${names}:names:. Attach it again from the task.`
                      : $localize`:@@task.create.files-left-text-many:${names}:names:. Attach them again from the task.`,
                },
              );
            }
            if (unsure.length > 0) {
              const count: number = unsure.length;
              const names: string = namesOf(unsure);
              toasts.warning(
                count === 1
                  ? $localize`:@@task.create.files-unsure-one:1 file may not have been attached to ${taskKey}:key: in ${organization}:organization:`
                  : $localize`:@@task.create.files-unsure-many:${count}:count: files may not have been attached to ${taskKey}:key: in ${organization}:organization:`,
                {
                  description:
                    count === 1
                      ? $localize`:@@task.create.files-unsure-text-one:${names}:names:. Check the task's attachments before attaching it again.`
                      : $localize`:@@task.create.files-unsure-text-many:${names}:names:. Check the task's attachments before attaching them again.`,
                },
              );
            }
          };
          if (!pin.isSwitching()) {
            tell();
            return;
          }
          void firstValueFrom(merge(pin.organizationChanges, pin.organizationVerified)).then(tell);
        };
        const attach: (
          taskKey: string,
          files: readonly File[],
          fence: CreationFence,
        ) => Promise<void> = async (
          taskKey: string,
          files: readonly File[],
          fence: CreationFence,
        ): Promise<void> => {
          if (fence.moved()) {
            fence.release();
            leftBehind(taskKey, files, [], fence);
            return;
          }
          // The attachment id each reservation answered with, by file position: the only way to
          // recognize that file's attachment, since several files may share a name.
          const reserved: (string | null)[] = files.map((): null => null);
          const results: PromiseSettledResult<unknown>[] = await Promise.allSettled(
            files.map((file: File, index: number) =>
              sections.upload(
                taskKey,
                file,
                () => !fence.moved(),
                (attachmentId: string): void => {
                  reserved[index] = attachmentId;
                },
              ),
            ),
          );
          // Only a definite refusal is a failure. An unknown outcome (no answer, a timeout, a
          // `5xx`…) may have attached its file: a read of the task's attachments can confirm it,
          // by the id its reservation answered with, but never disprove it (the completion may
          // still land), so a file not found, or without a known id, stays unconfirmed.
          const failed: readonly File[] = files.filter((_file: File, index: number): boolean => {
            const result: PromiseSettledResult<unknown> = results[index];
            return result.status === 'rejected' && !isUnknownWriteOutcome(result.reason);
          });
          const uncertain: readonly number[] = files
            .map((_file: File, index: number): number => index)
            .filter((index: number): boolean => {
              const result: PromiseSettledResult<unknown> = results[index];
              return result.status === 'rejected' && isUnknownWriteOutcome(result.reason);
            });
          let confirmed: ReadonlySet<string> = new Set<string>();
          if (
            uncertain.some((index: number): boolean => reserved[index] !== null) &&
            !fence.moved()
          ) {
            try {
              confirmed = new Set(
                (
                  await sections.listAttachments(taskKey, {
                    timeout: RECONCILE_READ_TIMEOUT_MS,
                    proceed: (): boolean => !fence.moved(),
                  })
                ).map((attachment: TaskAttachment): string => attachment.id),
              );
            } catch {
              // The read only confirms: without it every unknown outcome stays unconfirmed.
            }
          }
          fence.release();
          const unverified: readonly File[] = uncertain
            .filter((index: number): boolean => {
              const id: string | null = reserved[index];
              return id === null || !confirmed.has(id);
            })
            .map((index: number): File => files[index]);
          if (fence.moved()) {
            leftBehind(taskKey, failed, unverified, fence);
            return;
          }
          if (failed.length < files.length || uncertain.length > 0) {
            taskCreate.announceAttached(taskKey);
          }
          if (unverified.length === 1) {
            const name: string = unverified[0].name;
            toasts.warning(
              $localize`:@@task.create.files-unconfirmed-one:${name}:name: may not have been attached`,
              {
                description: $localize`:@@task.create.files-unconfirmed-text:The answer was lost. Check the task's attachments.`,
              },
            );
          } else if (unverified.length > 1) {
            const count: number = unverified.length;
            toasts.warning(
              $localize`:@@task.create.files-unconfirmed-many:${count}:count: files may not have been attached`,
              {
                description: $localize`:@@task.create.files-unconfirmed-text:The answer was lost. Check the task's attachments.`,
              },
            );
          }
          if (failed.length === 1) {
            const name: string = failed[0].name;
            toasts.error(
              $localize`:@@task.attachments.upload-failed:Could not attach ${name}:name:`,
              {
                description: $localize`:@@task.detail.failed-text:The server did not answer. Try again in a moment.`,
              },
            );
          } else if (failed.length > 1) {
            const count: number = failed.length;
            toasts.error(
              $localize`:@@task.attachments.upload-failed-many:Could not attach ${count}:count: files`,
              { description: failed.map((file: File): string => file.name).join(', ') },
            );
          }
        };
        return {
          activate(listId: string | null): void {
            if (store._active()) store._destinations.reload();
            patchState(store, {
              _active: true,
              _listId: listId ?? store._listId(),
              creating: false,
            });
          },
          reset(organizationId: string): void {
            patchState(store, { ...initialState, _organizationId: organizationId });
          },
          chooseList(listId: string): void {
            patchState(store, { _listId: listId });
          },
          retry(): void {
            store._destinations.reload();
          },
          retrySecondary(read: 'people' | 'labels' | 'space' | 'templates'): void {
            if (read === 'people') store._people.reload();
            else if (read === 'labels') store._labels.reload();
            else if (read === 'space') store._space.reload();
            else store._templates.reload();
          },
          async create(
            draft: TaskDraft,
            parentKey: string | null,
            files: readonly File[] = [],
          ): Promise<CreatedTask> {
            const listId: string | undefined = store.destination()?.listId;
            if (!listId && parentKey === null) throw new Error('No destination list.');
            const body: string = JSON.stringify({ listId, parentKey, draft });
            const attempt: { readonly key: string; readonly body: string } | null =
              store._attempt();
            const key: string = attempt?.body === body ? attempt.key : crypto.randomUUID();
            const organizationId: string = store._organizationId();
            const submittedAttempt: { readonly key: string; readonly body: string } = { key, body };
            const fence: CreationFence | null =
              files.length > 0
                ? fenceCreation(pin, () => store._organizationId(), workspace.organization().name)
                : null;
            patchState(store, { creating: true, _attempt: submittedAttempt });
            try {
              const created: CreatedTask = await firstValueFrom(
                parentKey === null
                  ? api.create(listId ?? '', draft, key)
                  : api.createSubtask(parentKey, draft, key),
              );
              if (
                organizationId === store._organizationId() &&
                store._attempt() === submittedAttempt
              ) {
                patchState(store, { creating: false, _attempt: null });
                store._space.reload();
              }
              if (fence) void attach(created.key, files, fence);
              return created;
            } catch (error: unknown) {
              fence?.release();
              if (
                organizationId === store._organizationId() &&
                store._attempt() === submittedAttempt
              )
                patchState(store, { creating: false });
              throw error;
            }
          },
        };
      },
    ),
  );
}

/**
 * Constant TaskCreateStore
 *
 * @description
 * Data of the task create dialog, provided by the dialog so it lives with the shell. It reads the
 * destinations, the people and the labels the first time the dialog opens; the statuses, the
 * next key and the templates follow the chosen destination's space. A failed read of the lists is
 * a flag with a retry, never an empty answer. The dialog's files are attached once the task is
 * created (`attach`).
 *
 * @type {Type<TaskCreateStoreInstance>}
 */
export const TaskCreateStore: Type<TaskCreateStoreInstance> = createTaskCreateStore();
