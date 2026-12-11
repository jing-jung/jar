import { soundEngine } from './audio.js';
import { decryptLetter } from './cryptoUtil.js';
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
  camLiftY: 0,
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
  unlockedLetterText: null,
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
const letterUnlockPanel = document.getElementById('letter-unlock-panel');
const letterUnlockForm = document.getElementById('letter-unlock-form');
const letterPasswordInput = document.getElementById('letter-password-input');
const letterUnlockBtn = document.getElementById('letter-unlock-btn');
const letterUnlockError = document.getElementById('letter-unlock-error');
const letterBodyEl = document.getElementById('letter-body');
const letterSessionNote = document.getElementById('letter-session-note');
const replayBtn = document.getElementById('replay-btn');
const reopenLetterWrap = document.getElementById('reopen-letter-wrap');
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
let renderCamYRatio = state.camYRatio;
let renderCamZRatio = state.camZRatio;
let renderLookY = state.lookY;
let renderCamLiftY = state.camLiftY;

function applyCameraTransform(instant = false, dt = 0.016) {
  if (instant) {
    renderPanX = state.panX;
    renderPanZ = state.panZ;
    renderZoom = state.zoomDist;
    renderCamYRatio = state.camYRatio;
    renderCamZRatio = state.camZRatio;
    renderLookY = state.lookY;
    renderCamLiftY = state.camLiftY;
  } else {
    const smooth = 1 - Math.exp(-16 * dt);
    const camSmooth = 1 - Math.exp(-8 * dt);
    renderPanX += (state.panX - renderPanX) * smooth;
    renderPanZ += (state.panZ - renderPanZ) * smooth;
    renderZoom += (state.zoomDist - renderZoom) * (1 - Math.exp(-10 * dt));
    renderCamYRatio += (state.camYRatio - renderCamYRatio) * camSmooth;
    renderCamZRatio += (state.camZRatio - renderCamZRatio) * camSmooth;
    renderLookY += (state.lookY - renderLookY) * camSmooth;
    renderCamLiftY += (state.camLiftY - renderCamLiftY) * camSmooth;
  }

  camera.position.set(
    renderPanX,
    renderZoom * renderCamYRatio + renderCamLiftY,
    renderPanZ + renderZoom * renderCamZRatio
  );
  camera.lookAt(renderPanX, renderLookY + renderCamLiftY, renderPanZ);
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
const chargeLight = new THREE.PointLight(0xffffff, 0, 11, 1.8);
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

// 유약(0) + 거친 태토 파단면(1) 멀티 머티리얼
const normalMaterials = createPorcelainMaterials(envMap, false);
const hintMaterials = createPorcelainMaterials(envMap, true);

const kintsugiMaterial = new THREE.LineBasicMaterial({
  color: 0xffd56b,
  transparent: true,
  opacity: 0,
});

// ==================== Stage 1: 클릭 -> 축소·응축 -> 공중 부양·입자·진동 -> 0.2초 정적 -> 3D 물리 폭발 ====================
const physicsShards = [];
let chargeParticles = null;
let chargeParticleVelocities = null;
let chargeHalo = null;

function createGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 128);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.25, 'rgba(245, 250, 255, 0.72)');
  g.addColorStop(0.55, 'rgba(215, 232, 255, 0.25)');
  g.addColorStop(1.0, 'rgba(180, 210, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function spawnChargeHalo() {
  if (chargeHalo) return;
  const mat = new THREE.SpriteMaterial({
    map: createGlowTexture(),
    color: 0xf4f8ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  chargeHalo = new THREE.Sprite(mat);
  chargeHalo.scale.set(3.2, 3.2, 1);
  scene.add(chargeHalo);
}

function spawnChargeParticles() {
  if (chargeParticles) return;
  const count = 140;
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 0.3 + Math.random() * 0.55;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const speed = 0.65 + Math.random() * 1.5;
    velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
    velocities[i * 3 + 1] = (Math.cos(phi) * 0.55 + 0.45) * speed;
    velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xf6f9ff,
    size: 0.11,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  chargeParticles = new THREE.Points(geo, mat);
  chargeParticleVelocities = velocities;
  scene.add(chargeParticles);
}

function disposeChargeParticles() {
  if (chargeParticles) {
    scene.remove(chargeParticles);
    chargeParticles.geometry.dispose();
    chargeParticles.material.dispose();
    chargeParticles = null;
    chargeParticleVelocities = null;
  }
  if (chargeHalo) {
    scene.remove(chargeHalo);
    chargeHalo.material.map.dispose();
    chargeHalo.material.dispose();
    chargeHalo = null;
  }
}

container.addEventListener('click', () => {
  if (state.stage !== 'opening') return;
  state.stage = 'charging';
  state.chargeTimer = 0;
  document.body.classList.remove('stage-opening');

  soundEngine.playChargeUp(3.0);
});

let silhouetteTargetOpacity = 0.25;

function triggerExplosion() {
  state.stage = 'exploding';
  flashOverlay.classList.add('active');
  soundEngine.playExplosion();
  chargeLight.intensity = 0;
  ambientLight.intensity = 0.22;
  centerSpot.intensity = 2.5;
  disposeChargeParticles();

  jarGroup.updateMatrixWorld(true);
  const burstMatrix = jarGroup.matrixWorld.clone();
  const burstQuat = jarGroup.quaternion.clone();

  jarGroup.remove(intactJar);
  intactJar.geometry.dispose();
  intactJar.material.dispose();
  intactJar = null;
  jarGroup.position.set(0, 0, 0);
  jarGroup.scale.setScalar(1.0);
  jarGroup.rotation.set(0, jarGroup.rotation.y, 0);

  // Stage 2 작업대 부감 시점으로 부드럽게 전환 (applyCameraTransform에서 보간)
  state.zoomDist = 11.4;
  state.camYRatio = 0.52;
  state.camZRatio = 0.88;
  state.lookY = -0.35;
  state.camLiftY = 0;

  // 파편 균일 분산을 위해 각도 셔플
  const total = state.shards.length;
  const sectorStep = (Math.PI * 2) / total;

  state.shards.forEach((shard, idx) => {
    const mats = shard.isHint ? hintMaterials : normalMaterials;
    const mesh = new THREE.Mesh(shard.geometry, mats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { shardId: shard.id };

    const worldNormal = shard.normalLocal.clone().applyQuaternion(burstQuat).normalize();

    // 첫 프레임부터 뭉치지 않도록 법선 방향으로 살짝 벌려서 출발
    const startPos = shard.centerLocal
      .clone()
      .applyMatrix4(burstMatrix)
      .addScaledVector(worldNormal, 0.14 + Math.random() * 0.12);
    mesh.position.copy(startPos);
    mesh.quaternion.copy(burstQuat);

    // 3단 링(근/중/외곽) + 섹터 기반 배치로 정돈된 산개
    const ratio = idx / total;
    let minR, maxR;
    if (ratio < 0.4) {
      minR = 3.8;
      maxR = 6.4;
    } else if (ratio < 0.85) {
      minR = 6.5;
      maxR = 11.2;
    } else {
      minR = 11.3;
      maxR = 14.8;
    }

    const baseAngle = Math.atan2(worldNormal.z, worldNormal.x);
    const jitter = (Math.random() - 0.5) * 0.45 + (idx % 3 - 1) * sectorStep * 2.2;
    const angle = baseAngle + jitter;
    const targetDist = minR + Math.random() * (maxR - minR);
    const targetX = Math.max(-16.0, Math.min(16.0, Math.cos(angle) * targetDist));
    const targetZ = Math.max(-13.0, Math.min(13.0, Math.sin(angle) * targetDist * 0.85));

    // 위쪽 파편은 살짝 뜨고, 옆/아래 파편은 수평으로 산산조각 나도록 속도 차별화
    const vy = shard.normalLocal.y > 0.25
      ? 1.8 + Math.random() * 2.4
      : -0.3 + Math.random() * 2.2;
    const dropDist = Math.max(0.1, startPos.y - (TABLE_Y + 0.16));
    const flightTime = (vy + Math.sqrt(Math.max(0.01, vy * vy + 44 * dropDist))) / 22;
    const vx = (targetX - startPos.x) / flightTime;
    const vz = (targetZ - startPos.z) / flightTime;

    const yawQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      shard.initialAngle
    );
    const tiltQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((Math.random() - 0.5) * 0.18, 0, (Math.random() - 0.5) * 0.18)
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

  // 폭발 잔상이 가라앉은 뒤 실루엣 항아리 등장 (투명도 0에서 서서히 페이드인)
  setTimeout(() => {
    silhouetteJar = createSilhouetteMoonJar();
    silhouetteTargetOpacity = silhouetteJar.material.opacity || 0.25;
    silhouetteJar.material.transparent = true;
    silhouetteJar.material.opacity = 0;
    jarGroup.add(silhouetteJar);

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

  // 입구/굽 테두리 힌트 파편을 인벤토리 앞쪽에 우선 정렬
  const orderedIds = [...state.inventoryIds].sort((a, b) => {
    const ha = state.shards[a].isHint ? 0 : 1;
    const hb = state.shards[b].isHint ? 0 : 1;
    return ha - hb || a - b;
  });

  orderedIds.forEach((shardId) => {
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

  // 정답 위치 근접도 및 회전 판정 -> 자석 스냅 + 금빛 발광 피드백
  const fit = evaluateShardFit(shard, state.dragMesh);
  if (fit.isFit) {
    state.dragMesh.position.lerp(fit.targetWorldPos, 0.78);
    state.dragMesh.quaternion.slerp(jarGroup.quaternion, 0.78);
  }

  dragHud.classList.toggle('snap-ready', fit.isFit);
  state.dragMesh.material.forEach((m) => {
    if (m.emissive) {
      m.emissive.setHex(fit.proximityGlow > 0.02 ? 0xd4af37 : 0x000000);
      m.emissiveIntensity = fit.proximityGlow;
    }
  });
}

function getScreenPlaneTwist(shard, dragQuat, jarQuat, camDir) {
  const ref = Math.abs(shard.normalLocal.y) < 0.9
    ? new THREE.Vector3(0, 1, 0)
    : new THREE.Vector3(1, 0, 0);
  const tangentLocal = new THREE.Vector3().crossVectors(ref, shard.normalLocal).normalize();

  const dragTangent = tangentLocal.clone().applyQuaternion(dragQuat);
  dragTangent.addScaledVector(camDir, -dragTangent.dot(camDir));

  const targetTangent = tangentLocal.clone().applyQuaternion(jarQuat);
  targetTangent.addScaledVector(camDir, -targetTangent.dot(camDir));

  if (dragTangent.lengthSq() < 1e-6 || targetTangent.lengthSq() < 1e-6) {
    return dragQuat.angleTo(jarQuat);
  }

  dragTangent.normalize();
  targetTangent.normalize();
  const dot = Math.max(-1, Math.min(1, dragTangent.dot(targetTangent)));
  return Math.acos(dot);
}

function evaluateShardFit(shard, dragMesh) {
  jarGroup.updateMatrixWorld(true);
  const targetWorldPos = shard.centerLocal.clone().applyMatrix4(jarGroup.matrixWorld);
  const worldNormal = shard.normalLocal
    .clone()
    .applyQuaternion(jarGroup.quaternion)
    .normalize();

  const toCamera = new THREE.Vector3().subVectors(camera.position, targetWorldPos).normalize();
  const isFacingFront = worldNormal.dot(toCamera) > 0.0;

  const targetNDC = targetWorldPos.clone().project(camera);
  const distNDC = Math.hypot(targetNDC.x - state.mouseNDC.x, targetNDC.y - state.mouseNDC.y);
  const isPositionMatch = distNDC < 0.22;

  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const angleDiff = getScreenPlaneTwist(shard, dragMesh.quaternion, jarGroup.quaternion, camDir);
  const isAngleMatch = angleDiff < 0.78; // 약 ±45도

  const isFit = isFacingFront && isPositionMatch && isAngleMatch;
  let proximityGlow = 0;
  if (isFacingFront && distNDC < 0.34) {
    const posFactor = 1 - distNDC / 0.34;
    const angleFactor = Math.max(0.25, 1 - angleDiff / Math.PI);
    proximityGlow = isFit ? 0.65 : Math.min(0.45, posFactor * angleFactor * 0.55);
  }

  return { isFit, proximityGlow, targetWorldPos, isFacingFront, distNDC, angleDiff };
}

function dropDraggedShard() {
  if (state.draggingShardId === null || !state.dragMesh) return;

  const shardId = state.draggingShardId;
  const shard = state.shards[shardId];
  const fit = evaluateShardFit(shard, state.dragMesh);

  scene.remove(state.dragMesh);
  state.dragMesh.material.forEach((m) => m.dispose());
  state.dragMesh = null;
  state.draggingShardId = null;
  dragHud.classList.add('hidden');
  dragHud.classList.remove('snap-ready');

  if (fit.isFit) {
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
  if (state.stage === 'opening') {
    soundEngine.warmup();
    return;
  }
  if (state.stage !== 'puzzle') return;
  if (e.target.closest('#inventory-bar')) return;
  if (state.draggingShardId !== null) return;

  if (e.button === 0) {
    state.isRotatingJar = true;
    state.lastPointer = { x: e.clientX, y: e.clientY };
  }
});

window.addEventListener('pointermove', (e) => {
  if (state.stage === 'opening') {
    soundEngine.warmup();
  }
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

function renderUnlockedLetter(plainText) {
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
}

function letterErrorMessage(code) {
  if (code === 'PUZZLE_INCOMPLETE') {
    return '모든 파편을 복원한 뒤에 봉인을 풀 수 있습니다.';
  }
  if (code === 'PAYLOAD_NOT_CONFIGURED') {
    return '편지 암호문이 아직 설정되지 않았습니다.';
  }
  if (code === 'WEB_CRYPTO_UNAVAILABLE') {
    return '이 브라우저에서는 편지를 열 수 없습니다.';
  }
  return '비밀번호가 올바르지 않거나 편지 데이터가 손상되었습니다.';
}

function showUnlockedLetter() {
  letterUnlockPanel.classList.add('hidden');
  letterBodyEl.classList.remove('hidden');
  letterSessionNote.classList.remove('hidden');
}

function showLockedLetter() {
  letterUnlockPanel.classList.remove('hidden');
  letterBodyEl.classList.add('hidden');
  letterSessionNote.classList.add('hidden');
  letterUnlockError.classList.add('hidden');
  letterUnlockError.textContent = '';
  letterPasswordInput.value = '';
}

function openLetterModal() {
  if (state.letterOpened) return;
  state.letterOpened = true;

  if (state.unlockedLetterText) showUnlockedLetter();
  else showLockedLetter();

  letterModal.classList.remove('hidden');
  if (!state.unlockedLetterText) {
    setTimeout(() => letterPasswordInput.focus(), 120);
  }
}

letterUnlockForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = letterPasswordInput.value;

  if (!password) {
    letterUnlockError.textContent = '비밀번호를 입력해 주세요.';
    letterUnlockError.classList.remove('hidden');
    letterPasswordInput.focus();
    return;
  }

  letterUnlockBtn.disabled = true;
  letterUnlockBtn.textContent = '확인 중...';
  letterUnlockError.classList.add('hidden');

  try {
    const plainText = await decryptLetter(
      state.placedIds.size,
      state.shards.length,
      password
    );
    state.unlockedLetterText = plainText;
    letterPasswordInput.value = '';
    renderUnlockedLetter(plainText);
    showUnlockedLetter();
  } catch (err) {
    letterUnlockError.textContent = letterErrorMessage(err && err.message);
    letterUnlockError.classList.remove('hidden');
    letterPasswordInput.select();
  } finally {
    letterUnlockBtn.disabled = false;
    letterUnlockBtn.textContent = '봉인 해제';
  }
});

replayBtn.addEventListener('click', () => {
  letterModal.classList.add('hidden');
  reopenLetterWrap.classList.remove('hidden');
});

reopenLetterBtn.addEventListener('click', () => {
  reopenLetterWrap.classList.add('hidden');
  letterModal.classList.remove('hidden');
});

// ==================== 메인 애니메이션 루프 ====================
const clock = new THREE.Clock();
let openingElapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Stage 1-A: 미세한 부유 호흡 + 커서 근접 시 은은한 반응으로 클릭 유도
  if (state.stage === 'opening') {
    openingElapsed += dt;
    jarGroup.rotation.y += dt * 0.45;
    jarGroup.position.y = Math.sin(openingElapsed * 1.6) * 0.035;
    originRing.material.opacity = 0.12 + 0.08 * Math.sin(openingElapsed * 2.2);

    if (intactJar) {
      const distCenter = Math.hypot(state.mouseNDC.x, state.mouseNDC.y);
      const hoverTarget = distCenter < 0.36 ? 0.14 : 0.02;
      intactJar.material.emissiveIntensity +=
        (hoverTarget - intactJar.material.emissiveIntensity) * (1 - Math.exp(-8 * dt));
    }
  }

  // Stage 1-B: 짧은 응축 -> 초월적 부양(크기 유지·확장 + 카메라 근접) -> 0.2초 정적 -> 파쇄
  if (state.stage === 'charging') {
    state.chargeTimer += dt;
    const t = state.chargeTimer;
    if (!chargeHalo) spawnChargeHalo();

    if (t < 1.1) {
      // Phase 1 (0 ~ 1.1s): 살짝 힘을 모으며(0.94) 내부 백색 빛 응축
      const p1 = t / 1.1;
      const easeInOut = p1 < 0.5 ? 2 * p1 * p1 : 1 - Math.pow(-2 * p1 + 2, 2) / 2;
      jarGroup.scale.setScalar(1.0 - 0.06 * easeInOut);
      jarGroup.position.y = 0;
      jarGroup.rotation.y += dt * (0.45 + 0.55 * p1);

      if (intactJar) {
        intactJar.material.emissiveIntensity = 0.02 + 1.65 * easeInOut;
      }
      chargeLight.intensity = 3.2 * easeInOut;
      ambientLight.intensity = 0.22 + 0.15 * easeInOut;
      centerSpot.intensity = 2.5 + 0.9 * easeInOut;

      if (chargeHalo) {
        chargeHalo.position.set(0, 0.1, 0);
        chargeHalo.material.opacity = 0.42 * easeInOut;
        const s = 3.2 + 1.0 * easeInOut;
        chargeHalo.scale.set(s, s, 1);
      }
    } else if (t < 3.0) {
      // Phase 2 (1.1 ~ 3.0s): 크기를 되찾아 확장(1.04)하며 부양 + 카메라가 살짝 다가감
      const p2 = (t - 1.1) / 1.9;
      const easeOut = 1 - Math.pow(1 - p2, 2.0);
      const liftY = 1.65 * easeOut;

      jarGroup.scale.setScalar(0.94 + 0.1 * easeOut);
      jarGroup.rotation.y += dt * (1.0 + 8.5 * p2 * p2);

      const shake = p2 > 0.65 ? 0.028 * ((p2 - 0.65) / 0.35) : 0;
      jarGroup.position.set(
        (Math.random() - 0.5) * shake,
        liftY + (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake
      );

      state.zoomDist = 10.6 - 0.9 * easeOut;
      state.camLiftY = liftY * 0.7;
      applyCameraTransform(false, dt);

      if (intactJar) {
        intactJar.material.emissiveIntensity = 1.67 + 3.4 * p2;
      }
      chargeLight.intensity = 3.2 + 6.8 * p2;
      chargeLight.position.y = 0.2 + liftY;
      ambientLight.intensity = 0.37 + 0.12 * p2;
      centerSpot.intensity = 3.4 + 0.8 * p2;

      if (chargeHalo) {
        chargeHalo.position.set(0, liftY + 0.1, 0);
        chargeHalo.material.opacity = 0.42 + 0.48 * p2;
        const s = 4.2 + 3.6 * p2;
        chargeHalo.scale.set(s, s, 1);
      }

      if (!chargeParticles) spawnChargeParticles();
      if (chargeParticles && chargeParticleVelocities) {
        chargeParticles.position.set(0, liftY, 0);
        chargeParticles.material.opacity = Math.min(0.95, p2 * 1.5);
        const posAttr = chargeParticles.geometry.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          posAttr.array[i * 3] += chargeParticleVelocities[i * 3] * dt;
          posAttr.array[i * 3 + 1] += chargeParticleVelocities[i * 3 + 1] * dt;
          posAttr.array[i * 3 + 2] += chargeParticleVelocities[i * 3 + 2] * dt;
        }
        posAttr.needsUpdate = true;
      }
    } else if (t < 3.2) {
      // Phase 3 (3.0 ~ 3.2s): 폭발 직전 0.2초의 짧은 정적
      jarGroup.scale.setScalar(1.04);
      jarGroup.position.set(0, 1.65, 0);
      state.zoomDist = 9.7;
      state.camLiftY = 1.65 * 0.7;
      applyCameraTransform(false, dt);

      if (intactJar) {
        intactJar.material.emissiveIntensity = 5.1;
      }
      chargeLight.intensity = 10.0;
      chargeLight.position.y = 1.85;
      if (chargeHalo) {
        chargeHalo.position.set(0, 1.75, 0);
        chargeHalo.material.opacity = 0.94;
        chargeHalo.scale.set(7.8, 7.8, 1);
      }
    } else {
      triggerExplosion();
    }
  }

  if (state.stage === 'exploding') {
    applyCameraTransform(false, dt);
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
