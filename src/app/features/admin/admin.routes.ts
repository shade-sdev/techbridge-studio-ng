import { Routes } from '@angular/router';
import { adminGuard, guestGuard, staffGuard } from '../../core/guards/auth.guard';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';

export const adminRoutes: Routes = [
  {
    path: 'login',
    title: 'Sign in',
    canActivate: [guestGuard],
    loadComponent: () => import('./login/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivate: [staffGuard],
    loadComponent: () => import('./admin-layout/admin-layout').then((m) => m.AdminLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Operations overview',
        loadComponent: () => import('./overview/overview').then((m) => m.Overview),
      },
      {
        path: 'orders',
        title: 'Orders',
        loadComponent: () => import('./orders/orders').then((m) => m.Orders),
      },
      {
        path: 'orders/new',
        title: 'New order',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./order-editor/order-editor').then((m) => m.OrderEditor),
      },
      {
        path: 'orders/:id/edit',
        title: 'Edit order',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./order-editor/order-editor').then((m) => m.OrderEditor),
      },
      {
        path: 'orders/:id',
        title: 'Order',
        loadComponent: () => import('./order-detail/order-detail').then((m) => m.OrderDetail),
      },
      {
        path: 'inventory',
        title: 'Inventory',
        loadComponent: () => import('./inventory/inventory').then((m) => m.Inventory),
      },
      {
        path: 'inventory/new',
        title: 'Add product',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./product-editor/product-editor').then((m) => m.ProductEditor),
      },
      {
        path: 'inventory/:id',
        title: 'Edit product',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./product-editor/product-editor').then((m) => m.ProductEditor),
      },
      {
        path: 'categories',
        title: 'Categories',
        loadComponent: () => import('./categories/categories').then((m) => m.Categories),
      },
      {
        path: 'categories/new',
        title: 'Add category',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./category-editor/category-editor').then((m) => m.CategoryEditor),
      },
      {
        path: 'categories/:id',
        title: 'Edit category',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./category-editor/category-editor').then((m) => m.CategoryEditor),
      },
      {
        path: 'customers',
        title: 'Customers',
        loadComponent: () => import('./customers/customers').then((m) => m.Customers),
      },
      {
        path: 'customers/:id',
        title: 'Customer',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./customer-editor/customer-editor').then((m) => m.CustomerEditor),
      },
      // Editors sit beside the Settings tabs (they have their own header and back link).
      {
        path: 'settings/pages/new',
        title: 'Add page',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./page-editor/page-editor').then((m) => m.PageEditor),
      },
      {
        path: 'settings/pages/:id',
        title: 'Edit page',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./page-editor/page-editor').then((m) => m.PageEditor),
      },
      {
        path: 'settings/users/new',
        title: 'Add user',
        canActivate: [adminGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./user-editor/user-editor').then((m) => m.UserEditor),
      },
      {
        path: 'settings/users/:id',
        title: 'Edit user',
        canActivate: [adminGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./user-editor/user-editor').then((m) => m.UserEditor),
      },
      {
        path: 'settings',
        loadComponent: () => import('./settings/settings').then((m) => m.Settings),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'company' },
          {
            path: 'company',
            title: 'Company details',
            canDeactivate: [unsavedChangesGuard],
            loadComponent: () => import('./company-settings/company-settings').then((m) => m.CompanySettings),
          },
          {
            path: 'pages',
            title: 'Pages',
            loadComponent: () => import('./pages/pages').then((m) => m.Pages),
          },
          {
            path: 'users',
            title: 'Users',
            canActivate: [adminGuard],
            loadComponent: () => import('./users/users').then((m) => m.Users),
          },
        ],
      },
      // Old addresses (before Users moved under Settings).
      { path: 'users', pathMatch: 'full', redirectTo: 'settings/users' },
      { path: 'users/:id', redirectTo: 'settings/users/:id' },
      { path: '**', redirectTo: '' },
    ],
  },
];
