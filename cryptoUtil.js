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
  v: 1,
  alg: 'AES-256-GCM',
  kdf: 'PBKDF2-SHA256',
  iterations: 600000,
  salt: '',
  iv: '',
  ciphertext: '',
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
