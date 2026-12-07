import { CanDeactivateFn } from '@angular/router';

/** A page with an editable form that may hold unsaved changes. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** Asks before leaving a form with unsaved edits (the browser's own dialog: keyboard and screen-reader friendly). */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (page) =>
  !page.hasUnsavedChanges() || confirm('You have unsaved changes. Leave this page and discard them?');
