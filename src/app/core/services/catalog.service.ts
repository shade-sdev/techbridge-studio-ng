import { Service, computed } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Category } from '../../shared/models/catalog.models';

/** App-wide storefront data from /api/store (page-specific queries live in their components). */
@Service()
export class CatalogService {
  /** Header nav, filter pills and the home page all read this one request. */
  readonly categoriesResource = httpResource<Category[]>(() => '/api/store/categories');

  /**
   * Safe to read anywhere: `resource.value()` throws while the resource is in an error state,
   * so templates read this and use `categoriesResource.error()` for the error UI.
   */
  readonly categories = computed(() =>
    this.categoriesResource.hasValue() ? this.categoriesResource.value() : [],
  );

}
