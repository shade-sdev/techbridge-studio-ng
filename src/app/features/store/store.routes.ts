import { Routes } from '@angular/router';
import { customerGuard, customerGuestGuard } from '../../core/guards/customer.guard';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';

export const storeRoutes: Routes = [
  {
    // Own task-flow header (no store nav), per the checkout mockup.
    path: 'checkout',
    title: 'Checkout',
    loadComponent: () => import('./checkout/checkout').then((m) => m.Checkout),
  },
  {
    path: '',
    loadComponent: () => import('./store-layout/store-layout').then((m) => m.StoreLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./home/home').then((m) => m.Home),
      },
      {
        path: 'catalog',
        title: 'Catalogue',
        data: { description: 'Browse electronic components, test & measurement equipment, power supplies and tools. Filter by category and check live stock.' },
        loadComponent: () => import('./catalog/catalog').then((m) => m.Catalog),
      },
      {
        // Title, description and structured data are set by the page once the product loads.
        path: 'products/:slug',
        data: { managesSeo: true },
        loadComponent: () => import('./product-detail/product-detail').then((m) => m.ProductDetail),
      },
      {
        // Privacy policy, terms… (Settings → Pages). Title and description are set once the page loads.
        path: 'pages/:slug',
        data: { managesSeo: true },
        loadComponent: () => import('./info-page/info-page').then((m) => m.InfoPage),
      },
      {
        path: 'orders/:id',
        title: 'Order confirmed',
        loadComponent: () => import('./order-confirmation/order-confirmation').then((m) => m.OrderConfirmation),
      },
      {
        path: 'account/login',
        title: 'Sign in',
        canActivate: [customerGuestGuard],
        loadComponent: () => import('../account/account-login/account-login').then((m) => m.AccountLogin),
      },
      {
        path: 'account/register',
        title: 'Create an account',
        canActivate: [customerGuestGuard],
        loadComponent: () => import('../account/account-register/account-register').then((m) => m.AccountRegister),
      },
      {
        path: 'account',
        canActivate: [customerGuard],
        loadComponent: () => import('../account/account-shell/account-shell').then((m) => m.AccountShell),
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: 'Your orders',
            loadComponent: () => import('../account/account-orders/account-orders').then((m) => m.AccountOrders),
          },
          {
            path: 'orders/:id',
            title: 'Order details',
            loadComponent: () => import('../account/account-order/account-order').then((m) => m.AccountOrder),
          },
          {
            path: 'profile',
            title: 'Profile & security',
            canDeactivate: [unsavedChangesGuard],
            loadComponent: () => import('../account/account-profile/account-profile').then((m) => m.AccountProfile),
          },
        ],
      },
      {
        path: '**',
        title: 'Page not found',
        data: { noindex: true },
        loadComponent: () => import('../../shared/components/not-found/not-found').then((m) => m.NotFound),
      },
    ],
  },
];
