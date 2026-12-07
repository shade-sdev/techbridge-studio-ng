import { Component, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';

/** Logo + wordmark. The image is decorative — the visible text names the brand. */
@Component({
  selector: 'app-brand-mark',
  imports: [NgOptimizedImage],
  host: { class: 'flex items-center gap-gutter-sm' },
  template: `
    <img ngSrc="logo-mark.png" width="40" height="40" alt="" priority class="size-10 shrink-0 object-contain" />
    <span class="flex flex-col">
      <span class="font-headline text-title-md tracking-tight text-heading">TECHBRIDGE</span>
      <span class="text-label-md text-on-surface-variant">{{ subtitle() }}</span>
    </span>
  `,
})
export class BrandMark {
  readonly subtitle = input('Parts & Equipment');
}
