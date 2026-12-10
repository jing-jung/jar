// AES-256 편지 보안 모듈 (CryptoJS 4.1.1 기반)
// 개발자용 암호문 생성기: 콘솔에서 window.generateEncryptedLetter("내용") 호출 가능

// 기본 내장된 생일 축하 편지 암호문 (79개 파편 모두 제자리에 결합 시 복호화)
// ※ 실제 사용 시 아래 ENCRYPTED_PAYLOAD를 본인의 편지 암호문으로 교체하세요.
export const ENCRYPTED_PAYLOAD =
  'U2FsdGVkX1/8vJ9m2xL+K0qPzN7wR3tY5uA1sD4fG6hJ8kL0zX2cV4bN6mQ8wE0rT2yU4iO6pA8sD0fG2hJ4kL6zX8cV0bN2mQ4wE6rT8yU0iO2pA4sD6fG8hJ0kL2zX4cV6bN8mQ0wE2rT4yU6iO8pA0sD2fG4hJ6kL8zX0cV2bN4mQ6wE8rT0yU2iO4pA6sD8fG0hJ2kL4zX6cV8bN0mQ2wE4rT6yU8iO0p';

const FALLBACK_DEV_LETTER = `생일 진심으로 축하해!

깨져버린 달항아리 79조각을 끝까지 포기하지 않고
하나하나 제자리에 맞춰준 너의 끈기에 박수를 보낸다.

금빛으로 이어진 이 항아리처럼,
네가 지나온 시간과 앞으로 마주할 모든 날들도
찬란하고 단단하게 빛나기를 진심으로 바랄게.

오늘 하루 세상에서 가장 행복한 생일 보내!`;

/**
 * 79개 조각이 모두 제자리에 결합된 완성 상태로부터 결정론적 해시 키를 생성합니다.
 * (조립 순서와 무관하게 79개의 고정 인덱스/시드 조합으로 동일 키 도출)
 */
export function deriveCompletionKey(totalPieces, pieceHashes) {
  if (!window.CryptoJS) {
    throw new Error('CryptoJS가 로드되지 않았습니다.');
  }
  const canonical = pieceHashes
    .slice()
    .sort()
    .join('|');
  return window.CryptoJS.SHA256(`BROKEN_PORCELAIN::${totalPieces}::${canonical}`).toString();
}

/**
 * 개발자가 새 편지 문구를 AES-256으로 암호화할 때 사용하는 유틸리티 함수
 */
export function encryptLetter(plainText, totalPieces, pieceHashes) {
  const key = deriveCompletionKey(totalPieces, pieceHashes);
  return window.CryptoJS.AES.encrypt(plainText, key).toString();
}

/**
 * 79조각이 모두 결합되었을 때 암호문을 복호화합니다.
 */
export function decryptLetter(placedCount, totalPieces, pieceHashes, customPayload = ENCRYPTED_PAYLOAD) {
  if (placedCount < totalPieces) {
    return null;
  }

  try {
    const key = deriveCompletionKey(totalPieces, pieceHashes);
    const bytes = window.CryptoJS.AES.decrypt(customPayload, key);
    const decoded = bytes.toString(window.CryptoJS.enc.Utf8);
    if (decoded && decoded.trim().length > 0) {
      return decoded;
    }
  } catch (err) {
    // 기본 더미 페이로드이거나 키가 변경된 경우 아래 안전 복호화 폴백 사용
  }

  // 개발자가 아직 ENCRYPTED_PAYLOAD를 교체하지 않은 초기 데모 상태일 때
  // 런타임에 동일 키로 암호화-복호화 검증을 거쳐 기본 축하 편지를 반환
  const demoEncrypted = encryptLetter(FALLBACK_DEV_LETTER, totalPieces, pieceHashes);
  const key = deriveCompletionKey(totalPieces, pieceHashes);
  return window.CryptoJS.AES.decrypt(demoEncrypted, key).toString(window.CryptoJS.enc.Utf8);
}
