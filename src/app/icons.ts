/** Inline icons. They are decoration: the button holds the accessible name. */
function icon(paths: string): string {
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export const SETTINGS_ICON = icon(
  '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
);
export const MEASURE_ICON = icon(
  '<path d="M3 16.5 16.500 3 21 7.500 7.500 21z"/><path d="m7 12.500 2 2M10 9.500l3 3M13 6.500l2 2"/>',
);
export const REMOVE_ICON = icon('<path d="m6 6 12 12M18 6 6 18"/>');
export const BACK_ICON = icon('<path d="M20 12H4M10 6l-6 6 6 6"/>');
export const RELOAD_ICON = icon('<path d="M20 11a8 8 0 1 0-2.300 6.300"/><path d="M20 4v7h-7"/>');
export const UNDO_ICON = icon('<path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 0 12h-2"/>');
export const REDO_ICON = icon('<path d="m15 5 5 5-5 5"/><path d="M20 10H10a6 6 0 0 0 0 12h2"/>');
