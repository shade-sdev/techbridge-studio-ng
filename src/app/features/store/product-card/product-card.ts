import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService } from '../../../core/services/cart.service';
import { ToastService } from '../../../core/services/toast.service';
import { ProductSummary } from '../../../shared/models/catalog.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ProductVisual } from '../../../shared/components/product-visual/product-visual';
import { StockBadge } from '../../../shared/components/stock-badge/stock-badge';

@Component({
  selector: 'app-product-card',
  imports: [RouterLink, MoneyPipe, ProductVisual, StockBadge],
  templateUrl: './product-card.html',
  host: { class: 'block h-full' },
})
export class ProductCard {
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);

  readonly product = input.required<ProductSummary>();
  /** Eager-load the image (first row above the fold). */
  readonly priority = input(false);
  /** Heading level inside the card, so it fits the page's outline. */
  readonly headingLevel = input<2 | 3>(3);

  protected readonly soldOut = computed(() => this.product().stock <= 0);

  protected addToCart(): void {
    const p = this.product();
    if (p.priceCents === null) return;
    if (this.cart.add(p, p.priceCents)) {
      this.cart.openDrawer();
    } else {
      this.toast.show(`No more ${p.name} in stock.`, 'info');
    }
  }
}
