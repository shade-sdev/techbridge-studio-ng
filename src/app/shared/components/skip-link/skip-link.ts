import { DOCUMENT } from '@angular/common';
import { Component, inject, input } from '@angular/core';

/**
 * "Skip to content" link. A plain `href="#main"` resolves against `<base href="/">` and
 * navigates to the home page, so we move focus to the target in place instead.
 */
@Component({
  selector: 'app-skip-link',
  template: `<a
    [href]="'#' + target()"
    (click)="skip($event)"
    class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-gutter-md focus:py-gutter-sm focus:text-on-primary"
    >Skip to content</a
  >`,
})
export class SkipLink {
  /** Id of the element to focus; it needs `tabindex="-1"`. */
  readonly target = input('main');

  private readonly document = inject(DOCUMENT);

  protected skip(event: Event): void {
    const el = this.document.getElementById(this.target());
    if (!el) return;
    event.preventDefault();
    el.focus();
    el.scrollIntoView({ block: 'start' });
  }
}
