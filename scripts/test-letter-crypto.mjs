#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decryptLetter, encryptLetter, ENCRYPTED_PAYLOAD } from '../cryptoUtil.js';
import { replaceEncryptedPayloadSource } from './encrypt-letter.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];

function pass(name) {
  results.push({ name, ok: true });
  console.log(`PASS  ${name}`);
}

function fail(name, detail) {
  results.push({ name, ok: false, detail });
  console.error(`FAIL  ${name}`);
  if (detail) console.error(`      ${detail}`);
}

async function expectError(name, fn, code) {
  try {
    await fn();
    fail(name, `예외가 없습니다. 기대한 코드: ${code}`);
  } catch (err) {
    if (err && err.message === code) pass(name);
    else fail(name, `코드가 다릅니다: ${err && err.message}`);
  }
}

function flipCiphertext(payload) {
  const chars = payload.ciphertext.split('');
  const index = Math.floor(chars.length / 2);
  chars[index] = chars[index] === 'A' ? 'B' : 'A';
  return { ...payload, ciphertext: chars.join('') };
}

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

async function runEncryptScript(plainText, password) {
  const tempFile = path.join(os.tmpdir(), `bp-letter-${crypto.randomUUID()}.txt`);
  fs.writeFileSync(tempFile, plainText, 'utf8');
  try {
    const child = spawn(process.execPath, [path.join(repoRoot, 'scripts', 'encrypt-letter.mjs'), '--file', tempFile], {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.stdin.write(`${password}\n`);
    child.stdin.end();
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    return { code, stdout, stderr };
  } finally {
    fs.rmSync(tempFile, { force: true });
  }
}

async function main() {
  const password = `pw-${crypto.randomUUID()}`;
  const plainText = `p0\n가나다 ${crypto.randomUUID()}\u2603`;
  const fastIterations = 100000;

  const payload = await encryptLetter(plainText, password, fastIterations);
  const serialized = JSON.stringify(payload);
  if (serialized.includes(password) || serialized.includes(plainText)) {
    fail('암호문에 비밀번호나 원문이 없음', '직렬화된 페이로드에서 비밀이 발견되었습니다.');
  } else if (payload.alg !== 'AES-256-GCM' || payload.kdf !== 'PBKDF2-SHA256') {
    fail('암호문에 비밀번호나 원문이 없음', '알고리즘 표기가 예상과 다릅니다.');
  } else {
    pass('암호문에 비밀번호나 원문이 없음');
  }

  const opened = await decryptLetter(79, 79, password, payload);
  if (opened === plainText) pass('올바른 비밀번호');
  else fail('올바른 비밀번호', '복호화 결과가 원문과 다릅니다.');

  await expectError(
    '잘못된 비밀번호',
    () => decryptLetter(79, 79, `${password}-wrong`, payload),
    'DECRYPT_FAILED'
  );
  await expectError(
    '암호문 변조',
    () => decryptLetter(79, 79, password, flipCiphertext(payload)),
    'DECRYPT_FAILED'
  );
  await expectError('빈 비밀번호', () => decryptLetter(79, 79, '', payload), 'EMPTY_PASSWORD');
  await expectError(
    '파편 미완성',
    () => decryptLetter(78, 79, password, payload),
    'PUZZLE_INCOMPLETE'
  );
  await expectError(
    '저장소 페이로드는 원문을 포함하지 않음',
    () => decryptLetter(79, 79, password, ENCRYPTED_PAYLOAD),
    'PAYLOAD_NOT_CONFIGURED'
  );

  const started = Date.now();
  const fullPayload = await encryptLetter(`kdf-${crypto.randomUUID()}`, `k-${crypto.randomUUID()}`);
  if (fullPayload.iterations === 600000) pass(`기본 PBKDF2 600000회 (${Date.now() - started}ms)`);
  else fail('기본 PBKDF2 600000회', `iterations=${fullPayload.iterations}`);

  const replaced = replaceEncryptedPayloadSource(
    '// <ENCRYPTED_PAYLOAD>\nexport const ENCRYPTED_PAYLOAD = { "salt": "" };\n// </ENCRYPTED_PAYLOAD>\n',
    payload
  );
  if (replaced.includes(payload.ciphertext) && !replaced.includes(password) && !replaced.includes(plainText)) {
    pass('암호문 교체 블록에 비밀이 없음');
  } else {
    fail('암호문 교체 블록에 비밀이 없음');
  }

  const scriptPlain = `script-${crypto.randomUUID()}`;
  const scriptPassword = `script-pw-${crypto.randomUUID()}`;
  const scriptRun = await runEncryptScript(scriptPlain, scriptPassword);
  const match = scriptRun.stdout.match(/export const ENCRYPTED_PAYLOAD = (\{[\s\S]*?\});/);
  if (scriptRun.code !== 0 || !match) {
    fail('개발자 스크립트 암호문 생성', `exit=${scriptRun.code}`);
  } else if (scriptRun.stdout.includes(scriptPlain) || scriptRun.stdout.includes(scriptPassword) || scriptRun.stderr.includes(scriptPassword)) {
    fail('개발자 스크립트 암호문 생성', '스크립트 출력에 비밀이 포함되었습니다.');
  } else {
    const scriptPayload = JSON.parse(match[1]);
    const scriptOpened = await decryptLetter(79, 79, scriptPassword, scriptPayload);
    if (scriptOpened === scriptPlain) pass('개발자 스크립트 암호문 생성');
    else fail('개발자 스크립트 암호문 생성', '스크립트 암호문을 올바른 비밀번호로 열지 못했습니다.');
    await expectError(
      '개발자 스크립트 잘못된 비밀번호',
      () => decryptLetter(79, 79, `${scriptPassword}-x`, scriptPayload),
      'DECRYPT_FAILED'
    );
  }

  const forbidden = ['FALLBACK_DEV_LETTER', 'deriveCompletionKey', 'CryptoJS', 'U2FsdGVkX1'];
  const hits = [];
  for (const file of walk(repoRoot)) {
    if (file.endsWith(`${path.sep}scripts${path.sep}test-letter-crypto.mjs`)) continue;
    const decoded = fs.readFileSync(file, 'utf8');
    for (const term of forbidden) {
      if (decoded.includes(term)) hits.push(`${path.relative(repoRoot, file)}: ${term}`);
    }
  }
  if (hits.length === 0) pass('저장소에 이전 평문 폴백과 CryptoJS 키가 없음');
  else fail('저장소에 이전 평문 폴백과 CryptoJS 키가 없음', hits.join(' | '));

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error('테스트 실행 오류');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
