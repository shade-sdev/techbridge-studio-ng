import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService } from '../../../core/services/cart.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ProductVisual } from '../../../shared/components/product-visual/product-visual';

/**
 * Slide-over cart. A native <dialog> opened with showModal() gives us the focus trap, Esc to close,
 * inert background and focus restoration for free (WCAG 2.1.2 / 2.4.3).
 */
@Component({
  selector: 'app-cart-drawer',
  imports: [RouterLink, MoneyPipe, ProductVisual],
  templateUrl: './cart-drawer.html',
  styleUrl: './cart-drawer.css',
})
export class CartDrawer {
  protected readonly cart = inject(CartService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.cart.drawerOpen() && !el.open) el.showModal();
      else if (!this.cart.drawerOpen() && el.open) el.close();
    });
  }

  /** Fired by Esc, the close button and backdrop clicks — keeps the signal in sync. */
  protected onClose(): void {
    this.cart.closeDrawer();
  }

  /** A click whose target is the <dialog> itself landed on the ::backdrop. */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.cart.closeDrawer();
  }

  protected optionsText(options: { name: string; value: string }[]): string {
    return options.map((o) => o.value).join(' • ');
  }
}
