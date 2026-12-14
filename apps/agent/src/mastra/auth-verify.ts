import { jwtVerify } from 'jose';
import { JWT_SECRET } from './config';

const secret = new TextEncoder().encode(JWT_SECRET);

export type AuthUser = { id: string; email: string };

export async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    return { id: String(payload.sub ?? ''), email: String(payload.email ?? '') };
  } catch {
    return null;
  }
}
