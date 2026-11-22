import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { GameError } from '../games/game.service.js';
import { authRepository } from './auth.repository.js';
import { toAuthenticatedAccount, toPublicAccount, type AccountUser } from './auth.types.js';

const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
let dummyPasswordHash: Promise<string> | undefined;

function deriveKey(password: string, salt: Buffer, length: number, options: { N: number; r: number; p: number; maxmem: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, length, options, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

function sessionHash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(password, salt, 64, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$8$1$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [algorithm, cost, blockSize, parallelism, saltHex, hashHex] = stored.split('$');
  if (algorithm !== 'scrypt' || !cost || !blockSize || !parallelism || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await deriveKey(password, Buffer.from(saltHex, 'hex'), expected.length, {
    N: Number(cost), r: Number(blockSize), p: Number(parallelism), maxmem: 64 * 1024 * 1024,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function cleanRegistration(input: { username?: unknown; password?: unknown; confirmPassword?: unknown }) {
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const confirmPassword = typeof input.confirmPassword === 'string' ? input.confirmPassword : '';
  if (!/^[a-z0-9_]{3,24}$/.test(username)) throw new GameError('Use a username between 3 and 24 characters with letters, numbers, or underscores.');
  if (password.length < 6 || password.length > 128) throw new GameError('Use a password between 6 and 128 characters.');
  if (password !== confirmPassword) throw new GameError('Password confirmation does not match.');
  return { username, password };
}

async function createSession(user: AccountUser): Promise<string> {
  await authRepository.deleteExpiredSessions();
  const token = randomBytes(32).toString('base64url');
  await authRepository.createSession(sessionHash(token), user.id, new Date(Date.now() + SESSION_LIFETIME_MS));
  return token;
}

export async function register(input: { username?: unknown; password?: unknown; confirmPassword?: unknown }) {
  const values = cleanRegistration(input);
  const now = new Date().toISOString();
  const user: AccountUser = {
    id: randomUUID(),
    username: values.username,
    passwordHash: await hashPassword(values.password),
    createdAt: now,
  };
  try {
    await authRepository.createUser(user);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      throw new GameError('That username is already registered. Sign in with it and your existing password.', 409);
    }
    throw error;
  }
  return { user: toPublicAccount(user), sessionToken: await createSession(user) };
}

export async function verifyContact(_input: unknown): Promise<never> {
  throw new GameError('Account verification is no longer required.', 410);
}

export async function resendVerification(_input: unknown): Promise<void> {
  // Verification is no longer required for account access. Keep this endpoint
  // as a harmless compatibility response for clients from older deployments.
}

export async function requestPasswordReset(_input: unknown): Promise<void> {
  throw new GameError('Password reset is not available for username accounts.', 410);
}

export async function resetPassword(_input: unknown): Promise<void> {
  throw new GameError('Password reset is not available for username accounts.', 410);
}

export async function findUsername(username: unknown) {
  const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
  if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) return null;
  const user = await authRepository.getUserByUsername(cleanUsername);
  return user ? toPublicAccount(user) : null;
}

export async function login(input: { username?: unknown; identifier?: unknown; password?: unknown }) {
  const rawIdentifier = typeof input.username === 'string' ? input.username : input.identifier;
  const username = typeof rawIdentifier === 'string' ? rawIdentifier.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const user = await authRepository.getUserByUsername(username);
  dummyPasswordHash ??= hashPassword('not-a-real-account-password');
  const matches = await passwordMatches(password, user?.passwordHash ?? await dummyPasswordHash);
  if (!user || !matches) throw new GameError('Username or password is incorrect.', 401);
  return { user: toAuthenticatedAccount(user), sessionToken: await createSession(user) };
}

export async function getSessionUser(token: string) {
  const user = await authRepository.getSessionUser(sessionHash(token));
  return user ? toAuthenticatedAccount(user) : null;
}

export async function logout(token: string): Promise<void> {
  await authRepository.deleteSession(sessionHash(token));
}

export function sessionLifetimeMs(): number {
  return SESSION_LIFETIME_MS;
}
