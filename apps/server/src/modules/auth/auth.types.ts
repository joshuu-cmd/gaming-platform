export type VerificationPurpose = 'verify_email' | 'verify_phone' | 'reset_password';

export interface AccountUser {
  id: string;
  username: string;
  passwordHash: string;
  createdAt: string;
}

export interface PublicAccountUser {
  id: string;
  username: string;
}

export interface AuthenticatedAccount {
  id: string;
  username: string;
}

export function toPublicAccount(user: AccountUser): PublicAccountUser {
  return { id: user.id, username: user.username };
}

export function toAuthenticatedAccount(user: AccountUser): AuthenticatedAccount {
  return { id: user.id, username: user.username };
}

declare global {
  namespace Express {
    interface Request {
      account?: AuthenticatedAccount;
    }
  }
}
