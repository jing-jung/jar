import { soundEngine } from './audio.js';
import { decryptLetter, encryptLetter } from './cryptoUtil.js';
import {
  buildPorcelainShards,
  createIntactMoonJar,
  createPorcelainEnvMap,
  createPorcelainMaterials,
  createSilhouetteMoonJar,
  createWoodenPedestal,
} from './porcelain.js';

const THREE = window.THREE;

// ==================== 상태 관리 ====================
const state = {
  stage: 'opening', // 'opening' | 'charging' | 'exploding' | 'puzzle' | 'finale'
  chargeTimer: 0,

  // 3D 작업대 카메라 (panX, panZ 평면 이동 + zoomDist 거리)
  panX: 0,
  panZ: 0,
  zoomDist: 10.6,
  camYRatio: 0.24,
  camZRatio: 0.97,
  lookY: -0.15,
  keys: new Set(),
  mouseNDC: new THREE.Vector2(0, 0),
  isRotatingJar: false,
  lastPointer: { x: 0, y: 0 },

  // 파편 관리
  shards: [],
  floorMeshes: new Map(),     // shardId -> THREE.Mesh
  inventoryIds: [],           // 수집된 파편 ID 목록
  placedIds: new Set(),       // 조립 완료된 파편 ID 목록
  kintsugiLines: [],

  // 드래그 조립 상태
  draggingShardId: null,
  dragMesh: null,
  dragAngle: 0,

  // 피날레 상태
  finaleTimer: 0,
  scrollMesh: null,
  letterOpened: false,
};

// ==================== DOM 요소 ====================
const container = document.getElementById('canvas-container');
const flashOverlay = document.getElementById('flash-overlay');
const puzzleHud = document.getElementById('puzzle-hud');
const progressCountEl = document.getElementById('progress-count');
const progressTotalEl = document.getElementById('progress-total');
const inventoryCountEl = document.getElementById('inventory-count');
const inventorySlotsEl = document.getElementById('inventory-slots');
const dragHud = document.getElementById('drag-hud');
const dragAngleEl = document.getElementById('drag-angle');
const letterModal = document.getElementById('letter-modal');
const letterBodyEl = document.getElementById('letter-body');
const replayBtn = document.getElementById('replay-btn');
const reopenLetterBtn = document.getElementById('reopen-letter-btn');

// ==================== Three.js 씬 & 환경맵 초기화 ====================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
scene.fog = new THREE.FogExp2(0x050506, 0.022);

const envMap = createPorcelainEnvMap();
scene.environment = envMap;

const camera = new THREE.PerspectiveCamera(
  44,
  window.innerWidth / window.innerHeight,
  0.1,
  140
);

let renderPanX = 0;
let renderPanZ = 0;
let renderZoom = 10.6;

function applyCameraTransform(instant = false, dt = 0.016) {
  if (instant) {
    renderPanX = state.panX;
    renderPanZ = state.panZ;
    renderZoom = state.zoomDist;
  } else {
    // WASD는 유령처럼 흔들림 없이 수평 직선 이동 (카메라 위치와 시점 동시 이동)
    const smooth = 1 - Math.exp(-16 * dt);
    renderPanX += (state.panX - renderPanX) * smooth;
    renderPanZ += (state.panZ - renderPanZ) * smooth;
    renderZoom += (state.zoomDist - renderZoom) * (1 - Math.exp(-10 * dt));
  }

  camera.position.set(
    renderPanX,
    renderZoom * state.camYRatio,
    renderPanZ + renderZoom * state.camZRatio
  );
  camera.lookAt(renderPanX, state.lookY, renderPanZ);
}
applyCameraTransform(true);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
container.appendChild(renderer.domElement);

// ==================== 3D 스튜디오 조명 ====================
const ambientLight = new THREE.AmbientLight(0xd8dde8, 0.22);
scene.add(ambientLight);

// 상단 메인 핀 스포트라이트 (그림자 캐스팅)
const centerSpot = new THREE.SpotLight(0xfff5e4, 2.5, 36, Math.PI / 4.5, 0.65, 1.15);
centerSpot.position.set(2.8, 8.5, 5.2);
centerSpot.castShadow = true;
centerSpot.shadow.mapSize.width = 1024;
centerSpot.shadow.mapSize.height = 1024;
centerSpot.shadow.bias = -0.0005;
scene.add(centerSpot);
scene.add(centerSpot.target);

