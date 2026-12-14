import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = String(stored).split(':');
  if (parts.length !== 2) return false;
  const check = scryptSync(password, parts[0], 64);
  const target = Buffer.from(parts[1], 'hex');
  return check.length === target.length && timingSafeEqual(check, target);
}
