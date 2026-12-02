import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

function constantTimeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export async function verifyAdminPassword(input: {
  submittedPassword: string;
  storedPassword?: string;
  bootstrapPassword: string;
}) {
  const { submittedPassword, storedPassword, bootstrapPassword } = input;
  if (storedPassword) {
    if (storedPassword.startsWith('$2a$') || storedPassword.startsWith('$2b$')) {
      return bcrypt.compare(submittedPassword, storedPassword);
    }
    return constantTimeEqual(submittedPassword, storedPassword);
  }
  return constantTimeEqual(submittedPassword, bootstrapPassword);
}

export async function hashInitialAdminPassword(bootstrapPassword: string) {
  return bcrypt.hash(bootstrapPassword, 10);
}
