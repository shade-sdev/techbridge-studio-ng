import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Any signed-in backoffice user. */
export const staffGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? true : inject(Router).createUrlTree(['/admin/login']);
};

/** Pages only full admins may open (e.g. staff management) — viewers go to the overview. */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.canEdit() ? true : inject(Router).createUrlTree(['/admin']);
};

/** Keeps a signed-in user off the login page. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? inject(Router).createUrlTree(['/admin']) : true;
};
