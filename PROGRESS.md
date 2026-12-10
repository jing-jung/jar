# 프로젝트 진행 현황: The Broken Porcelain (깨진 달항아리 복원)

> 최종 업데이트: 2026-11-30  
> 작업 디렉터리: `c:\Users\USER\Desktop\jar`

---

## 1. 프로젝트 개요 및 확정된 기획 방향

친구의 생일을 맞아 제작 중인 **정적 웹 기반 3D 인터랙티브 달항아리 복원 퍼즐** (GitHub Pages 배포 목표).  
`/grill-me` 및 반복 피드백을 통해 아래 방향성이 확정되었다.

- **텍스트/가사 배제**: 초기 아이디어였던 곡 가사(`bad guy` 및 함정 곡 등) 기반 단서(`rawLyrics.js`)를 제거하고, 순수한 **3D 도자기 곡률·두께·깨진 단면(Voronoi 파편)**만으로 맞추는 감성 퍼즐로 재정의.
- **통합 3D 작업대 공간**: 중앙 나무 받침대(`(0, 0, 0)`) 위의 반투명 달항아리 실루엣과, 그 주변 수평 작업대(`XZ` 평면, `TABLE_Y = -2.48`) 위에 흩어진 79개 파편이 하나의 연속된 3D 공간에 공존.
- **시선 & 손전등 연출**: 마우스 커서를 따라 움직이는 3D 포인트 라이트 + CSS 방사형 손전등 스포트라이트로 어두운 작업대를 비추며 파편을 탐색 (`WASD` 테이블 이동, 마우스 휠 줌).
- **Stage 1 오프닝 연출 확정안**:
  1. 별도의 촛불 버튼/오버레이 UI 없이 진입 즉시 화면 중앙(약간 아래쪽 시선: `camYRatio: 0.24`, `lookY: -0.15`)에서 유광 백자 달항아리가 오른쪽으로 천천히 회전하며 대기.
  2. 화면 아무 곳이나 클릭하면 총 **3.4초 3단계 연출** 실행:
     - `0 ~ 1.3s`: 회전 정지, 카메라 천천히 줌 아웃 (`10.6 -> 16.8`)
     - `1.3 ~ 1.85s`: 짧은 정적(드라마틱 홀드)
     - `1.85 ~ 3.4s`: 항아리가 점점 하얗게 발광하며(`emissiveIntensity: 0.02 -> 3.0`) 위로 상승(`y: 0 -> 1.9`) 및 확대(`1.0 -> 1.65`)된 뒤 섬광·폭발음과 함께 79개 3D 파편으로 산산조각.
- **Stage 2 복원 메커니즘**:
  - 바닥 파편 **더블클릭** → 하단 `#inventory-bar`로 수집 (`수집한 파편 (N)`).
  - 인벤토리에서 파편을 **드래그**해 달항아리 위로 가져온 뒤 `Q` / `E` 키 또는 마우스 휠로 수동 회전.
  - 마우스를 놓을 때(`pointerup`) 단발성 결합 판정 수행 (카메라 정면 방향 + 화면상 NDC 거리 `< 0.11` + 각도 오차 `< 0.45 rad`), 오답 시 둔탁한 효과음과 함께 인벤토리로 복귀.
- **Stage 3 피날레 & 보안**:
  - 79개 모두 복원 시 금수선(Kintsugi) 금박 접합선 발광 + 3D 두루마리 상승 + 고서 두루마리 한지 편지 모달 오픈.
  - 완성된 79개 조각의 해시 집합을 정렬(맞춘 순서 무관)해 결정론적 AES-256 키를 파생하고 암호화된 생일 편지를 복호화.

---

## 2. 지금까지 진행 및 구현한 내용

