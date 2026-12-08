import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { CustomerAuthService } from '../services/customer-auth.service';
import { ToastService } from '../services/toast.service';

/** Account endpoints that don't need (and must not send) a session. */
const PUBLIC_ACCOUNT = /^\/api\/account\/(login|register)\b/;

/**
 * Attaches the right token to each API: the staff token to /api/admin, the customer token to
 * /api/account and to checkout (so a signed-in shopper's order lands in their account).
 * Also handles expired sessions for both.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const customer = inject(CustomerAuthService);
  const toast = inject(ToastService);
  const router = inject(Router);

  const isAdmin = req.url.startsWith('/api/admin');
  const isAccount = req.url.startsWith('/api/account') && !PUBLIC_ACCOUNT.test(req.url);
  const isCheckout = req.url === '/api/store/checkout';

  const token = isAdmin ? auth.token() : isAccount || isCheckout ? customer.token() : null;
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      if (isAdmin) {
        // A viewer trying to change something: the session is fine, just explain why.
        if (err.status === 403 && err.error?.code === 'read_only') {
          toast.show(err.error?.error ?? 'Your account is read-only.', 'error');
          return throwError(() => err);
        }
        if ((err.status === 401 || err.status === 403) && auth.token()) {
          auth.logout(err.status === 401 ? 'expired' : 'unauthorized');
        }
      } else if (isAccount && err.status === 401 && customer.token()) {
        customer.logout('expired', router.url);
      }
      return throwError(() => err);
    }),
  );
};