// 차가운 보조 림 라이트 (백자 곡선 입체감 강조)
const rimLight = new THREE.DirectionalLight(0xbcd4ff, 0.75);
rimLight.position.set(-6, 3.5, -5);
scene.add(rimLight);

// 충전 발광용 내부 라이트 (폭발 직전 하얗게 빛남)
const chargeLight = new THREE.PointLight(0xffffff, 0, 18, 1.4);
chargeLight.position.set(0, 0.2, 0);
scene.add(chargeLight);

// 마우스 커서 손전등 3D 라이트 (테이블 위 파편 입체 조명)
const flashlight3D = new THREE.PointLight(0xffefd2, 0, 10.5, 1.45);
flashlight3D.position.set(0, -0.3, 0);
flashlight3D.castShadow = true;
flashlight3D.shadow.mapSize.width = 1024;
flashlight3D.shadow.mapSize.height = 1024;
scene.add(flashlight3D);

// ==================== 3D 작업대 테이블 (XZ 수평 평면) ====================
const TABLE_Y = -2.48;

function createWorkbenchTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e0d0f';
  ctx.fillRect(0, 0, 512, 512);

  // 은은한 스튜디오 작업대 미세 결
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 8 + Math.random() * 44;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, y, w, 1.2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

const tableGeo = new THREE.PlaneGeometry(54, 46);
const tableMat = new THREE.MeshStandardMaterial({
  map: createWorkbenchTexture(),
  color: 0x161416,
  roughness: 0.78,
  metalness: 0.06,
});
const tableMesh = new THREE.Mesh(tableGeo, tableMat);
tableMesh.rotation.x = -Math.PI / 2;
tableMesh.position.y = TABLE_Y;
tableMesh.receiveShadow = true;
scene.add(tableMesh);

// 원점 목재 좌대 & 조립 구역 링
const pedestal = createWoodenPedestal();
scene.add(pedestal);

const originRing = new THREE.Mesh(
  new THREE.RingGeometry(2.05, 2.12, 64),
  new THREE.MeshBasicMaterial({
    color: 0xf4c95d,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
  })
);
originRing.rotation.x = -Math.PI / 2;
originRing.position.y = TABLE_Y + 0.01;
scene.add(originRing);

// ==================== 달항아리 & 파편 초기화 ====================
const jarGroup = new THREE.Group();
scene.add(jarGroup);

let intactJar = createIntactMoonJar(envMap);
jarGroup.add(intactJar);
document.body.classList.add('stage-opening');

let silhouetteJar = null;

state.shards = buildPorcelainShards();
progressTotalEl.textContent = String(state.shards.length);

window.generateEncryptedLetter = (plainText) => {
  const hashes = state.shards.map((s) => s.hash);
  const cipher = encryptLetter(plainText, state.shards.length, hashes);
  console.log('=== cryptoUtil.js의 ENCRYPTED_PAYLOAD에 아래 문자열을 붙여넣으세요 ===');
  console.log(cipher);
  return cipher;
};

// 유약(0) + 거친 태토 파단면(1) 멀티 머티리얼
const normalMaterials = createPorcelainMaterials(envMap, false);
const hintMaterials = createPorcelainMaterials(envMap, true);

const kintsugiMaterial = new THREE.LineBasicMaterial({
  color: 0xffd56b,
  transparent: true,
  opacity: 0,
});

// ==================== Stage 1: 클릭 -> 줌 아웃 -> 발광 + 줌 인 상승 -> 3D 물리 폭발 ====================
const physicsShards = [];

container.addEventListener('click', () => {
  if (state.stage !== 'opening') return;
  state.stage = 'charging';
  state.chargeTimer = 0;
  document.body.classList.remove('stage-opening');

  soundEngine.playChargeUp(3.4);
});

