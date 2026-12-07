import { Component, computed, input } from '@angular/core';
import { StockState, stockState } from '../../models/catalog.models';

/** "In Stock" / "Low stock • 3 left" / "Out of stock" pill. Colour pairs meet WCAG AA in both modes. */
@Component({
  selector: 'app-stock-badge',
  host: {
    class: 'inline-flex items-center rounded-full px-2.5 py-0.5 text-label-md tabular-nums whitespace-nowrap',
    '[class.bg-success-container]': "state() === 'in'",
    '[class.text-on-success-container]': "state() === 'in'",
    '[class.bg-warning-container]': "state() === 'low'",
    '[class.text-on-warning-container]': "state() === 'low'",
    '[class.bg-error-container]': "state() === 'out'",
    '[class.text-on-error-container]': "state() === 'out'",
  },
  template: `{{ label() }}`,
})
export class StockBadge {
  readonly stock = input.required<number>();
  readonly lowStockThreshold = input(5);
  /** Show the unit count when in stock (detail page). */
  readonly showCount = input(false);

  protected readonly state = computed<StockState>(() =>
    stockState({ stock: this.stock(), lowStockThreshold: this.lowStockThreshold() }),
  );

  protected readonly label = computed(() => {
    switch (this.state()) {
      case 'out':
        return 'Out of stock';
      case 'low':
        return `Low stock • ${this.stock()} left`;
      default:
        return this.showCount() ? `In Stock • ${this.stock()} units` : 'In Stock';
    }
  });
}
