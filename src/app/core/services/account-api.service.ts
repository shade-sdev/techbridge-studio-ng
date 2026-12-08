import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CustomerProfile, ProfileUpdate } from '../../shared/models/account.models';

/** Shopper account writes (/api/account). Reads use httpResource in the pages. */
@Service()
export class AccountApi {
  private readonly http = inject(HttpClient);

  updateProfile(input: ProfileUpdate): Promise<CustomerProfile> {
    return firstValueFrom(this.http.put<CustomerProfile>('/api/account/me', input));
  }

  changePassword(currentPassword: string, newPassword: string): Promise<unknown> {
    return firstValueFrom(this.http.put('/api/account/password', { currentPassword, newPassword }));
  }

  /** Orders are kept (they hold their own copy of the details); the account and sign-in are removed. */
  deleteAccount(password: string): Promise<unknown> {
    return firstValueFrom(this.http.delete('/api/account/me', { body: { password } }));
  }
}
