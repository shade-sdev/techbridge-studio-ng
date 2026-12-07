import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminCategory } from '../../../shared/models/admin.models';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

/** /admin/categories — list, reorder and delete categories. Order here is the storefront order. */
@Component({
  selector: 'app-categories',
  imports: [RouterLink, ConfirmDialog],
  templateUrl: './categories.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Categories {
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly auth = inject(AuthService);

  protected readonly list = httpResource<AdminCategory[]>(() => '/api/admin/categories');
  protected readonly rows = computed(() => (this.list.hasValue() ? this.list.value() : []));

  /** True while a reorder or delete request is in flight. */
  protected readonly busy = signal(false);
  /** Screen-reader announcement after a move (the list itself doesn't say what changed). */
  protected readonly announcement = signal('');

  protected readonly deleting = signal<AdminCategory | null>(null);
  protected readonly confirmOpen = signal(false);
  protected readonly deleteMessage = computed(() => {
    const c = this.deleting();
    if (!c) return '';
    const n = c.productCount;
    return n
      ? `Its ${n} ${n === 1 ? 'product stays' : 'products stay'} in the store but ${n === 1 ? 'becomes' : 'become'} uncategorised. This can't be undone.`
      : "It has no products. This can't be undone.";
  });

  private readonly addLink = viewChild<ElementRef<HTMLElement>>('addLink');

  protected async move(index: number, step: -1 | 1): Promise<void> {
    const rows = [...this.rows()];
    const target = index + step;
    if (this.busy() || target < 0 || target >= rows.length) return;

    [rows[index], rows[target]] = [rows[target]!, rows[index]!];
    const moved = rows[target]!;
    this.list.set(rows); // optimistic
    this.busy.set(true);
    try {
      this.list.set(await this.api.reorderCategories(rows.map((r) => r.id)));
      this.announcement.set(`${moved.name} moved to position ${target + 1} of ${rows.length}.`);
    } catch (err) {
      this.toast.show(adminErrorMessage(err, "Couldn't change the order."), 'error');
      this.list.reload();
    } finally {
      this.busy.set(false);
    }
    // Moving re-inserts the row, which drops focus; put it back on the same control (or its twin at an edge).
    afterNextRender(
      () => {
        const pref = this.host.nativeElement.querySelector<HTMLButtonElement>(`#move-${step < 0 ? 'up' : 'down'}-${moved.id}`);
        const alt = this.host.nativeElement.querySelector<HTMLButtonElement>(`#move-${step < 0 ? 'down' : 'up'}-${moved.id}`);
        (pref && !pref.disabled ? pref : alt)?.focus();
      },
      { injector: this.injector },
    );
  }

  protected askDelete(c: AdminCategory): void {
    this.deleting.set(c);
    this.confirmOpen.set(true);
  }

  protected async remove(): Promise<void> {
    const c = this.deleting();
    if (!c) return;
    this.busy.set(true);
    try {
      const { uncategorized } = await this.api.deleteCategory(c.id);
      this.toast.show(
        uncategorized
          ? `Deleted ${c.name}. ${uncategorized} ${uncategorized === 1 ? 'product is' : 'products are'} now uncategorised.`
          : `Deleted ${c.name}.`,
        'success',
      );
      this.list.reload();
      // The row and its button are gone; land somewhere sensible.
      afterNextRender(() => this.addLink()?.nativeElement.focus(), { injector: this.injector });
    } catch (err) {
      this.toast.show(adminErrorMessage(err, `Couldn't delete ${c.name}.`), 'error');
    } finally {
      this.busy.set(false);
      this.deleting.set(null);
    }
  }
}
