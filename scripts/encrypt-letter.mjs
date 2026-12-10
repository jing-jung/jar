#!/usr/bin/env node
// 편지 원문과 비밀번호를 받아 암호문만 출력하거나 cryptoUtil.js에 기록합니다.
// 비밀번호와 원문은 파일로 저장하지 않습니다. 인자로 비밀번호를 넘기지 마세요.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { encryptLetter } from '../cryptoUtil.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const payloadFile = path.join(repoRoot, 'cryptoUtil.js');

export function replaceEncryptedPayloadSource(source, payload) {
  const block =
    `// <ENCRYPTED_PAYLOAD>\nexport const ENCRYPTED_PAYLOAD = ${JSON.stringify(payload, null, 2)};\n// </ENCRYPTED_PAYLOAD>`;
  const marker = /\/\/ <ENCRYPTED_PAYLOAD>[\s\S]*?\/\/ <\/ENCRYPTED_PAYLOAD>/;
  if (!marker.test(source)) {
    throw new Error('PAYLOAD_MARKER_MISSING');
  }
  return source.replace(marker, block);
}

function askQuestion(rl, query) {
  return new Promise((resolve) => rl.question(query, resolve));
}

async function readMultilineLetter(rl) {
  console.log('편지 원문을 입력하세요. 입력을 마치려면 새 줄에 END 를 입력한 뒤 Enter를 누르세요.');
  const lines = [];
  while (true) {
    const line = await askQuestion(rl, '');
    if (line.trim() === 'END') break;
    lines.push(line);
  }
  return lines.join('\n');
}

function askHidden(query) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error('PASSWORD_PROMPT_UNAVAILABLE'));
      return;
    }
    process.stdout.write(query);
    stdin.resume();
    stdin.setEncoding('utf8');
    stdin.setRawMode(true);
    let value = '';
    const onData = (chunk) => {
      const text = String(chunk);
      if (text === '\u0003') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        process.exit(1);
      }
      if (text === '\r' || text === '\n' || text === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
        return;
      }
      if (text === '\u007f' || text === '\b') {
        value = value.slice(0, -1);
        return;
      }
      if (text.startsWith('\u001b')) return;
      value += text;
    };
    stdin.on('data', onData);
  });
}

async function readPipedPassword() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  const password = await askQuestion(rl, '');
  rl.close();
  return password.replace(/\r$/, '');
}

function warnIfPlaintextInsideRepo(filePath) {
  const relative = path.relative(repoRoot, path.resolve(filePath));
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    console.warn(`경고: 편지 원문 파일이 프로젝트 안에 있습니다 (${relative}). Git에 커밋하지 마세요.`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf('--file');
  const filePath = fileIdx !== -1 ? args[fileIdx + 1] : '';
  const shouldWrite = args.includes('--write');

  if (!filePath && !process.stdin.isTTY) {
    console.error('오류: 표준 입력으로 실행할 때는 --file 로 편지 파일을 지정하세요.');
    process.exitCode = 1;
    return;
  }

  let plainText = '';
  if (filePath) {
    warnIfPlaintextInsideRepo(filePath);
    plainText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      plainText = await readMultilineLetter(rl);
    } finally {
      rl.close();
    }
  }

  if (!plainText) {
    console.error('오류: 편지 내용이 비어 있습니다.');
    process.exitCode = 1;
    return;
  }

  const password = process.stdin.isTTY
    ? await askHidden('복호화에 사용할 비밀번호를 입력하세요: ')
    : await readPipedPassword();
  if (!password) {
    console.error('오류: 비밀번호가 비어 있습니다.');
    process.exitCode = 1;
    return;
  }

  if (process.stdin.isTTY) {
    const confirm = await askHidden('비밀번호를 한 번 더 입력하세요: ');
    if (confirm !== password) {
      console.error('오류: 비밀번호가 일치하지 않습니다.');
      process.exitCode = 1;
      return;
    }
  }

  console.log('키를 만드는 중입니다. 잠시만 기다려 주세요.');
  const payload = await encryptLetter(plainText, password);
  const exported = `export const ENCRYPTED_PAYLOAD = ${JSON.stringify(payload, null, 2)};`;

  if (shouldWrite) {
    const source = fs.readFileSync(payloadFile, 'utf8');
    fs.writeFileSync(payloadFile, replaceEncryptedPayloadSource(source, payload));
    console.log('cryptoUtil.js의 암호문만 교체했습니다. 비밀번호와 편지 원문은 저장하지 않았습니다.');
  } else {
    console.log('\n=== 아래 블록을 cryptoUtil.js의 ENCRYPTED_PAYLOAD 자리에 넣거나, --write 로 다시 실행하세요 ===\n');
    console.log(`${exported}\n`);
  }

  console.log('비밀번호는 친구에게 게임 밖에서 알려 주세요. 코드, HTML, 환경 변수, GitHub에는 적지 마세요.');
  console.log('페이지를 새로고침하면 그 비밀번호를 다시 입력해야 편지가 열립니다.');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('암호화 중 오류가 발생했습니다.');
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  });
}