function triggerExplosion() {
  state.stage = 'exploding';
  flashOverlay.classList.add('active');
  soundEngine.playExplosion();
  chargeLight.intensity = 0;

  // 폭발 직전의 확대·상승된 항아리 월드 행렬 기준으로 파편 출발 위치 계산
  jarGroup.updateMatrixWorld(true);
  const burstMatrix = jarGroup.matrixWorld.clone();
  const burstQuat = jarGroup.quaternion.clone();

  // 온전한 항아리 제거 -> 원점 좌대 위에 반투명 실루엣 항아리 배치
  jarGroup.remove(intactJar);
  intactJar.geometry.dispose();
  intactJar.material.dispose();
  intactJar = null;
  jarGroup.position.set(0, 0, 0);
  jarGroup.scale.setScalar(1.0);
  jarGroup.rotation.set(0, jarGroup.rotation.y, 0);

  // Stage 2 작업대 부감 시점으로 부드럽게 전환 목표 설정
  state.zoomDist = 11.0;
  state.camYRatio = 0.52;
  state.camZRatio = 0.88;
  state.lookY = -0.35;

  silhouetteJar = createSilhouetteMoonJar();
  jarGroup.add(silhouetteJar);

  // 79개 두꺼운 3D 파편 생성 및 물리 비산 발사
  state.shards.forEach((shard, idx) => {
    const mats = shard.isHint ? hintMaterials : normalMaterials;
    const mesh = new THREE.Mesh(shard.geometry, mats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { shardId: shard.id };

    // 폭발 시점 항아리 위 실제 위치에서 출발
    const startPos = shard.centerLocal.clone().applyMatrix4(burstMatrix);
    mesh.position.copy(startPos);
    mesh.quaternion.copy(burstQuat);

    // 40% 중심부, 45% 중거리, 15% 외곽 테이블 구석
    const ratio = idx / state.shards.length;
    let minR, maxR;
    if (ratio < 0.4) {
      minR = 3.5;
      maxR = 6.6;
    } else if (ratio < 0.85) {
      minR = 6.7;
      maxR = 12.0;
    } else {
      minR = 12.1;
      maxR = 16.0;
    }

    const angle = Math.atan2(shard.normalLocal.z, shard.normalLocal.x) + (Math.random() - 0.5) * 0.8;
    const targetDist = minR + Math.random() * (maxR - minR);
    const targetX = Math.max(-16.5, Math.min(16.5, Math.cos(angle) * targetDist));
    const targetZ = Math.max(-13.5, Math.min(13.5, Math.sin(angle) * targetDist * 0.85));

    // 포물선 비행 시간 정확히 계산 -> 중앙 좌대 주변(r < 3.5)에 겹치지 않고 목표 위치에 안착
    const vy = 4.8 + Math.random() * 4.2;
    const dropDist = Math.max(0.1, startPos.y - (TABLE_Y + 0.16));
    const flightTime = (vy + Math.sqrt(vy * vy + 44 * dropDist)) / 22;
    const vx = (targetX - startPos.x) / flightTime;
    const vz = (targetZ - startPos.z) / flightTime;

    // 바닥 안착 시 3D 약간의 기울기 포함 회전값
    const yawQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      shard.initialAngle
    );
    const tiltQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2)
    );
    const restQuat = yawQuat.multiply(tiltQuat).multiply(shard.layFlatQuat.clone());

    scene.add(mesh);
    state.floorMeshes.set(shard.id, mesh);

    physicsShards.push({
      mesh,
      vel: new THREE.Vector3(vx, vy, vz),
      angVel: new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      ),
      restQuat,
      bounced: false,
      settled: false,
    });
  });

  setTimeout(() => {
    state.stage = 'puzzle';
    document.body.classList.add('stage-puzzle');
    puzzleHud.classList.remove('hidden');
    flashlight3D.intensity = 2.1;
  }, 1150);
}

// ==================== Stage 2: 탐색, 수집, 회전 및 드롭 판정 ====================
const raycaster = new THREE.Raycaster();
const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE_Y);

function updateMouseNDC(clientX, clientY) {
  state.mouseNDC.x = (clientX / window.innerWidth) * 2 - 1;
  state.mouseNDC.y = -(clientY / window.innerHeight) * 2 + 1;

  document.documentElement.style.setProperty('--mouse-x', `${clientX}px`);
  document.documentElement.style.setProperty('--mouse-y', `${clientY}px`);

  if (state.stage === 'puzzle') {
    raycaster.setFromCamera(state.mouseNDC, camera);
    const hitPoint = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(tablePlane, hitPoint)) {
      flashlight3D.position.set(hitPoint.x, TABLE_Y + 2.3, hitPoint.z);
    }
  }
}

