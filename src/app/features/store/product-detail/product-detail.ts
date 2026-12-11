import { Component, computed, effect, inject, input, linkedSignal } from '@angular/core';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  CartService,
  SelectedOption,
  defaultSelection,
  priceWithOptions,
} from '../../../core/services/cart.service';
import { ToastService } from '../../../core/services/toast.service';
import { BRAND, SeoService } from '../../../core/services/seo.service';
import { productSeo } from './product-seo';
import { ProductDetail as Product } from '../../../shared/models/catalog.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ProductVisual } from '../../../shared/components/product-visual/product-visual';
import { StockBadge } from '../../../shared/components/stock-badge/stock-badge';
import { RichText } from '../../../shared/components/rich-text/rich-text';

/** /products/:slug — the slug route param arrives as an input (withComponentInputBinding). */
@Component({
  selector: 'app-product-detail',
  imports: [RouterLink, NgTemplateOutlet, MoneyPipe, ProductVisual, StockBadge, RichText],
  templateUrl: './product-detail.html',
  host: { class: 'flex flex-col gap-gutter-xl' },
})
export class ProductDetail {
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);
  private readonly seo = inject(SeoService);

  readonly slug = input.required<string>();

  protected readonly productResource = httpResource<Product>(
    () => `/api/store/products/${encodeURIComponent(this.slug())}`,
  );
  protected readonly product = computed(() =>
    this.productResource.hasValue() ? this.productResource.value() : null,
  );
  protected readonly notFound = computed(() => {
    const err = this.productResource.error();
    return err instanceof HttpErrorResponse && err.status === 404;
  });

  /** Option choices — reset to each option's first value whenever a different product loads. */
  protected readonly selection = linkedSignal<Product | null, SelectedOption[]>({
    source: this.product,
    computation: (p) => (p ? defaultSelection(p) : []),
  });

  /** Gallery index — reset to the first image for a new product. */
  protected readonly activeImage = linkedSignal({ source: this.product, computation: () => 0 });

  protected readonly price = computed(() => {
    const p = this.product();
    return p && p.priceCents !== null ? priceWithOptions(p, this.selection()) : null;
  });
  protected readonly soldOut = computed(() => (this.product()?.stock ?? 0) <= 0);

  constructor() {
    effect(() => {
      const p = this.product();
      if (p) this.seo.set(productSeo(p, this.seo.origin));
      else if (this.notFound()) {
        this.seo.set({ title: `Product not found · ${BRAND}`, path: `/products/${this.slug()}`, noindex: true });
      }
    });
  }

  /** Step through the gallery, wrapping at either end. */
  protected showImage(step: -1 | 1): void {
    const count = this.product()?.images.length ?? 0;
    if (count > 1) this.activeImage.update((i) => (i + step + count) % count);
  }

  protected isSelected(optionName: string, value: string): boolean {
    return this.selection().some((s) => s.name === optionName && s.value === value);
  }

  protected choose(optionName: string, value: string): void {
    this.selection.update((sel) => sel.map((s) => (s.name === optionName ? { ...s, value } : s)));
  }

  /** Price of a value relative to the current selection — shown next to each configuration. */
  protected priceIf(optionName: string, value: string): number | null {
    const p = this.product();
    if (!p || p.priceCents === null) return null;
    const sel = this.selection().map((s) => (s.name === optionName ? { ...s, value } : s));
    return priceWithOptions(p, sel);
  }

  protected addToCart(): void {
    const p = this.product();
    if (!p) return;
    const price = this.price();
    if (price === null) return;
    if (this.cart.add(p, price, this.selection())) {
      this.cart.openDrawer();
    } else {
      this.toast.show(`No more ${p.name} in stock.`, 'info');
    }
  }
}
