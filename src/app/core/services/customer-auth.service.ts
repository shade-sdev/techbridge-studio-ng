import { Service, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CustomerAuthResponse, CustomerProfile, RegisterRequest } from '../../shared/models/account.models';

/**
 * Shopper session: a customer token from /api/account (never valid for the backoffice) kept in
 * localStorage. Separate from AuthService (staff) so the two sessions can't mix.
 */
@Service()
export class CustomerAuthService {
  private static readonly TOKEN_KEY = 'tb_customer_token';
  private static readonly USER_KEY = 'tb_customer';

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly _token = signal<string | null>(null);
  private readonly _customer = signal<CustomerProfile | null>(null);

  readonly token = this._token.asReadonly();
  readonly customer = this._customer.asReadonly();
  readonly isLoggedIn = computed(() => !!this._token());
  readonly firstName = computed(() => this._customer()?.name.split(/\s+/)[0] ?? '');

  constructor() {
    const stored = read(CustomerAuthService.TOKEN_KEY);
    if (stored && !isExpired(stored)) {
      this._token.set(stored);
      this._customer.set(parse(read(CustomerAuthService.USER_KEY)));
    } else if (stored) {
      this.clear();
    }
  }

  async login(email: string, password: string): Promise<void> {
    this.start(await firstValueFrom(this.http.post<CustomerAuthResponse>('/api/account/login', { email, password })));
  }

  async register(input: RegisterRequest): Promise<void> {
    this.start(await firstValueFrom(this.http.post<CustomerAuthResponse>('/api/account/register', input)));
  }

  /** After a profile edit, or to pick up changes; a 401 here signs out (interceptor). */
  setCustomer(customer: CustomerProfile): void {
    write(CustomerAuthService.USER_KEY, JSON.stringify(customer));
    this._customer.set(customer);
  }

  /** `expired`: the server refused the token (blocked, deleted or timed out) — explain on the sign-in page. */
  logout(reason: 'manual' | 'expired' = 'manual', returnUrl?: string): void {
    this.clear();
    this._token.set(null);
    this._customer.set(null);
    if (reason === 'expired') {
      this.router.navigate(['/account/login'], {
        queryParams: returnUrl ? { returnUrl } : {},
        state: { sessionExpired: true },
      });
    }
  }

  private start({ token, customer }: CustomerAuthResponse): void {
    write(CustomerAuthService.TOKEN_KEY, token);
    this._token.set(token);
    this.setCustomer(customer);
  }

  private clear(): void {
    remove(CustomerAuthService.TOKEN_KEY);
    remove(CustomerAuthService.USER_KEY);
  }
}

/** Only same-site paths, so ?returnUrl= can't send people to another website after signing in. */
export function safeReturnUrl(url: string | null | undefined, fallback = '/account'): string {
  return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\') ? url : fallback;
}

// ── storage helpers (storage can throw in private mode) ──

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* session just won't survive a reload */
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}
function parse(raw: string | null): CustomerProfile | null {
  try {
    return raw ? (JSON.parse(raw) as CustomerProfile) : null;
  } catch {
    return null;
  }
}
function isExpired(token: string): boolean {
  try {
    const body = token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(body)) as { exp?: unknown };
    return typeof payload.exp !== 'number' || payload.exp < Date.now();
  } catch {
    return true;
  }
}
