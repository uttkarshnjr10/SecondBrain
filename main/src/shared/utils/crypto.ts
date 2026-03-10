import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { env } from '../../config/env.js';

/**
 * Encryption and decryption utilities using AES-256-GCM.
 * Used exclusively for broker credentials stored in the database.
 * 
 * Security properties:
 * - AES-256-GCM (authenticated encryption with associated data)
 * - Random IV (initialization vector) for each encryption
 * - Authentication tag prevents tampering
 * - Key is 32 bytes (256 bits) from ENCRYPTION_KEY env var
 */

const ALGORITHM = 'aes-256-gcm' as const;
const IV_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16 as const; // 128 bits — used for authTag validation

/**
 * Encryption key as Buffer.
 * Converted once from hex string to avoid repeated conversions.
 */
const ENCRYPTION_KEY_BUFFER = Buffer.from(env.ENCRYPTION_KEY, 'hex');

/**
 * Encrypted data structure.
 * Contains all components needed for decryption.
 */
interface EncryptedData {
  iv: string; // hex-encoded initialization vector
  authTag: string; // hex-encoded authentication tag
  encrypted: string; // hex-encoded ciphertext
}

/**
 * Encrypt sensitive data (broker credentials).
 * 
 * @param plaintext - The sensitive data to encrypt
 * @returns Encrypted data structure with IV and auth tag
 * 
 * @example
 * const credentials = { api_key: 'key', api_secret: 'secret' };
 * const encrypted = encrypt(JSON.stringify(credentials));
 * // Store encrypted in database
 */
export const encrypt = (plaintext: string): EncryptedData => {
  try {
    // Generate random IV for each encryption (never reuse)
    const iv = randomBytes(IV_LENGTH);

    // Create cipher
    const cipher = createCipheriv(ALGORITHM, ENCRYPTION_KEY_BUFFER, iv, { authTagLength: AUTH_TAG_LENGTH });

    // Encrypt
    let encrypted = cipher.update(plaintext, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    // Get authentication tag (prevents tampering)
    const authTag = cipher.getAuthTag();

    return {
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      encrypted
    };
  } catch (error) {
    throw new Error(
      `Encryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

/**
 * Decrypt encrypted data.
 * 
 * @param encryptedData - The encrypted data structure
 * @returns Decrypted plaintext
 * @throws {Error} If decryption fails or authentication tag is invalid
 * 
 * @example
 * const decrypted = decrypt(encrypted);
 * const credentials = JSON.parse(decrypted);
 */
export const decrypt = (encryptedData: EncryptedData): string => {
  try {
    // Convert hex strings back to buffers
    const iv = Buffer.from(encryptedData.iv, 'hex');
    const authTag = Buffer.from(encryptedData.authTag, 'hex');

    // Create decipher
    const decipher = createDecipheriv(ALGORITHM, ENCRYPTION_KEY_BUFFER, iv);

    // Set authentication tag (must be done before decryption)
    decipher.setAuthTag(authTag);

    // Decrypt
    let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    // Authentication tag validation failure or decryption error
    throw new Error(
      `Decryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

/**
 * Serialize encrypted data for database storage.
 * Converts to JSON string for storage in JSONB column.
 * 
 * @param encryptedData - The encrypted data structure
 * @returns JSON string safe for database storage
 */
export const serializeEncrypted = (encryptedData: EncryptedData): string => {
  return JSON.stringify(encryptedData);
};

/**
 * Deserialize encrypted data from database.
 * Parses JSON string back to encrypted data structure.
 * 
 * @param serialized - JSON string from database
 * @returns Encrypted data structure
 */
export const deserializeEncrypted = (serialized: string): EncryptedData => {
  try {
    const parsed = JSON.parse(serialized) as EncryptedData;
    
    // Validate structure
    if (!parsed.iv || !parsed.authTag || !parsed.encrypted) {
      throw new Error('Invalid encrypted data structure');
    }

    return parsed;
  } catch (error) {
    throw new Error(
      `Failed to parse encrypted data: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
};

/**
 * Convenience function to encrypt and serialize in one step.
 * Use when storing broker credentials in the database.
 * 
 * @param plaintext - The sensitive data to encrypt
 * @returns Serialized encrypted data ready for database storage
 */
export const encryptForStorage = (plaintext: string): string => {
  return serializeEncrypted(encrypt(plaintext));
};

/**
 * Convenience function to deserialize and decrypt in one step.
 * Use when retrieving broker credentials from the database.
 * 
 * @param serialized - Serialized encrypted data from database
 * @returns Decrypted plaintext
 */
export const decryptFromStorage = (serialized: string): string => {
  return decrypt(deserializeEncrypted(serialized));
};
