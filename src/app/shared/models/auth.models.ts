/** 'admin' can change everything; 'viewer' is read-only (the API refuses its writes). Mirrors api/_auth.ts. */
export type StaffRole = 'admin' | 'viewer';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}
