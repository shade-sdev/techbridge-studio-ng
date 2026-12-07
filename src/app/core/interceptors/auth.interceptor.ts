import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

/** Attaches the backoffice token to /api/admin calls and handles expired / read-only responses. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const token = auth.token();

  const request =
    token && req.url.startsWith('/api/admin')
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      // A viewer trying to change something: the session is fine, just explain why.
      if (err.status === 403 && err.error?.code === 'read_only') {
        toast.show(err.error?.error ?? 'Your account is read-only.', 'error');
        return throwError(() => err);
      }
      // Auto-logout only for admin calls made with a session (not the login request itself).
      if ((err.status === 401 || err.status === 403) && auth.token() && req.url.startsWith('/api/admin')) {
        auth.logout(err.status === 401 ? 'expired' : 'unauthorized');
      }
      return throwError(() => err);
    }),
  );
};
