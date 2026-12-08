/**
 * Constant STATUS_LABEL_OFFSET
 *
 * @description
 * The optical offset of a text set beside a `cw-status-icon`, as `App.dc.html` draws it (the
 * sheet's status cell, the Time in status rows and the dependency rows): the text sits half a
 * pixel lower so that its x-height centres on the icon. The design tokens have no such offset, so
 * the classes live here once, as a literal string Tailwind reads, for every row that needs them.
 *
 * @type {string}
 */
export const STATUS_LABEL_OFFSET: string = 'relative top-[0.5px]';
