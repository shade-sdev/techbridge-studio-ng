import { Component, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';

/**
 * Logo + wordmark. The image is decorative — the visible text names the brand.
 * The mark's outline and palm are navy on a transparent background, so in dark mode it sits on a
 * light tile (brand colours unchanged) instead of vanishing into the page.
 */
@Component({
  selector: 'app-brand-mark',
  imports: [NgOptimizedImage],
  host: { class: 'flex items-center gap-gutter-sm' },
  template: `
    <img ngSrc="logo-mark.png" width="40" height="40" alt="" priority class="size-10 shrink-0 object-contain dark:rounded-md dark:bg-white dark:p-0.5 dark:shadow-sm" />
    <span class="flex flex-col">
      <span class="font-headline text-title-md tracking-tight text-heading">TECHBRIDGE</span>
      @if (canadian()) {
        <span class="inline-flex h-6 w-fit items-center gap-1.5 rounded-full border border-brand-blue/40 bg-brand-navy px-2 text-label-sm font-semibold tracking-wide text-white shadow-sm">
          <svg viewBox="-1953 -2031 3906 4061" class="size-4 shrink-0 text-canada-red" fill="currentColor" aria-hidden="true">
            <path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z" />
          </svg>
          <span>100% CANADIAN</span>
        </span>
      } @else {
        <span class="text-label-md text-on-surface-variant">{{ subtitle() }}</span>
      }
    </span>
  `,
})
export class BrandMark {
  readonly subtitle = input('Parts & Equipment');
  readonly canadian = input(false);
}
