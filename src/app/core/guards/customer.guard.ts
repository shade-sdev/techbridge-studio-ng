import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { CustomerAuthService, safeReturnUrl } from '../services/customer-auth.service';

/** Signed-in shoppers only; others go to sign-in and come back afterwards. */
export const customerGuard: CanActivateFn = (_route, state) => {
  const auth = inject(CustomerAuthService);
  return auth.isLoggedIn()
    ? true
    : inject(Router).createUrlTree(['/account/login'], { queryParams: { returnUrl: state.url } });
};

/** Keeps a signed-in shopper off the sign-in and register pages. */
export const customerGuestGuard: CanActivateFn = (route) => {
  const auth = inject(CustomerAuthService);
  return auth.isLoggedIn() ? inject(Router).parseUrl(safeReturnUrl(route.queryParamMap.get('returnUrl'))) : true;
};
