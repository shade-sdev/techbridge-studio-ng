import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, form, maxLength } from '@angular/forms/signals';
import { CatalogService } from '../../../core/services/catalog.service';
import { ProductSort, ProductSummary, SORT_LABELS } from '../../../shared/models/catalog.models';
import { ProductCard } from '../product-card/product-card';

/** /catalog?category=&q=&sort= — query params arrive as inputs (withComponentInputBinding). */
@Component({
  selector: 'app-catalog',
  imports: [RouterLink, FormRoot, FormField, ProductCard],
  templateUrl: './catalog.html',
  host: { class: 'flex flex-col' },
})
export class Catalog {
  private readonly router = inject(Router);
  protected readonly catalog = inject(CatalogService);

  readonly category = input<string>();
  readonly q = input<string>();
  readonly sort = input<string>();

  protected readonly sortOptions = Object.entries(SORT_LABELS) as [ProductSort, string][];
  protected readonly activeSort = computed<ProductSort>(() =>
    this.sort() && this.sort()! in SORT_LABELS ? (this.sort() as ProductSort) : 'featured',
  );

  protected readonly products = httpResource<ProductSummary[]>(() => {
    const params: Record<string, string> = {};
    if (this.category()) params['category'] = this.category()!;
    if (this.q()?.trim()) params['q'] = this.q()!.trim();
    if (this.activeSort() !== 'featured') params['sort'] = this.activeSort();
    return { url: '/api/store/products', params };
  });
  protected readonly items = computed(() => (this.products.hasValue() ? this.products.value() : []));
  protected readonly notFound = computed(() => {
    const err = this.products.error();
    return err instanceof HttpErrorResponse && err.status === 404;
  });

  protected readonly activeCategory = computed(() =>
    this.catalog.categories().find((c) => c.slug === this.category()),
  );
  protected readonly heading = computed(() => {
    if (this.q()?.trim()) return `Results for “${this.q()!.trim()}”`;
    return this.activeCategory()?.name ?? (this.category() ? 'Category' : 'All Products');
  });

  // Search box draft — resets whenever the URL's q changes (e.g. back button).
  private readonly searchModel = linkedSignal(() => ({ q: this.q() ?? '' }));
  protected readonly searchForm = form(
    this.searchModel,
    (path) => maxLength(path.q, 80, { message: 'Keep searches under 80 characters' }),
    {
      submission: {
        action: async (f) => {
          const q = f.q().value().trim();
          await this.router.navigate(['/catalog'], {
            queryParams: { q: q || null, category: null },
            queryParamsHandling: 'merge',
          });
          return undefined;
        },
      },
    },
  );

  protected readonly skeletons = [1, 2, 3, 4, 5, 6];

  protected onSortChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as ProductSort;
    this.router.navigate([], {
      queryParams: { sort: value === 'featured' ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
