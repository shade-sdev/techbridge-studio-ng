import { Component, computed, inject } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { CatalogService } from '../../../core/services/catalog.service';
import { ProductSummary } from '../../../shared/models/catalog.models';
import { ProductCard } from '../product-card/product-card';

@Component({
  selector: 'app-home',
  imports: [RouterLink, ProductCard],
  templateUrl: './home.html',
  host: { class: 'flex flex-col gap-section' },
})
export class Home {
  protected readonly catalog = inject(CatalogService);
  protected readonly skeletons = [1, 2, 3];

  protected readonly featuredResource = httpResource<ProductSummary[]>(() => ({
    url: '/api/store/products',
    params: { featured: '1', limit: '6' },
  }));
  protected readonly featured = computed(() =>
    this.featuredResource.hasValue() ? this.featuredResource.value() : [],
  );
}
