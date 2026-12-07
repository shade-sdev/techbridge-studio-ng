import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormRoot, form, maxLength, pattern, required } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { AdminCategory } from '../../../shared/models/admin.models';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { slugify } from '../product-editor/product-form.model';
import {
  CATEGORY_ICONS,
  CATEGORY_SLUG_RE,
  CategoryFormModel,
  ICON_RE,
  emptyCategoryForm,
  toCategoryForm,
  toCategoryInput,
} from './category-form.model';

/** Add (/admin/categories/new) or edit (/admin/categories/:id) a category. Viewers see it read-only. */
@Component({
  selector: 'app-category-editor',
  imports: [RouterLink, FormRoot, TextField, ConfirmDialog],
  templateUrl: './category-editor.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class CategoryEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthService);

  /** Route param; absent on /admin/categories/new. */
  readonly id = input<string>();

  protected readonly isNew = computed(() => !this.id());
  protected readonly readOnly = computed(() => !this.auth.canEdit());

  protected readonly category = httpResource<AdminCategory>(() =>
    this.id() ? `/api/admin/categories/${this.id()}` : undefined,
  );

  private readonly model = linkedSignal<CategoryFormModel>(() =>
    this.category.hasValue() ? toCategoryForm(this.category.value()) : emptyCategoryForm(),
  );

  protected readonly categoryForm = form(
    this.model,
    (c) => {
      required(c.name, { message: 'Enter a category name' });
      maxLength(c.name, 60, { message: 'Keep the name under 60 characters' });
      pattern(c.slug, CATEGORY_SLUG_RE, { message: 'Use lowercase letters, numbers and single dashes' });
      maxLength(c.slug, 60, { message: 'Keep the slug under 60 characters' });
      maxLength(c.description, 200, { message: 'Keep the description under 200 characters' });
      required(c.icon, { message: 'Choose an icon' });
      pattern(c.icon, ICON_RE, { message: 'Use an icon name like memory or electric_meter' });
      maxLength(c.icon, 40, { message: 'Keep the icon name under 40 characters' });
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly icons = CATEGORY_ICONS;
  protected readonly autoSlug = computed(() => slugify(this.model().name).slice(0, 60).replace(/-+$/, ''));
  protected readonly previewIcon = computed(() => {
    const icon = this.model().icon.trim();
    return ICON_RE.test(icon) ? icon : 'category';
  });
  protected readonly previewName = computed(() => this.model().name.trim() || 'Category name');

  protected readonly serverError = signal('');
  protected readonly confirmOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteMessage = computed(() => {
    const n = this.category.hasValue() ? this.category.value().productCount : 0;
    return n
      ? `Its ${n} ${n === 1 ? 'product stays' : 'products stay'} in the store but ${n === 1 ? 'becomes' : 'become'} uncategorised. This can't be undone.`
      : "It has no products. This can't be undone.";
  });

  hasUnsavedChanges(): boolean {
    return !this.readOnly() && this.categoryForm().dirty();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected chooseIcon(name: string): void {
    this.categoryForm.icon().value.set(name);
    this.categoryForm.icon().markAsDirty();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.categoryForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), {
      injector: this.injector,
    });
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    if (!id || this.readOnly()) return;
    this.deleting.set(true);
    this.serverError.set('');
    try {
      const { uncategorized } = await this.api.deleteCategory(id);
      const name = this.category.hasValue() ? this.category.value().name : 'the category';
      this.categoryForm().reset();
      this.toast.show(
        uncategorized
          ? `Deleted ${name}. ${uncategorized} ${uncategorized === 1 ? 'product is' : 'products are'} now uncategorised.`
          : `Deleted ${name}.`,
        'success',
      );
      await this.router.navigate(['/admin/categories'], { replaceUrl: true });
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't delete the category. Please try again."));
    } finally {
      this.deleting.set(false);
    }
  }

  private async save(m: CategoryFormModel): Promise<undefined> {
    if (this.readOnly()) return undefined;
    this.serverError.set('');
    try {
      const input = toCategoryInput(m);
      const id = this.id();
      if (id) {
        const saved = await this.api.updateCategory(id, input);
        this.category.set(saved);
        this.categoryForm().reset();
        this.toast.show(`Saved ${saved.name}.`, 'success');
      } else {
        const created = await this.api.createCategory(input);
        this.categoryForm().reset();
        this.toast.show(`Created ${created.name}.`, 'success');
        await this.router.navigate(['/admin/categories'], { replaceUrl: true });
      }
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't save the category. Please try again."));
    }
    return undefined;
  }
}
