import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';

export const createToken = () => randomBytes(32).toString('hex');
export const hashToken = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export const hashPassword = (value: string) =>
  argon2.hash(value, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
export const verifyPassword = (hash: string, value: string) =>
  argon2.verify(hash, value);
export function equalToken(a: string, b: string) {
  const left = Buffer.from(hashToken(a));
  const right = Buffer.from(hashToken(b));
  return timingSafeEqual(left, right);
}
