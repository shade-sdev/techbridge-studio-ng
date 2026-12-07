import { Component, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';

/**
 * Product photo, or — until one is uploaded — a branded gradient tile with the category icon.
 * The host sets the size/aspect; the image fills it.
 */
@Component({
  selector: 'app-product-visual',
  imports: [NgOptimizedImage],
  host: { class: '@container relative block overflow-hidden bg-surface-container-low' },
  template: `
    @if (imageUrl(); as url) {
      <img [ngSrc]="url" [alt]="alt()" fill [priority]="priority()" [sizes]="sizes()" class="object-cover" />
    } @else {
      <div
        class="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary-container/15 via-secondary-container/40 to-tertiary-container/25"
        [attr.role]="alt() ? 'img' : null"
        [attr.aria-label]="alt() || null"
      >
        <span class="material-symbols-outlined text-primary-container" [style.font-size]="iconSize()" aria-hidden="true">{{ icon() }}</span>
      </div>
    }
  `,
})
export class ProductVisual {
  readonly imageUrl = input<string | null>(null);
  readonly alt = input('');
  readonly icon = input('deployed_code');
  /** Container-relative by default (cqi = % of the tile's width). */
  readonly iconSize = input('40cqi');
  readonly priority = input(false);
  readonly sizes = input('(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw');
}
