import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { FormField, FormRoot, email, form, required } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { BrandMark } from '../../../shared/components/brand-mark/brand-mark';
import { GlassBackdrop } from '../../../shared/components/glass-backdrop/glass-backdrop';

interface LoginModel {
  email: string;
  password: string;
}

@Component({
  selector: 'app-login',
  imports: [FormRoot, FormField, BrandMark, GlassBackdrop],
  templateUrl: './login.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly showPassword = signal(false);
  protected readonly serverError = signal('');
  protected readonly sessionExpired = !!this.router.currentNavigation()?.extras.state?.['sessionExpired'];

  private readonly model = signal<LoginModel>({ email: '', password: '' });

  protected readonly loginForm = form(
    this.model,
    (path) => {
      required(path.email, { message: 'Email is required' });
      email(path.email, { message: 'Enter a valid email address' });
      required(path.password, { message: 'Password is required' });
    },
    {
      submission: {
        action: async (f) => {
          this.serverError.set('');
          const { email: mail, password } = f().value();
          try {
            await firstValueFrom(this.auth.login(mail, password));
            await this.router.navigate(['/admin']);
          } catch (err) {
            const msg = err instanceof HttpErrorResponse ? err.error?.error : null;
            this.serverError.set(
              typeof msg === 'string' ? msg : 'Something went wrong. Please try again.',
            );
          }
          return undefined;
        },
      },
    },
  );

  protected togglePassword(): void {
    this.showPassword.update((v) => !v);
  }
}
