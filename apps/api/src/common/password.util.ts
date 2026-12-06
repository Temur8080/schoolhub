import { createHash } from 'crypto';
import * as bcrypt from 'bcrypt';
export async function hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, 10);
}
export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
}
export function normalizeLogin(login: string): string {
    return login.trim().toLowerCase();
}

/** Parol o‘zgarsa eski JWT'lar bekor bo‘lishi uchun parol hashidan qisqa iz (token `pv` maydoni). */
export function passwordFingerprint(passwordHash: string | null | undefined): string {
    return createHash('sha256').update(passwordHash ?? '').digest('hex').slice(0, 16);
}
