import { Routes } from '@angular/router';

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
        title: 'Catalog',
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
        path: 'orders/:id',
        title: 'Order confirmed',
        loadComponent: () => import('./order-confirmation/order-confirmation').then((m) => m.OrderConfirmation),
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
