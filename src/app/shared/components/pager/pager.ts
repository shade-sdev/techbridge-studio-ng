import { Component, computed, input, output } from '@angular/core';

/** "Showing 26–50 of 112" with Previous / Next. Emits the page to load. */
@Component({
  selector: 'app-pager',
  template: `
    @if (total() > 0) {
      <nav [attr.aria-label]="label()" class="flex flex-wrap items-center justify-between gap-gutter-md">
        <p class="text-body-sm text-on-surface-variant tabular-nums" aria-live="polite">
          Showing {{ first() }}–{{ last() }} of {{ total() }}
        </p>
        @if (pages() > 1) {
          <div class="flex items-center gap-gutter-sm">
            <button
              type="button"
              [disabled]="page() <= 1"
              (click)="pageChange.emit(page() - 1)"
              class="focus-ring inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant px-gutter-md py-gutter-xs text-label-lg text-heading transition duration-state-change hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_left</span>
              Previous
            </button>
            <span class="text-label-md text-on-surface-variant tabular-nums">Page {{ page() }} of {{ pages() }}</span>
            <button
              type="button"
              [disabled]="page() >= pages()"
              (click)="pageChange.emit(page() + 1)"
              class="focus-ring inline-flex items-center gap-gutter-xs rounded-full border border-outline-variant px-gutter-md py-gutter-xs text-label-lg text-heading transition duration-state-change hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
              <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_right</span>
            </button>
          </div>
        }
      </nav>
    }
  `,
})
export class Pager {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly label = input('Pagination');
  readonly pageChange = output<number>();

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly first = computed(() => (this.page() - 1) * this.pageSize() + 1);
  protected readonly last = computed(() => Math.min(this.total(), this.page() * this.pageSize()));
}