// 바닥 파편 더블클릭 수집
window.addEventListener('dblclick', (e) => {
  if (state.stage !== 'puzzle' || state.draggingShardId !== null) return;
  if (e.target.closest('#inventory-bar')) return;

  updateMouseNDC(e.clientX, e.clientY);
  raycaster.setFromCamera(state.mouseNDC, camera);

  const candidates = Array.from(state.floorMeshes.values());
  const hits = raycaster.intersectObjects(candidates, false);
  if (hits.length > 0) {
    const shardId = hits[0].object.userData.shardId;
    collectShardToInventory(shardId);
  }
});

function collectShardToInventory(shardId) {
  const mesh = state.floorMeshes.get(shardId);
  if (!mesh) return;

  scene.remove(mesh);
  state.floorMeshes.delete(shardId);
  state.inventoryIds.push(shardId);
  soundEngine.playCollect();
  renderInventory();
}

function renderInventory() {
  inventoryCountEl.textContent = String(state.inventoryIds.length);
  inventorySlotsEl.innerHTML = '';

  state.inventoryIds.forEach((shardId) => {
    const shard = state.shards[shardId];
    const slot = document.createElement('div');
    slot.className = `inv-slot${shard.isHint ? ' inv-slot-hint' : ''}`;
    slot.title = shard.isHint ? '입구/굽 테두리 파편 (시작 힌트)' : '도자기 파편';
    slot.innerHTML = `${shard.svgPath}<span class="inv-slot-tag">${shard.isHint ? '테두리' : `#${shardId + 1}`}</span>`;

    slot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      startDraggingFromInventory(shardId, e.clientX, e.clientY);
    });

    inventorySlotsEl.appendChild(slot);
  });
}

function startDraggingFromInventory(shardId, clientX, clientY) {
  if (state.stage !== 'puzzle' || state.draggingShardId !== null) return;

  const shard = state.shards[shardId];
  state.draggingShardId = shardId;
  state.dragAngle = shard.initialAngle;

  state.inventoryIds = state.inventoryIds.filter((id) => id !== shardId);
  renderInventory();

  const baseMats = shard.isHint ? hintMaterials : normalMaterials;
  const dragMats = baseMats.map((m) => {
    const c = m.clone();
    c.transparent = true;
    c.opacity = 0.94;
    return c;
  });

  const mesh = new THREE.Mesh(shard.geometry, dragMats);
  scene.add(mesh);

  state.dragMesh = mesh;
  dragHud.classList.remove('hidden');
  updateDragMeshTransform(clientX, clientY);
}

function updateDragMeshTransform(clientX, clientY) {
  if (!state.dragMesh || state.draggingShardId === null) return;
  updateMouseNDC(clientX, clientY);

  // 카메라 시선 방향과 수직인 드래그 평면(항아리 앞쪽) 위에 파편 배치
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const planeAnchor = new THREE.Vector3(0, 0, 0).addScaledVector(camDir, -2.3);
  const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, planeAnchor);

  raycaster.setFromCamera(state.mouseNDC, camera);
  const pos = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(dragPlane, pos)) {
    state.dragMesh.position.copy(pos);
  }

  // 카메라를 정면으로 바라본 상태에서 Q/E 각도만큼 회전
  const shard = state.shards[state.draggingShardId];
  const rotZ = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    state.dragAngle
  );
  state.dragMesh.quaternion
    .copy(camera.quaternion)
    .multiply(rotZ)
    .multiply(shard.faceCameraQuat);

  const deg = Math.round((((state.dragAngle * 180) / Math.PI) % 360 + 360) % 360);
  dragAngleEl.textContent = `${deg}°`;

  // 스냅 가능 영역에 들어오면 은은한 금빛 발광으로 피드백 제공
  const isFit = evaluateShardFit(shard, state.dragMesh);
  state.dragMesh.material.forEach((m) => {
    if (m.emissive) {
      m.emissive.setHex(isFit ? 0xd4af37 : 0x000000);
      m.emissiveIntensity = isFit ? 0.55 : 0;
    }
  });
}

