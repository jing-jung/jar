// AES-256-GCM + PBKDF2-SHA256 편지 봉인 (Web Crypto API)
// 편지 원문과 복호화 비밀번호는 이 파일과 저장소의 어디에도 두지 않습니다.
//
// 암호문 교체:
//   node scripts/encrypt-letter.mjs
//   또는  node scripts/encrypt-letter.mjs --file 편지파일.txt --write
// 비밀번호는 게임 밖에서만 전달합니다. 코드, HTML, 환경 변수, 커밋에 적지 않습니다.

const MIN_ITERATIONS = 100000;
const DEFAULT_ITERATIONS = 600000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const AAD_TEXT = 'BROKEN_PORCELAIN_LETTER_V1';

// <ENCRYPTED_PAYLOAD>
export const ENCRYPTED_PAYLOAD = {
  "v": 1,
  "alg": "AES-256-GCM",
  "kdf": "PBKDF2-SHA256",
  "iterations": 600000,
  "salt": "u/KYGo6xyMjN2fETTcp6Wg==",
  "iv": "0sFUlepAQTWNH8WT",
  "ciphertext": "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"
};
// </ENCRYPTED_PAYLOAD>

function getCrypto() {
  const c = globalThis.crypto;
  if (!c || !c.subtle || !c.getRandomValues) {
    throw new Error('WEB_CRYPTO_UNAVAILABLE');
  }
  return c;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64)) {
    throw new Error('INVALID_PAYLOAD');
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(password, saltBytes, iterations, usages) {
  const cryptoObj = getCrypto();
  const keyMaterial = await cryptoObj.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return cryptoObj.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

function assertPayloadShape(payload) {
  if (
    !payload ||
    payload.v !== 1 ||
    payload.alg !== 'AES-256-GCM' ||
    payload.kdf !== 'PBKDF2-SHA256' ||
    !Number.isInteger(payload.iterations) ||
    payload.iterations < MIN_ITERATIONS ||
    typeof payload.salt !== 'string' ||
    typeof payload.iv !== 'string' ||
    typeof payload.ciphertext !== 'string'
  ) {
    throw new Error('INVALID_PAYLOAD');
  }
  if (payload.salt === '' && payload.iv === '' && payload.ciphertext === '') {
    throw new Error('PAYLOAD_NOT_CONFIGURED');
  }
}

/**
 * 평문을 비밀번호로 암호화해 ENCRYPTED_PAYLOAD 객체를 만듭니다.
 * 반환값에는 비밀번호와 평문이 들어 있지 않습니다.
 */
export async function encryptLetter(plainText, password, iterations = DEFAULT_ITERATIONS) {
  if (typeof plainText !== 'string' || plainText.length === 0) {
    throw new Error('EMPTY_PLAINTEXT');
  }
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('EMPTY_PASSWORD');
  }
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS) {
    throw new Error('WEAK_KDF');
  }

  const cryptoObj = getCrypto();
  const salt = cryptoObj.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = cryptoObj.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesGcmKey(password, salt, iterations, ['encrypt']);
  const encryptedBuf = await cryptoObj.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(AAD_TEXT),
    },
    key,
    new TextEncoder().encode(plainText)
  );

  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

/**
 * 79개 파편이 모두 맞춰진 뒤에만 비밀번호로 암호문을 인증 복호화합니다.
 * 비밀번호가 다르거나 암호문이 바뀌면 AES-GCM 검증이 실패합니다.
 */
export async function decryptLetter(
  placedCount,
  totalPieces,
  password,
  payload = ENCRYPTED_PAYLOAD
) {
  if (placedCount < totalPieces) {
    throw new Error('PUZZLE_INCOMPLETE');
  }
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('EMPTY_PASSWORD');
  }

  assertPayloadShape(payload);

  const salt = base64ToBytes(payload.salt);
  const iv = base64ToBytes(payload.iv);
  const ciphertext = base64ToBytes(payload.ciphertext);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < GCM_TAG_BYTES) {
    throw new Error('INVALID_PAYLOAD');
  }

  const key = await deriveAesGcmKey(password, salt, payload.iterations, ['decrypt']);

  try {
    const decryptedBuf = await getCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(AAD_TEXT),
      },
      key,
      ciphertext
    );
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(decryptedBuf);
    if (!decoded) {
      throw new Error('DECRYPT_FAILED');
    }
    return decoded;
  } catch (err) {
    if (err && err.message === 'WEB_CRYPTO_UNAVAILABLE') {
      throw err;
    }
    throw new Error('DECRYPT_FAILED');
  }
}
