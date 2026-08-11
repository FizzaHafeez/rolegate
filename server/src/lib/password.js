import bcrypt from 'bcryptjs';

const ROUNDS = 12;

export const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);

export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

/**
 * Constant-ish work even when the account does not exist, so response timing
 * does not reveal which emails are registered.
 */
const DUMMY_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEe.LDaLGZoW3Zc0m0k0v0Bq1sGrBjJdZgi';
export const burnCycles = () => bcrypt.compare('not-a-real-password', DUMMY_HASH);
