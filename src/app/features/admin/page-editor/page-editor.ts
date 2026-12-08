import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, form, maxLength, pattern, required } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import {
  AdminPage,
  CompanySettings,
  PAGE_PLACEHOLDERS,
  PAGE_SLUG_RE,
  PageInput,
  fillPlaceholders,
  missingPlaceholders,
  placeholderValuesFromSettings,
} from '../../../shared/models/site.models';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { RichText } from '../../../shared/components/rich-text/rich-text';
import { slugify } from '../product-editor/product-form.model';

interface PageFormModel {
  title: string;
  slug: string;
  summary: string;
  body: string;
  isPublished: boolean;
  showInFooter: boolean;
  /** Text so it can use the shared text field; validated as a whole number. */
  sortOrder: string;
}

function toForm(p: AdminPage | null): PageFormModel {
  return p
    ? { ...p, sortOrder: String(p.sortOrder) }
    : { title: '', slug: '', summary: '', body: '', isPublished: false, showInFooter: true, sortOrder: '50' };
}

/** Add (/admin/settings/pages/new) or edit (/admin/settings/pages/:id) an information page. Viewers see it read-only. */
@Component({
  selector: 'app-page-editor',
  imports: [RouterLink, FormRoot, FormField, TextField, ConfirmDialog, RichText],
  templateUrl: './page-editor.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class PageEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);

  /** Route param; absent on /admin/settings/pages/new. */
  readonly id = input<string>();

  protected readonly isNew = computed(() => !this.id());
  protected readonly readOnly = computed(() => !this.auth.canEdit());

  protected readonly page = httpResource<AdminPage>(() => (this.id() ? `/api/admin/pages/${this.id()}` : undefined));
  /** Company details, to fill placeholders in the preview. */
  private readonly settings = httpResource<CompanySettings>(() => '/api/admin/settings');

  private readonly model = linkedSignal<PageFormModel>(() => toForm(this.page.hasValue() ? this.page.value() : null));

  protected readonly pageForm = form(
    this.model,
    (p) => {
      required(p.title, { message: 'Enter a title' });
      maxLength(p.title, 120, { message: 'Keep the title under 120 characters' });
      pattern(p.slug, PAGE_SLUG_RE, { message: 'Use lowercase letters, numbers and single dashes' });
      maxLength(p.slug, 80, { message: 'Keep the URL under 80 characters' });
      maxLength(p.summary, 300, { message: 'Keep the summary under 300 characters' });
      maxLength(p.body, 60_000, { message: 'The page is too long (60,000 characters at most)' });
      required(p.sortOrder, { message: 'Enter a number' });
      pattern(p.sortOrder, /^-?\d{1,5}$/, { message: 'Enter a whole number' });
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly placeholders = PAGE_PLACEHOLDERS;
  protected readonly autoSlug = computed(() => slugify(this.model().title).slice(0, 80).replace(/-+$/, ''));
  protected readonly publicPath = computed(() => `/pages/${this.model().slug.trim() || this.autoSlug() || '…'}`);

  private readonly values = computed(() => (this.settings.hasValue() ? placeholderValuesFromSettings(this.settings.value()) : {}));
  protected readonly previewTitle = computed(() => this.model().title.trim() || 'Page title');
  protected readonly previewBody = computed(() => fillPlaceholders(this.model().body, this.values()));
  protected readonly missing = computed(() =>
    this.settings.hasValue()
      ? missingPlaceholders(`${this.model().summary}\n${this.model().body}`, placeholderValuesFromSettings(this.settings.value(), false))
      : [],
  );

  protected readonly serverError = signal('');
  protected readonly confirmOpen = signal(false);
  protected readonly deleting = signal(false);

  hasUnsavedChanges(): boolean {
    return !this.readOnly() && this.pageForm().dirty();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.pageForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    if (!id || this.readOnly()) return;
    this.deleting.set(true);
    this.serverError.set('');
    try {
      await this.api.deletePage(id);
      this.pageForm().reset();
      this.toast.show(`Deleted ${this.page.hasValue() ? this.page.value().title : 'the page'}.`, 'success');
      await this.router.navigate(['/admin/settings/pages'], { replaceUrl: true });
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't delete the page. Please try again."));
    } finally {
      this.deleting.set(false);
    }
  }

  private async save(m: PageFormModel): Promise<undefined> {
    if (this.readOnly()) return undefined;
    this.serverError.set('');
    const input: PageInput = {
      title: m.title.trim(),
      slug: m.slug.trim().toLowerCase(),
      summary: m.summary.trim(),
      body: m.body,
      isPublished: m.isPublished,
      showInFooter: m.showInFooter,
      sortOrder: Number(m.sortOrder),
    };
    try {
      const id = this.id();
      if (id) {
        const saved = await this.api.updatePage(id, input);
        this.page.set(saved);
        this.pageForm().reset();
        this.toast.show(`Saved ${saved.title}.`, 'success');
      } else {
        const created = await this.api.createPage(input);
        this.pageForm().reset();
        this.toast.show(`Created ${created.title}.`, 'success');
        await this.router.navigate(['/admin/settings/pages'], { replaceUrl: true });
      }
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't save the page. Please try again."));
    }
    return undefined;
  }
}