function evaluateShardFit(shard, dragMesh) {
  jarGroup.updateMatrixWorld(true);
  const targetWorldPos = shard.centerLocal.clone().applyMatrix4(jarGroup.matrixWorld);
  const worldNormal = shard.normalLocal
    .clone()
    .applyQuaternion(jarGroup.quaternion)
    .normalize();

  const toCamera = new THREE.Vector3().subVectors(camera.position, targetWorldPos).normalize();
  const isFacingFront = worldNormal.dot(toCamera) > 0.05;

  const targetNDC = targetWorldPos.clone().project(camera);
  const distNDC = Math.hypot(targetNDC.x - state.mouseNDC.x, targetNDC.y - state.mouseNDC.y);
  const isPositionMatch = distNDC < 0.16;

  // 드래그 중인 3D 파편의 실제 월드 회전과 항아리 상의 목표 회전 비교
  const angleDiff = dragMesh.quaternion.angleTo(jarGroup.quaternion);
  const isAngleMatch = angleDiff < 0.72; // 약 ±41도

  return isFacingFront && isPositionMatch && isAngleMatch;
}

function dropDraggedShard() {
  if (state.draggingShardId === null || !state.dragMesh) return;

  const shardId = state.draggingShardId;
  const shard = state.shards[shardId];
  const isFit = evaluateShardFit(shard, state.dragMesh);

  scene.remove(state.dragMesh);
  state.dragMesh.material.forEach((m) => m.dispose());
  state.dragMesh = null;
  state.draggingShardId = null;
  dragHud.classList.add('hidden');

  if (isFit) {
    snapShardToJar(shard);
  } else {
    soundEngine.playReject();
    state.inventoryIds.push(shardId);
    renderInventory();
  }
}

function snapShardToJar(shard) {
  soundEngine.playSnap();
  state.placedIds.add(shard.id);

  const mats = shard.isHint ? hintMaterials : normalMaterials;
  const placedMesh = new THREE.Mesh(shard.geometry, mats);
  placedMesh.castShadow = true;
  placedMesh.receiveShadow = true;
  placedMesh.position.copy(shard.centerLocal);
  jarGroup.add(placedMesh);

  const kintsugi = new THREE.LineSegments(shard.kintsugiGeo, kintsugiMaterial);
  kintsugi.position.copy(shard.centerLocal);
  jarGroup.add(kintsugi);
  state.kintsugiLines.push(kintsugi);

  progressCountEl.textContent = String(state.placedIds.size);

  if (state.placedIds.size >= state.shards.length) {
    triggerFinale();
  }
}

// ==================== 포인터 & 키보드 입력 ====================
window.addEventListener('pointerdown', (e) => {
  if (state.stage !== 'puzzle') return;
  if (e.target.closest('#inventory-bar')) return;
  if (state.draggingShardId !== null) return;

  if (e.button === 0) {
    state.isRotatingJar = true;
    state.lastPointer = { x: e.clientX, y: e.clientY };
  }
});

window.addEventListener('pointermove', (e) => {
  updateMouseNDC(e.clientX, e.clientY);

  if (state.draggingShardId !== null) {
    state.lastPointer = { x: e.clientX, y: e.clientY };
    updateDragMeshTransform(e.clientX, e.clientY);
    return;
  }

  if (state.isRotatingJar && state.stage === 'puzzle') {
    const dx = e.clientX - state.lastPointer.x;
    const dy = e.clientY - state.lastPointer.y;
    state.lastPointer = { x: e.clientX, y: e.clientY };

    jarGroup.rotation.y += dx * 0.012;
    jarGroup.rotation.x = Math.max(
      -0.75,
      Math.min(0.75, jarGroup.rotation.x + dy * 0.006)
    );
  }
});

window.addEventListener('pointerup', () => {
  state.isRotatingJar = false;
  if (state.draggingShardId !== null) {
    dropDraggedShard();
  }
});

window.addEventListener(
  'wheel',
  (e) => {
    if (state.stage !== 'puzzle') return;

    if (state.draggingShardId !== null) {
      state.dragAngle += e.deltaY > 0 ? Math.PI / 12 : -Math.PI / 12;
      updateDragMeshTransform(e.clientX, e.clientY);
      return;
    }

    state.zoomDist = Math.max(6.2, Math.min(20.0, state.zoomDist + e.deltaY * 0.008));
  },
  { passive: true }
);

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  state.keys.add(key);

  if (state.draggingShardId !== null) {
    if (key === 'q') {
      state.dragAngle -= Math.PI / 12;
      updateDragMeshTransform(state.lastPointer.x, state.lastPointer.y);
    } else if (key === 'e') {
      state.dragAngle += Math.PI / 12;
      updateDragMeshTransform(state.lastPointer.x, state.lastPointer.y);
    }
  }
});

