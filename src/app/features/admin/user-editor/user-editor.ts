import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, disabled, form, maxLength, pattern, required, validate } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { MIN_PASSWORD, STAFF_ROLE_LABELS, StaffMember } from '../../../shared/models/admin.models';
import { StaffRole } from '../../../shared/models/auth.models';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

interface UserFormModel {
  name: string;
  email: string;
  role: StaffRole;
  isBlocked: boolean;
  password: string;
  confirmPassword: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emptyForm = (): UserFormModel => ({
  name: '',
  email: '',
  role: 'viewer',
  isBlocked: false,
  password: '',
  confirmPassword: '',
});

/** Add (/admin/settings/users/new) or edit (/admin/settings/users/:id) a backoffice account. Admins only (route guard + API). */
@Component({
  selector: 'app-user-editor',
  imports: [RouterLink, DatePipe, FormRoot, FormField, TextField, ConfirmDialog],
  templateUrl: './user-editor.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class UserEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);

  /** Route param; absent on /admin/settings/users/new. */
  readonly id = input<string>();

  protected readonly isNew = computed(() => !this.id());
  /** Editing your own account: you can't demote, block or delete yourself (the API refuses too). */
  protected readonly isSelf = computed(() => !!this.id() && this.id() === this.auth.user()?.id);

  protected readonly member = httpResource<StaffMember>(() => (this.id() ? `/api/admin/staff/${this.id()}` : undefined));

  private readonly model = linkedSignal<UserFormModel>(() => {
    if (!this.member.hasValue()) return emptyForm();
    const m = this.member.value();
    return { name: m.name, email: m.email, role: m.role, isBlocked: m.isBlocked, password: '', confirmPassword: '' };
  });

  protected readonly userForm = form(
    this.model,
    (u) => {
      required(u.name, { message: 'Enter their name' });
      maxLength(u.name, 80, { message: 'Keep the name under 80 characters' });
      required(u.email, { message: 'Enter their email address' });
      pattern(u.email, EMAIL_RE, { message: 'Enter a valid email address' });
      maxLength(u.email, 254, { message: 'Keep it under 254 characters' });
      disabled(u.role, () => this.isSelf());
      disabled(u.isBlocked, () => this.isSelf());
      validate(u.password, (ctx) => {
        const v = ctx.value();
        if (!v) return this.isNew() ? { kind: 'required', message: 'Set a password' } : undefined;
        if (v.length < MIN_PASSWORD) return { kind: 'minLength', message: `Use at least ${MIN_PASSWORD} characters` };
        return v.length > 200 ? { kind: 'maxLength', message: 'Keep it under 200 characters' } : undefined;
      });
      validate(u.confirmPassword, (ctx) =>
        ctx.value() !== this.model().password ? { kind: 'mismatch', message: "The passwords don't match" } : undefined,
      );
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly roles = Object.entries(STAFF_ROLE_LABELS) as [StaffRole, { label: string; detail: string }][];
  protected readonly minPassword = MIN_PASSWORD;
  protected readonly passwordHint = computed(() =>
    this.isNew()
      ? `At least ${MIN_PASSWORD} characters. Share it with them privately; they can change it later.`
      : `Leave blank to keep the current password. At least ${MIN_PASSWORD} characters.`,
  );

  protected readonly serverError = signal('');
  protected readonly confirmOpen = signal(false);
  protected readonly deleting = signal(false);

  hasUnsavedChanges(): boolean {
    return this.userForm().dirty();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.userForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    if (!id || this.isSelf()) return;
    this.deleting.set(true);
    this.serverError.set('');
    try {
      await this.api.deleteStaff(id);
      const name = this.member.hasValue() ? this.member.value().name : 'the user';
      this.userForm().reset();
      this.toast.show(`Deleted ${name}'s account.`, 'success');
      await this.router.navigate(['/admin/settings/users'], { replaceUrl: true });
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't delete the account. Please try again."));
    } finally {
      this.deleting.set(false);
    }
  }

  private async save(m: UserFormModel): Promise<undefined> {
    this.serverError.set('');
    const input = { name: m.name.trim(), email: m.email.trim(), role: m.role, isBlocked: m.isBlocked, password: m.password };
    const id = this.id();
    try {
      if (id) {
        const saved = await this.api.updateStaff(id, input);
        if (this.isSelf()) this.auth.setUser(saved);
        this.member.set(saved);
        this.userForm().reset();
        this.toast.show(`Saved ${saved.name}.`, 'success');
      } else {
        const created = await this.api.createStaff(input);
        this.userForm().reset();
        this.toast.show(`Added ${created.name}. They can sign in now.`, 'success');
        await this.router.navigate(['/admin/settings/users'], { replaceUrl: true });
      }
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't save the account. Please try again."));
    }
    return undefined;
  }
}
