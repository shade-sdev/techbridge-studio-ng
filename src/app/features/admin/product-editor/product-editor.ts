import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import {
  FormField,
  FormRoot,
  applyEach,
  form,
  maxLength,
  pattern,
  required,
  validate,
} from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { AdminProduct, PRODUCT_STATUS_LABELS, ProductStatus } from '../../../shared/models/admin.models';
import { Category } from '../../../shared/models/catalog.models';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ProductCard } from '../../store/product-card/product-card';
import { ProductMediaField } from './product-media-field';
import { ProductOptionsField } from './product-options-field';
import { MarkdownEditor } from '../../../shared/components/markdown-editor/markdown-editor';
import {
  COUNT_RE,
  MONEY_RE,
  ProductFormModel,
  SIGNED_MONEY_RE,
  SKU_RE,
  SLUG_RE,
  emptyProductForm,
  slugify,
  toCents,
  toPreview,
  toProductForm,
  toProductInput,
} from './product-form.model';

const MAX_SPECS = 30;

const STATUS_HINTS: Record<ProductStatus, string> = {
  active: 'Shown in the store and can be ordered.',
  draft: 'Hidden from the store while you prepare it.',
  archived: 'Hidden from the store. Past orders keep their details.',
};

/** Add (/admin/inventory/new) or edit (/admin/inventory/:id) a product. Viewers see it read-only. */
@Component({
  selector: 'app-product-editor',
  imports: [RouterLink, FormRoot, FormField, TextField, ProductCard, ProductMediaField, ProductOptionsField, ConfirmDialog, MarkdownEditor],
  templateUrl: './product-editor.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class ProductEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthService);

  /** Route param; absent on /admin/inventory/new. */
  readonly id = input<string>();

  protected readonly isNew = computed(() => !this.id());
  protected readonly readOnly = computed(() => !this.auth.canEdit());

  protected readonly product = httpResource<AdminProduct>(() =>
    this.id() ? `/api/admin/products/${this.id()}` : undefined,
  );
  protected readonly categories = httpResource<Category[]>(() => '/api/admin/categories');
  protected readonly categoryList = computed(() => (this.categories.hasValue() ? this.categories.value() : []));

  /** Resets to the loaded product whenever it (re)loads; blank for a new product. */
  private readonly model = linkedSignal<ProductFormModel>(() =>
    this.product.hasValue() ? toProductForm(this.product.value()) : emptyProductForm(),
  );

  protected readonly productForm = form(
    this.model,
    (p) => {
      required(p.name, { message: 'Enter a product name' });
      maxLength(p.name, 160, { message: 'Keep the name under 160 characters' });
      required(p.sku, { message: 'Enter a SKU' });
      pattern(p.sku, SKU_RE, { message: 'Use letters, numbers, dots, dashes or underscores (up to 40)' });
      pattern(p.slug, SLUG_RE, { message: 'Use lowercase letters, numbers and single dashes' });
      maxLength(p.slug, 80, { message: 'Keep the slug under 80 characters' });
      maxLength(p.tagline, 200, { message: 'Keep the summary under 200 characters' });
      maxLength(p.description, 5000, { message: 'Keep the description under 5,000 characters' });

      pattern(p.price, MONEY_RE, { message: 'Enter an amount like 129 or 129.50' });
      pattern(p.compareAt, MONEY_RE, { message: 'Enter an amount like 149 or 149.50' });
      validate(p.compareAt, (ctx) => {
        const compareAt = ctx.value().trim();
        const price = ctx.valueOf(p.price).trim();
        if (!compareAt || !MONEY_RE.test(compareAt)) return undefined;
        if (!price) return { kind: 'compareAt', message: 'Enter a price before setting a compare-at price' };
        return MONEY_RE.test(price) && toCents(compareAt) <= toCents(price)
          ? { kind: 'compareAt', message: 'Must be higher than the price' }
          : undefined;
      });
      required(p.stock, { message: 'Enter the units in stock' });
      pattern(p.stock, COUNT_RE, { message: 'Enter a whole number' });
      required(p.lowStock, { message: 'Enter a number (0 turns alerts off)' });
      pattern(p.lowStock, COUNT_RE, { message: 'Enter a whole number' });
      maxLength(p.badge, 24, { message: 'Keep badges under 24 characters' });

      applyEach(p.specs, (s) => {
        required(s.label, { message: 'Enter a name' });
        maxLength(s.label, 60, { message: 'Keep it under 60 characters' });
        required(s.value, { message: 'Enter a value' });
        maxLength(s.value, 300, { message: 'Keep it under 300 characters' });
      });
      applyEach(p.options, (o) => {
        required(o.name, { message: 'Name this option' });
        maxLength(o.name, 60, { message: 'Keep it under 60 characters' });
        applyEach(o.values, (v) => {
          required(v.label, { message: 'Enter a choice' });
          maxLength(v.label, 120, { message: 'Keep it under 120 characters' });
          pattern(v.delta, SIGNED_MONEY_RE, { message: 'Amount like 25 or -5.50' });
        });
      });
      applyEach(p.images, (img) => maxLength(img.alt, 200, { message: 'Keep it under 200 characters' }));
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly statusOptions = Object.entries(PRODUCT_STATUS_LABELS) as [ProductStatus, string][];
  protected readonly statusHint = computed(() => STATUS_HINTS[this.model().status]);
  protected readonly autoSlug = computed(() => slugify(this.model().name));
  protected readonly maxSpecs = MAX_SPECS;

  protected readonly preview = computed(() => {
    const m = this.model();
    const cat = this.categoryList().find((c) => c.id === m.categoryId);
    return toPreview(m, cat ? { slug: cat.slug, name: cat.name, icon: cat.icon } : null);
  });

  protected readonly uploading = signal(false);
  protected readonly serverError = signal('');
  protected readonly confirmDeleteOpen = signal(false);
  protected readonly deleting = signal(false);

  hasUnsavedChanges(): boolean {
    return !this.readOnly() && this.productForm().dirty();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected addSpec(): void {
    this.productForm.specs().value.update((list) => [...list, { label: '', value: '' }]);
    this.productForm.specs().markAsDirty();
  }

  protected removeSpec(index: number): void {
    this.productForm.specs().value.update((list) => list.filter((_, i) => i !== index));
    this.productForm.specs().markAsDirty();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.productForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), {
      injector: this.injector,
    });
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    if (!id || this.readOnly()) return;
    const name = this.product.hasValue() ? this.product.value().name : 'the product';
    this.deleting.set(true);
    this.serverError.set('');
    try {
      await this.api.deleteProduct(id);
      this.productForm().reset(); // nothing left to "lose" — skip the unsaved-changes prompt
      this.toast.show(`Deleted ${name}.`, 'success');
      await this.router.navigate(['/admin/inventory'], { replaceUrl: true });
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't delete the product. Please try again."));
    } finally {
      this.deleting.set(false);
    }
  }

  private async save(m: ProductFormModel): Promise<undefined> {
    if (this.uploading() || this.readOnly()) return undefined;
    this.serverError.set('');
    try {
      const input = toProductInput(m);
      const id = this.id();
      if (id) {
        const saved = await this.api.updateProduct(id, input);
        this.product.set(saved);
        this.productForm().reset();
        this.toast.show(`Saved ${saved.name}.`, 'success');
      } else {
        const created = await this.api.createProduct(input);
        this.productForm().reset();
        this.toast.show(`Created ${created.name}.`, 'success');
        await this.router.navigate(['/admin/inventory', created.id], { replaceUrl: true });
      }
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't save the product. Please try again."));
    }
    return undefined;
  }
}
