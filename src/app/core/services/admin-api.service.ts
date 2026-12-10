import { Service, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  AdminCategory,
  AdminOrder,
  AdminProduct,
  AdminProductInput,
  CategoryInput,
  NewOrderInput,
  OrderDetailsInput,
  OrderLineInput,
  OrderUpdate,
  StaffInput,
  AdminCustomer,
  AdminCustomerInput,
  StaffMember,
} from '../../shared/models/admin.models';
import { AdminPage, CompanySettings, OrderNumberSequence, PageInput } from '../../shared/models/site.models';

/** Backoffice writes. Reads use httpResource in the pages; these return promises for submit handlers. */
@Service()
export class AdminApi {
  private readonly http = inject(HttpClient);

  createProduct(input: AdminProductInput): Promise<AdminProduct> {
    return firstValueFrom(this.http.post<AdminProduct>('/api/admin/products', input));
  }

  updateProduct(id: string, input: AdminProductInput): Promise<AdminProduct> {
    return firstValueFrom(this.http.put<AdminProduct>(`/api/admin/products/${id}`, input));
  }

  /** Adds (or with a negative delta, removes) units. Returns the new stock level. */
  async adjustStock(id: string, delta: number): Promise<number> {
    const { stock } = await firstValueFrom(this.http.post<{ stock: number }>(`/api/admin/products/${id}/stock`, { delta }));
    return stock;
  }

  /** Deletes the product and its photos. Past orders keep their own copy of the line. */
  deleteProduct(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/admin/products/${id}`));
  }

  // ── orders ──

  createOrder(input: NewOrderInput): Promise<AdminOrder> {
    return firstValueFrom(this.http.post<AdminOrder>('/api/admin/orders', input));
  }

  /** Status / payment transitions. */
  updateOrder(id: string, change: OrderUpdate): Promise<AdminOrder> {
    return firstValueFrom(this.http.patch<AdminOrder>(`/api/admin/orders/${id}`, change));
  }

  /** Customer, address, payment method and notes. */
  updateOrderDetails(id: string, input: OrderDetailsInput): Promise<AdminOrder> {
    return firstValueFrom(this.http.put<AdminOrder>(`/api/admin/orders/${id}`, input));
  }

  /** Replaces the lines of a pending, unpaid order; totals are recalculated server-side. */
  updateOrderItems(id: string, items: OrderLineInput[]): Promise<AdminOrder> {
    return firstValueFrom(this.http.put<AdminOrder>(`/api/admin/orders/${id}/items`, { items }));
  }

  deleteOrder(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/admin/orders/${id}`));
  }

  // ── categories ──

  // ── settings & pages ──

  saveCompanySettings(input: CompanySettings): Promise<CompanySettings> {
    return firstValueFrom(this.http.put<CompanySettings>('/api/admin/settings', input));
  }

  setNextOrderNumber(nextNumber: number): Promise<OrderNumberSequence> {
    return firstValueFrom(this.http.put<OrderNumberSequence>('/api/admin/settings/order-number', { nextNumber }));
  }

  createPage(input: PageInput): Promise<AdminPage> {
    return firstValueFrom(this.http.post<AdminPage>('/api/admin/pages', input));
  }

  updatePage(id: string, input: PageInput): Promise<AdminPage> {
    return firstValueFrom(this.http.put<AdminPage>(`/api/admin/pages/${id}`, input));
  }

  deletePage(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/admin/pages/${id}`));
  }

  createCategory(input: CategoryInput): Promise<AdminCategory> {
    return firstValueFrom(this.http.post<AdminCategory>('/api/admin/categories', input));
  }

  updateCategory(id: string, input: CategoryInput): Promise<AdminCategory> {
    return firstValueFrom(this.http.put<AdminCategory>(`/api/admin/categories/${id}`, input));
  }

  /** Products in the category stay, uncategorised. Resolves with how many that was. */
  deleteCategory(id: string): Promise<{ uncategorized: number }> {
    return firstValueFrom(this.http.delete<{ uncategorized: number }>(`/api/admin/categories/${id}`));
  }

  /** `ids`: every category, in the new display order. */
  reorderCategories(ids: string[]): Promise<AdminCategory[]> {
    return firstValueFrom(this.http.put<AdminCategory[]>('/api/admin/categories/order', { ids }));
  }

  // ── staff accounts (admins only) ──

  createStaff(input: StaffInput): Promise<StaffMember> {
    return firstValueFrom(this.http.post<StaffMember>('/api/admin/staff', input));
  }

  updateStaff(id: string, input: StaffInput): Promise<StaffMember> {
    return firstValueFrom(this.http.put<StaffMember>(`/api/admin/staff/${id}`, input));
  }

  /** They lose access on their next request. */
  deleteStaff(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/admin/staff/${id}`));
  }

  updateCustomer(id: string, input: AdminCustomerInput): Promise<AdminCustomer> {
    return firstValueFrom(this.http.put<AdminCustomer>(`/api/admin/customers/${id}`, input));
  }

  /** Removes the account and sign-in; their orders are kept (unlinked). */
  deleteCustomer(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/admin/customers/${id}`));
  }
}

/** The API's `{ error }` message, or a fallback (network failure, 500…). */
export function adminErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const msg = err instanceof HttpErrorResponse ? err.error?.error : err instanceof Error ? err.message : null;
  return typeof msg === 'string' && msg ? msg : fallback;
}

/** The form field the API rejected, when it said. */
export function adminErrorField(err: unknown): string | null {
  const f = err instanceof HttpErrorResponse ? err.error?.field : null;
  return typeof f === 'string' ? f : null;
}