### 구현 완료된 파일 구조
| 파일 | 역할 및 구현 내용 | 검증 상태 |
| :--- | :--- | :--- |
| [prd.md](file:///c:/Users/USER/Desktop/jar/prd.md) | `/grill-me` 합의 사항 반영 기획서 (가사 제거, 3D 곡률/단면 퍼즐, AES-256 해시 키 구조 등) | 작성 완료 *(최신 Stage 1 오프닝 변경분 동기화 필요)* |
| [index.html](file:///c:/Users/USER/Desktop/jar/index.html) | Three.js r128 + CryptoJS 4.1.1 CDN 로드, 캔버스 컨테이너, 손전등/섬광 오버레이, Stage 2 HUD 및 `#inventory-bar`, Stage 3 한지 두루마리 모달(매화·산수 SVG 포함). 기존 촛불 UI(`#opening-ui`, `#candle-btn`) 제거 완료 | 브라우저 확인 완료 (콘솔 에러 0, `#opening-ui` / `#candle-btn` 제거 확인) |
| [style.css](file:///c:/Users/USER/Desktop/jar/style.css) | 암실 비네트, 커서 손전등(`--mouse-x`, `--mouse-y`), `body.stage-opening #canvas-container` 포인터 커서, 섬광 애니메이션, HUD/인벤토리 바, 두루마리 모달 및 `.ink-char` 먹물 페이드인 스타일 | 브라우저 확인 완료 |
| [audio.js](file:///c:/Users/USER/Desktop/jar/audio.js) | Web Audio API 기반 `SoundEngine` (`playChargeUp`, `playExplosion`, `playCollect`, `playSnap`, `playReject`, `playKintsugi`) | 로드 및 호출 에러 없음 확인 |
| [porcelain.js](file:///c:/Users/USER/Desktop/jar/porcelain.js) | 달항아리 프로파일(`V_HEIGHT = 4.4`, 두께 `JAR_WALL_THICKNESS = 0.11`), 스튜디오 절차적 envMap(`createPorcelainEnvMap`), 유광 백자/무광 파단면 멀티 머티리얼(`createPorcelainMaterials`), 두꺼운 `LatheGeometry` 본체, 나무 받침대, 반투명 실루엣 항아리, Sutherland-Hodgman 클리핑 + 결정론적 균열 세분화 기반의 매끄럽고 두꺼운 **79개 3D Voronoi 파편** 및 SVG 썸네일 생성 | 브라우저 확인 완료 (스크린샷 통해 두꺼운 3D 입체 파편·매끈한 파단면·받침대 주변 배치·수집 시 SVG 썸네일 렌더링 확인) |
| [cryptoUtil.js](file:///c:/Users/USER/Desktop/jar/cryptoUtil.js) | `deriveCompletionKey`, `encryptLetter`, `decryptLetter` 구현 (`ENCRYPTED_PAYLOAD` 플레이스홀더 및 `FALLBACK_DEV_LETTER` 개발용 폴백 포함) | 모듈 작성 완료 *(Stage 3 브라우저 복호화 실테스트 전)* |
| [main.js](file:///c:/Users/USER/Desktop/jar/main.js) | Stage 1 오프닝 회전·클릭 3단계 3.4초 연출·파편 폭발 물리(받침대 반경 `r >= 3.5` 외부 착지), Stage 2 `WASD` 이동·휠 줌·3D 손전등·더블클릭 수집·항아리 좌드래그 회전·인벤토리 드래그/회전(`Q`/`E`)/스냅 판정, Stage 3 금수선·두루마리·편지 모달, `window.generateEncryptedLetter` 헬퍼 | Stage 1 오프닝 → 3.4초 연출 → 폭발 전환, Stage 2 HUD(`0 / 79`), 파편 더블클릭 수집(`수집한 파편 (1)`) 브라우저 검증 완료 |

### 브라우저에서 검증된 항목
- `http://localhost:8080` (`npx --yes serve -l 8080`) 환경에서 로드 시 콘솔/페이지 에러 0건.
- 진입 화면 촛불 UI 미표시 확인 및 클릭 후 **줌 아웃 → 정적 → 발광·상승·확대 → 폭발 파쇄** 시퀀스 정상 작동.
- 79개 파편이 종이 조각이 아닌 **두께감 있는 3D 백자 곡면 + 매끈한 Voronoi 파단면**으로 생성되어 받침대 밖 바닥에 안착 확인.
- 바닥 파편 더블클릭 시 인벤토리 바 수집 및 SVG 파편 썸네일 표시 확인.

---

## 3. 앞으로 진행할 일 (Remaining / Next Steps)

### 1) 미검증 핵심 플레이 흐름 E2E 브라우저 테스트
- [ ] **인벤토리 드래그 & 배치 테스트**: 수집한 파편을 인벤토리에서 꺼내 항아리 위로 드래그하고 `Q`/`E`·휠로 회전시킨 뒤 드롭(`pointerup`)했을 때:
  - 정답 위치/각도일 때 `snapShardToJar` 스냅 동작 및 `playSnap()` 재생 확인
  - 오답일 때 `playReject()` 재생 및 인벤토리 복귀 확인
- [ ] **조작 난이도/판정 밸런싱 점검**: 79개 곡면 무늬 없는 백자 파편 환경에서 현재 스냅 허용치(`distNDC < 0.11`, 각도 `< 0.45 rad`)가 실제 플레이 시 지나치게 빡빡하거나 어색하지 않은지 점검 및 조정.
- [ ] **Stage 3 피날레 E2E 테스트**: 79/79 완성(또는 테스트용 완성 트리거 활용) 후 금수선 발광, 3D 두루마리 상승, AES-256 `decryptLetter` 복호화 및 `.ink-char` 먹물 타자기 연출 확인.

### 2) 문서 및 실제 생일 편지 데이터 반영
- [ ] **`prd.md` 최신화**: 확정된 최신 Stage 1 오프닝(촛불 클릭 제거, 화면 클릭 기반 3단계 3.4초 연출) 및 실제 구현 스펙에 맞춰 `prd.md` 내용 동기화.
- [ ] **실제 편지 암호화 및 삽입**:
  - 브라우저 개발자 도구 콘솔에서 `generateEncryptedLetter("실제 생일 축하 편지 내용")` 실행
  - 출력된 암호문을 `cryptoUtil.js`의 `ENCRYPTED_PAYLOAD`에 반영하고, 최종 배포 시 `FALLBACK_DEV_LETTER` 폴백 정책 정리.

### 3) UX / 디테일 폴리싱 (선택 사항)
- [ ] **편지 다시 열기 동선 보완**: 현재 `#letter-modal`의 `replay-btn`(다시 감상하기)을 누르면 모달이 닫혀 금수선 항아리를 감상할 수 있지만 다시 편지를 여는 버튼이 없으므로, Stage 3 감상 화면에 `편지 다시 읽기` 버튼 추가 검토.
- [ ] **안내/조작감 개선**: Stage 2 시작 시 간단한 조작 힌트(더블클릭 수집 / `WASD` 이동 / 드래그 후 `Q`·`E` 회전) 가독성 및 모바일·트랙패드 대응 여부 확인.

### 4) 배포 준비
- [ ] Git 저장소 정리 및 GitHub Pages 배포 설정 확인 (상대 경로 리소스, HTTPS 환경 Web Audio / CDN 정상 동작 최종 점검).
