import { Service, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap } from 'rxjs/operators';
import { AuthUser, LoginResponse } from '../../shared/models/auth.models';

export type LogoutReason = 'manual' | 'expired' | 'unauthorized';

/** Backoffice session: a signed token from /api/auth/login kept in localStorage (same as wedding-inviter). */
@Service()
export class AuthService {
  private static readonly TOKEN_KEY = 'tb_admin_token';
  private static readonly USER_KEY = 'tb_admin_user';

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly _token = signal<string | null>(null);
  private readonly _user = signal<AuthUser | null>(null);

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => !!this._token());
  /** Can create / edit / delete. Hides write controls for viewers — the API enforces it regardless. */
  readonly canEdit = computed(() => this._user()?.role === 'admin');
  readonly initials = computed(() =>
    (this._user()?.name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );

  constructor() {
    const stored = readStorage(AuthService.TOKEN_KEY);
    if (stored && !isExpired(stored)) {
      this._token.set(stored);
      this._user.set(parseUser(readStorage(AuthService.USER_KEY)));
    } else if (stored) {
      this.clearStorage();
    }
  }

  login(email: string, password: string) {
    return this.http.post<LoginResponse>('/api/auth/login', { email, password }).pipe(
      tap(({ token, user }) => {
        writeStorage(AuthService.TOKEN_KEY, token);
        writeStorage(AuthService.USER_KEY, JSON.stringify(user));
        this._token.set(token);
        this._user.set(user);
      }),
    );
  }

  /**
   * Re-reads the signed-in account (name and role may have been changed by another admin).
   * A blocked or deleted account gets a 401 here, which the interceptor turns into a logout.
   */
  refresh(): void {
    if (!this._token()) return;
    this.http.get<AuthUser>('/api/admin/me').subscribe({ next: (user) => this.setUser(user), error: () => undefined });
  }

  /** After editing your own account. */
  setUser(user: AuthUser): void {
    const next: AuthUser = { id: user.id, email: user.email, name: user.name, role: user.role };
    writeStorage(AuthService.USER_KEY, JSON.stringify(next));
    this._user.set(next);
  }

  logout(reason: LogoutReason = 'manual'): void {
    this.clearStorage();
    this._token.set(null);
    this._user.set(null);
    this.router.navigate(['/admin/login'], reason !== 'manual' ? { state: { sessionExpired: true } } : undefined);
  }

  private clearStorage(): void {
    removeStorage(AuthService.TOKEN_KEY);
    removeStorage(AuthService.USER_KEY);
  }
}

// ── helpers (storage can throw in private mode / blocked cookies) ────────────

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* session just won't survive a reload */
  }
}
function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}

function parseUser(raw: string | null): AuthUser | null {
  try {
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

/** Decode the token body and check `exp` (epoch ms, matching api/_auth.ts). */
function isExpired(token: string): boolean {
  try {
    const body = token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(body)) as { exp?: unknown };
    return typeof payload.exp !== 'number' || payload.exp < Date.now();
  } catch {
    return true;
  }
}