window.addEventListener('keyup', (e) => {
  state.keys.delete(e.key.toLowerCase());
});

// ==================== Stage 3: 킨츠기 피날레 & 고장극 편지 ====================
function triggerFinale() {
  state.stage = 'finale';
  state.finaleTimer = 0;
  puzzleHud.classList.add('hidden');
  document.body.classList.remove('stage-puzzle');
  flashlight3D.intensity = 0;

  if (silhouetteJar) {
    jarGroup.remove(silhouetteJar);
    silhouetteJar.geometry.dispose();
    silhouetteJar.material.dispose();
    silhouetteJar = null;
  }

  soundEngine.playKintsugi();

  const scrollGeo = new THREE.PlaneGeometry(1.1, 1.5);
  const scrollMat = new THREE.MeshStandardMaterial({
    color: 0xf4ebd9,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.35,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const scrollMesh = new THREE.Mesh(scrollGeo, scrollMat);
  scrollMesh.position.set(0, 1.8, 0);
  scrollMesh.scale.setScalar(0.25);
  scene.add(scrollMesh);
  state.scrollMesh = scrollMesh;
}

function openLetterModal() {
  if (state.letterOpened) return;
  state.letterOpened = true;

  const hashes = state.shards.map((s) => s.hash);
  const plainText = decryptLetter(state.placedIds.size, state.shards.length, hashes);

  letterBodyEl.innerHTML = '';
  const chars = Array.from(plainText || '');
  chars.forEach((ch, idx) => {
    if (ch === '\n') {
      letterBodyEl.appendChild(document.createElement('br'));
    } else {
      const span = document.createElement('span');
      span.className = 'ink-char';
      span.textContent = ch === ' ' ? '\u00A0' : ch;
      span.style.animationDelay = `${Math.min(idx * 22, 4200)}ms`;
      letterBodyEl.appendChild(span);
    }
  });

  letterModal.classList.remove('hidden');
}

replayBtn.addEventListener('click', () => {
  letterModal.classList.add('hidden');
  reopenLetterBtn.classList.remove('hidden');
});

reopenLetterBtn.addEventListener('click', () => {
  reopenLetterBtn.classList.add('hidden');
  letterModal.classList.remove('hidden');
});

// ==================== 메인 애니메이션 루프 ====================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Stage 1-A: 화면 중앙에서 오른쪽으로 우아하게 회전하며 대기
  if (state.stage === 'opening') {
    jarGroup.rotation.y += dt * 0.45;
  }

  // Stage 1-B: 클릭 -> 회전 정지 & 천천히 뒤로(줌아웃) -> 잠깐 멈춤 -> 빛나며 위로 올라가고 커지다 폭발
  if (state.stage === 'charging') {
    state.chargeTimer += dt;
    const t = state.chargeTimer;

    if (t < 1.3) {
      // Phase 1 (0 ~ 1.3s): 회전 멈추고 천천히 뒤로 물러남
      const p1 = t / 1.3;
      const easeInOut = p1 < 0.5 ? 2 * p1 * p1 : 1 - Math.pow(-2 * p1 + 2, 2) / 2;
      state.zoomDist = 10.6 + 6.2 * easeInOut;
    } else if (t < 1.85) {
      // Phase 2 (1.3 ~ 1.85s): 잠깐 정적 속에서 멈춤
      state.zoomDist = 16.8;
    } else {
      // Phase 3 (1.85 ~ 3.4s): 점점 하얗게 빛나면서 항아리가 위로 올라가고 커짐
      const p3 = Math.min(1, (t - 1.85) / 1.55);
      const easeOut = 1 - Math.pow(1 - p3, 2.2);
      const glowCurve = p3 * p3;

      jarGroup.scale.setScalar(1.0 + 0.65 * easeOut);

      const shake = p3 > 0.6 ? 0.04 * ((p3 - 0.6) / 0.4) : 0;
      const liftY = 1.9 * easeOut;
      jarGroup.position.set(
        (Math.random() - 0.5) * shake,
        liftY + (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake
      );

      state.lookY = -0.15 + 1.0 * easeOut;

      if (intactJar) {
        intactJar.material.emissiveIntensity = 0.02 + 3.0 * glowCurve;
      }
      chargeLight.intensity = 7.5 * glowCurve;
      chargeLight.position.y = 0.2 + liftY;

      if (p3 >= 1) {
        triggerExplosion();
      }
    }

    applyCameraTransform(true);
  }

  if (state.stage === 'exploding') {
    applyCameraTransform(false);
  }

  // 79조각 3D 물리 비산 및 바닥 바운스 안착
  if (state.stage === 'exploding' || state.stage === 'puzzle') {
    const floorStopY = TABLE_Y + 0.16;
    for (let i = physicsShards.length - 1; i >= 0; i--) {
      const p = physicsShards[i];
      if (p.settled) {
        physicsShards.splice(i, 1);
        continue;
      }

      p.vel.y -= 22.0 * dt; // 3D 중력
      p.mesh.position.addScaledVector(p.vel, dt);

      if (!p.bounced) {
        p.mesh.rotation.x += p.angVel.x * dt;
        p.mesh.rotation.y += p.angVel.y * dt;
        p.mesh.rotation.z += p.angVel.z * dt;
      } else {
        p.mesh.quaternion.slerp(p.restQuat, 0.22);
      }

      // 작업대 테이블 충돌 처리
      if (p.mesh.position.y <= floorStopY) {
        p.mesh.position.y = floorStopY;
        if (!p.bounced && Math.abs(p.vel.y) > 2.0) {
          p.bounced = true;
          p.vel.y = Math.abs(p.vel.y) * 0.28;
          p.vel.x *= 0.45;
          p.vel.z *= 0.45;
        } else {
          p.mesh.quaternion.copy(p.restQuat);
          p.settled = true;
        }
      }
    }
  }

  // Stage 2: WASD 테이블 평면 탐색
  if (state.stage === 'puzzle') {
    const panSpeed = 9.8 * dt;
    if (state.keys.has('w') || state.keys.has('arrowup')) state.panZ -= panSpeed;
    if (state.keys.has('s') || state.keys.has('arrowdown')) state.panZ += panSpeed;
    if (state.keys.has('a') || state.keys.has('arrowleft')) state.panX -= panSpeed;
    if (state.keys.has('d') || state.keys.has('arrowright')) state.panX += panSpeed;

    state.panX = Math.max(-17.5, Math.min(17.5, state.panX));
    state.panZ = Math.max(-14.5, Math.min(14.5, state.panZ));

    applyCameraTransform(false, dt);
  }

  // Stage 3: 킨츠기 금박 발광 & 두루마리 상승
  if (state.stage === 'finale') {
    state.finaleTimer += dt;
    state.panX += (0 - state.panX) * 0.08;
    state.panZ += (0 - state.panZ) * 0.08;
    state.zoomDist += (9.6 - state.zoomDist) * 0.08;
    applyCameraTransform(false, dt);

    jarGroup.rotation.x += (0 - jarGroup.rotation.x) * 0.06;
    jarGroup.rotation.y += dt * 0.45;

    kintsugiMaterial.opacity = Math.min(1, state.finaleTimer * 0.9);
    chargeLight.intensity = 1.6 * Math.sin(state.finaleTimer * 2.5) * 0.3 + 1.2;

    if (state.scrollMesh && state.finaleTimer > 0.9) {
      const p = Math.min(1, (state.finaleTimer - 0.9) / 2.2);
      const ease = 1 - Math.pow(1 - p, 3);
      const targetFront = camera.position.clone().lerp(new THREE.Vector3(0, 0.2, 0), 0.34);
      state.scrollMesh.position.lerpVectors(
        new THREE.Vector3(0, 1.8, 0),
        targetFront,
        ease
      );
      state.scrollMesh.quaternion.copy(camera.quaternion);
      const s = 0.25 + ease * 1.25;
      state.scrollMesh.scale.setScalar(s);

      if (p >= 1 && !state.letterOpened) {
        openLetterModal();
      }
    }
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
