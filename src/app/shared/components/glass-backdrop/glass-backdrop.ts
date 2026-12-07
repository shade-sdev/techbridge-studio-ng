import { Component } from '@angular/core';

/** Soft atmospheric orbs behind the frosted glass surfaces (design system: Elevation & Depth). */
@Component({
  selector: 'app-glass-backdrop',
  host: { class: 'pointer-events-none fixed inset-0 z-0 overflow-hidden', 'aria-hidden': 'true' },
  template: `
    <div class="absolute -top-32 -left-24 size-96 rounded-full bg-primary-container/10 blur-3xl"></div>
    <div class="absolute top-1/3 -right-32 size-[520px] rounded-full bg-secondary-container/40 blur-3xl"></div>
    <div class="absolute bottom-0 left-1/3 size-96 rounded-full bg-tertiary-container/25 blur-3xl"></div>
  `,
})
export class GlassBackdrop {}
