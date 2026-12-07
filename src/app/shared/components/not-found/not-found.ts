import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <section class="glass-panel mx-auto flex max-w-xl flex-col items-center gap-gutter-md rounded-xl p-section text-center">
      <span class="material-symbols-outlined text-[48px] text-primary" aria-hidden="true">explore_off</span>
      <h1 class="font-headline text-headline-lg text-heading">Page not found</h1>
      <p class="text-body-lg text-on-surface-variant">
        That page doesn't exist or has moved. Check the address, or head back to the catalog.
      </p>
      <a
        routerLink="/"
        class="focus-ring inline-flex items-center gap-gutter-sm rounded-full bg-primary px-gutter-lg py-3 text-label-lg text-on-primary transition duration-state-change hover:bg-primary/90"
      >
        <span class="material-symbols-outlined text-title-md" aria-hidden="true">storefront</span>
        Back to the store
      </a>
    </section>
  `,
})
export class NotFound {}
