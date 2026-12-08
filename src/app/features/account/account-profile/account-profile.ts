import { Component, Injector, afterNextRender, inject, linkedSignal, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Router } from '@angular/router';
import { FormRoot, email, form, maxLength, required, validate } from '@angular/forms/signals';
import { AccountApi } from '../../../core/services/account-api.service';
import { CustomerAuthService } from '../../../core/services/customer-auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { adminErrorMessage } from '../../../core/services/admin-api.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { CustomerProfile, MIN_CUSTOMER_PASSWORD } from '../../../shared/models/account.models';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

/** /account/profile — contact details, password and account deletion. */
@Component({
  selector: 'app-account-profile',
  imports: [DatePipe, FormRoot, TextField, ConfirmDialog],
  templateUrl: './account-profile.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class AccountProfile implements HasUnsavedChanges {
  private readonly api = inject(AccountApi);
  private readonly auth = inject(CustomerAuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  protected readonly profile = httpResource<CustomerProfile>(() => '/api/account/me');

  // ── contact details ──
  private readonly details = linkedSignal(() => {
    const p = this.profile.hasValue() ? this.profile.value() : this.auth.customer();
    return { name: p?.name ?? '', email: p?.email ?? '', phone: p?.phone ?? '', company: p?.company ?? '' };
  });
  protected readonly detailsError = signal('');
  protected readonly detailsForm = form(
    this.details,
    (f) => {
      required(f.name, { message: 'Enter your name' });
      maxLength(f.name, 120, { message: 'Keep it under 120 characters' });
      required(f.email, { message: 'Enter your email address' });
      email(f.email, { message: 'Enter a valid email address' });
      maxLength(f.phone, 40, { message: 'Keep it under 40 characters' });
      maxLength(f.company, 120, { message: 'Keep it under 120 characters' });
    },
    {
      submission: {
        action: async (f) => {
          this.detailsError.set('');
          const v = f().value();
          try {
            const saved = await this.api.updateProfile({
              name: v.name.trim(),
              email: v.email.trim(),
              phone: v.phone.trim(),
              company: v.company.trim(),
            });
            this.profile.set(saved);
            this.auth.setCustomer(saved);
            this.detailsForm().reset();
            this.toast.show('Your details are saved.', 'success');
          } catch (err) {
            this.detailsError.set(adminErrorMessage(err, "Couldn't save your details. Please try again."));
          }
          return undefined;
        },
      },
    },
  );

  // ── password ──
  protected readonly minPassword = MIN_CUSTOMER_PASSWORD;
  private readonly passwords = signal({ currentPassword: '', newPassword: '', confirmPassword: '' });
  protected readonly passwordError = signal('');
  protected readonly passwordForm = form(
    this.passwords,
    (f) => {
      required(f.currentPassword, { message: 'Enter your current password' });
      required(f.newPassword, { message: 'Choose a new password' });
      validate(f.newPassword, (ctx) =>
        ctx.value() && ctx.value().length < MIN_CUSTOMER_PASSWORD
          ? { kind: 'minLength', message: `Use at least ${MIN_CUSTOMER_PASSWORD} characters` }
          : undefined,
      );
      validate(f.confirmPassword, (ctx) =>
        ctx.value() !== this.passwords().newPassword ? { kind: 'mismatch', message: "The passwords don't match" } : undefined,
      );
    },
    {
      submission: {
        action: async (f) => {
          this.passwordError.set('');
          const v = f().value();
          try {
            await this.api.changePassword(v.currentPassword, v.newPassword);
            this.passwords.set({ currentPassword: '', newPassword: '', confirmPassword: '' });
            this.passwordForm().reset();
            this.toast.show('Your password is changed.', 'success');
          } catch (err) {
            this.passwordError.set(adminErrorMessage(err, "Couldn't change your password. Please try again."));
          }
          return undefined;
        },
      },
    },
  );

  // ── delete account ──
  private readonly deletion = signal({ password: '' });
  protected readonly deleteError = signal('');
  protected readonly confirmOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteForm = form(
    this.deletion,
    (f) => required(f.password, { message: 'Enter your password to confirm' }),
    {
      submission: {
        action: async () => {
          this.confirmOpen.set(true);
          return undefined;
        },
      },
    },
  );

  hasUnsavedChanges(): boolean {
    return this.detailsForm().dirty() || this.passwordForm().dirty();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }

  protected async deleteAccount(): Promise<void> {
    this.deleteError.set('');
    this.deleting.set(true);
    try {
      await this.api.deleteAccount(this.deletion().password);
      this.detailsForm().reset();
      this.passwordForm().reset();
      this.auth.logout();
      this.toast.show('Your account is deleted.', 'success');
      await this.router.navigate(['/'], { replaceUrl: true });
    } catch (err) {
      this.deleteError.set(adminErrorMessage(err, "Couldn't delete your account. Please try again."));
    } finally {
      this.deleting.set(false);
    }
  }
}
