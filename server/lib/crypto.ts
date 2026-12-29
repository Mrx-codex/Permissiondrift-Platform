import crypto from 'node:crypto';
import { logStructured } from './logger.ts';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export interface EncryptedEnvelope {
  keyId: string;
  algorithm: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

const globalKeyStore = globalThis as typeof globalThis & {
  __pdEphemeralKey?: Buffer;
  __pdWarnedEphemeralKey?: boolean;
};

export function isPersistentEncryptionConfigured(): boolean {
  const hex = process.env['ENCRYPTION_MASTER_KEY'];
  return Boolean(hex && /^[0-9a-fA-F]{64}$/.test(hex));
}

function getMasterKey(): { key: Buffer; keyId: string } {
  const envHex = process.env['ENCRYPTION_MASTER_KEY'];
  if (envHex && /^[0-9a-fA-F]{64}$/.test(envHex)) {
    const key = Buffer.from(envHex, 'hex');
    const keyId = `env-${crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)}`;
    return { key, keyId };
  }

  if (!globalKeyStore.__pdEphemeralKey) {
    globalKeyStore.__pdEphemeralKey = crypto.randomBytes(32);
    if (!globalKeyStore.__pdWarnedEphemeralKey) {
      globalKeyStore.__pdWarnedEphemeralKey = true;
      logStructured('warn', 'ENCRYPTION_MASTER_KEY not configured; using ephemeral in-memory AES-256-GCM key for this process lifetime.');
    }
  }
  const key = globalKeyStore.__pdEphemeralKey;
  const keyId = `ephemeral-${crypto.createHash('sha256').update(key).digest('hex').slice(0, 8)}`;
  return { key, keyId };
}

export function encryptSecret(plaintext: string): EncryptedEnvelope {
  const { key, keyId } = getMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    keyId,
    algorithm: ALGORITHM,
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptSecret(envelope: EncryptedEnvelope): string {
  const { key, keyId } = getMasterKey();
  if (envelope.algorithm !== ALGORITHM) {
    throw new Error('Unsupported encryption algorithm.');
  }
  if (envelope.keyId !== keyId) {
    throw new Error('Encryption key rotation mismatch; reconnect the identity provider.');
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function computeCanonicalHash(data: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(data), 'utf8').digest('hex');
}
