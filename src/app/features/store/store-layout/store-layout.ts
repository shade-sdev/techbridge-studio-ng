import { SkipLink } from '../../../shared/components/skip-link/skip-link';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FormField, FormRoot, form } from '@angular/forms/signals';
import { CartService } from '../../../core/services/cart.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { CustomerAuthService } from '../../../core/services/customer-auth.service';
import { SiteService, telHref } from '../../../core/services/site.service';
import { BrandMark } from '../../../shared/components/brand-mark/brand-mark';
import { GlassBackdrop } from '../../../shared/components/glass-backdrop/glass-backdrop';
import { CartDrawer } from '../cart-drawer/cart-drawer';
import { CategoryMenu } from '../category-menu/category-menu';

@Component({
  selector: 'app-store-layout',
  imports: [SkipLink, RouterOutlet, RouterLink, RouterLinkActive, FormRoot, FormField, BrandMark, GlassBackdrop, CartDrawer, CategoryMenu],
  templateUrl: './store-layout.html',
})
export class StoreLayout {
  private readonly router = inject(Router);
  protected readonly catalog = inject(CatalogService);
  protected readonly cart = inject(CartService);
  protected readonly customer = inject(CustomerAuthService);
  protected readonly site = inject(SiteService);
  protected readonly telHref = telHref;
  protected readonly year = new Date().getFullYear();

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
