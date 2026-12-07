import { SkipLink } from '../../../shared/components/skip-link/skip-link';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FormField, FormRoot, form } from '@angular/forms/signals';
import { CartService } from '../../../core/services/cart.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { BrandMark } from '../../../shared/components/brand-mark/brand-mark';
import { GlassBackdrop } from '../../../shared/components/glass-backdrop/glass-backdrop';
import { CartDrawer } from '../cart-drawer/cart-drawer';

const NAV_CATEGORY_LIMIT = 4;

@Component({
  selector: 'app-store-layout',
  imports: [SkipLink, RouterOutlet, RouterLink, RouterLinkActive, FormRoot, FormField, BrandMark, GlassBackdrop, CartDrawer],
  templateUrl: './store-layout.html',
})
export class StoreLayout {
  private readonly router = inject(Router);
  protected readonly catalog = inject(CatalogService);
  protected readonly cart = inject(CartService);
  protected readonly year = new Date().getFullYear();

  /** The header only has room for a few; the rest are one click away in the catalogue pills. Order is set in admin. */
  protected readonly navCategories = computed(() => this.catalog.categories().slice(0, NAV_CATEGORY_LIMIT));

  /** Matches /catalog?category=x regardless of other query params (sort, q). */
  protected readonly categoryLinkActive = {
    paths: 'exact',
    queryParams: 'subset',
    fragment: 'ignored',
    matrixParams: 'ignored',
  } as const;

  private readonly searchModel = signal({ q: '' });
  protected readonly searchForm = form(this.searchModel, {
    submission: {
      action: async (f) => {
        const q = f.q().value().trim().slice(0, 80);
        await this.router.navigate(['/catalog'], { queryParams: q ? { q } : {} });
        this.searchModel.set({ q: '' });
        return undefined;
      },
    },
  });
}
