// 달항아리(Moon Jar) 3D 생성 및 매끈한 보로노이 다각형 79조각 분할 엔진

const THREE = window.THREE;

export const TOTAL_SHARDS = 79;
export const JAR_WALL_THICKNESS = 0.11;

// (theta, v) -> 2D 전개 좌표계 스케일 (원주 2*PI*1.45 ≈ 9.11, 높이 4.4)
const U_SCALE = 1.45;
const V_HEIGHT = 4.4;
const PERIOD_W = Math.PI * 2 * U_SCALE;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 한국 전통 달항아리(Moon Jar)의 단면 프로파일(반지름 r, 높이 y) 반환
 * v in [0, 1], y in [-2.2, 2.2]
 */
export function moonJarProfile(v) {
  const clamped = Math.max(0, Math.min(1, v));
  const y = -2.2 + clamped * V_HEIGHT;
  let r;
  if (clamped < 0.08) {
    const t = clamped / 0.08;
    r = 0.72 + 0.18 * Math.sin((t * Math.PI) / 2);
  } else if (clamped > 0.91) {
    const t = (clamped - 0.91) / 0.09;
    r = 0.92 + 0.15 * Math.pow(t, 1.35);
  } else {
    const t = (clamped - 0.08) / 0.83;
    const belly = Math.sin(t * Math.PI);
    const upperBias = Math.sin(t * Math.PI * 0.85 + 0.15);
    r = 0.88 + 1.04 * Math.pow(belly, 0.78) * (0.85 + 0.2 * upperBias);
  }
  return { r, y };
}

function moonJarPoint(v, theta) {
  const { r, y } = moonJarProfile(v);
  return new THREE.Vector3(r * Math.cos(theta), y, r * Math.sin(theta));
}

function moonJarNormal(v, theta) {
  const eps = 0.002;
  const p0 = moonJarProfile(v - eps);
  const p1 = moonJarProfile(v + eps);
  const dr = p1.r - p0.r;
  const dy = p1.y - p0.y;
  return new THREE.Vector3(dy * Math.cos(theta), -dr, dy * Math.sin(theta)).normalize();
}

/**
 * 3D 도자기 유약 반사를 위한 프로시저럴 스튜디오 환경맵 생성
 */
export function createPorcelainEnvMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#22252e');
  bg.addColorStop(0.5, '#0a0a0d');
  bg.addColorStop(1, '#040406');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
  ctx.beginPath();
  ctx.ellipse(145, 72, 42, 22, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(215, 232, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(380, 95, 28, 48, 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 225, 175, 0.35)';
  ctx.fillRect(210, 20, 90, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

/**
 * 도자기 유약(외/내면) & 거친 태토 파단면(두께 단면) 재질 쌍 생성
 */
export function createPorcelainMaterials(envMap, isHint = false) {
  const glazedMat = new THREE.MeshPhysicalMaterial({
    color: isHint ? 0xfcf9f0 : 0xf4f0e8,
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 0.95,
    clearcoatRoughness: 0.1,
    reflectivity: 0.9,
    envMap,
    envMapIntensity: 1.18,
    emissive: isHint ? 0xd4af37 : 0x000000,
    emissiveIntensity: isHint ? 0.18 : 0,
  });

  const fractureEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xc5bdb0,
    roughness: 0.88,
    metalness: 0.0,
    emissive: isHint ? 0xb58d28 : 0x000000,
    emissiveIntensity: isHint ? 0.15 : 0,
  });

  return [glazedMat, fractureEdgeMat];
}

/**
 * Stage 1 오프닝용 두꺼운 입체 순백 달항아리 생성
 */
export function createIntactMoonJar(envMap) {
  const points = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const { r, y } = moonJarProfile(i / steps);
    points.push(new THREE.Vector2(r, y));
  }
  for (let i = steps; i >= 0; i--) {
    const { r, y } = moonJarProfile(i / steps);
    points.push(new THREE.Vector2(Math.max(0.05, r - JAR_WALL_THICKNESS), y));
  }
  const bottomOuter = moonJarProfile(0);
  points.push(new THREE.Vector2(bottomOuter.r, bottomOuter.y));

  const geo = new THREE.LatheGeometry(points, 72);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xf7f4ec,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMap,
    envMapIntensity: 1.25,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Stage 1 & 2 달항아리를 받치는 어두운 원형 목재 좌대(Pedestal)
 */
export function createWoodenPedestal() {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x1e1714,
    roughness: 0.6,
    metalness: 0.08,
  });

  const topDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.16, 48), woodMat);
  topDisc.position.y = -2.28;
  topDisc.receiveShadow = true;
  topDisc.castShadow = true;

  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.24, 0.14, 48), woodMat);
  baseRing.position.y = -2.41;
  baseRing.receiveShadow = true;
  baseRing.castShadow = true;

  group.add(topDisc, baseRing);
  return group;
}

/**
 * Stage 2 조립용 반투명 회색 실루엣 달항아리 생성
 */
export function createSilhouetteMoonJar() {
  const points = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const { r, y } = moonJarProfile(i / steps);
    points.push(new THREE.Vector2(r * 0.96, y));
  }
  const geo = new THREE.LatheGeometry(points, 64);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x7b838e,
    roughness: 0.5,
    metalness: 0.05,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return new THREE.Mesh(geo, mat);
}

/**
 * 79개의 결정론적 시드 (전개 2D 좌표 x in [0, PERIOD_W), y in [0, V_HEIGHT])
 */
function generate79Seeds() {
  const rand = mulberry32(20261130);
  const seeds = [];

  // 1. 상단 입구 8조각
  for (let i = 0; i < 8; i++) {
    const theta = ((i + 0.5) / 8) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    const v = 0.905 + (rand() - 0.5) * 0.04;
    seeds.push({ theta, v, isHint: true });
  }

  // 2. 하단 굽 7조각
  for (let i = 0; i < 7; i++) {
    const theta = ((i + 0.5) / 7) * Math.PI * 2 + (rand() - 0.5) * 0.24;
    const v = 0.08 + (rand() - 0.5) * 0.035;
    seeds.push({ theta, v, isHint: true });
  }

  // 3. 몸체 64조각 (격자 + 충분한 지터로 자연스러운 불규칙 크기)
  const cols = 16;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jitterC = (rand() - 0.5) * 0.55;
      const jitterR = (rand() - 0.5) * 0.45;
      const theta = (((c + 0.5 + (r % 2) * 0.45 + jitterC) / cols) * Math.PI * 2) % (Math.PI * 2);
      const v = 0.16 + ((r + 0.5 + jitterR) / rows) * 0.68;
      seeds.push({
        theta: (theta + Math.PI * 2) % (Math.PI * 2),
        v: Math.max(0.14, Math.min(0.85, v)),
        isHint: false,
      });
    }
  }

  return seeds.map((s, idx) => ({
    id: idx,
    isHint: s.isHint,
    x: s.theta * U_SCALE,
    y: s.v * V_HEIGHT,
  }));
}

/**
 * Sutherland-Hodgman 반평면 클리핑: dot(P - mid, dir) <= 0 인 영역 유지
 */
function clipPolygonHalfPlane(poly, midX, midY, dirX, dirY) {
  if (poly.length === 0) return [];
  const out = [];
  const isInside = (p) => (p.x - midX) * dirX + (p.y - midY) * dirY <= 1e-7;

  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const currIn = isInside(curr);
    const prevIn = isInside(prev);

    if (currIn !== prevIn) {
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const denom = dx * dirX + dy * dirY;
      if (Math.abs(denom) > 1e-9) {
        const t = ((midX - prev.x) * dirX + (midY - prev.y) * dirY) / denom;
        out.push({
          x: prev.x + t * dx,
          y: prev.y + t * dy,
        });
      }
    }
    if (currIn) {
      out.push(curr);
    }
  }
  return out;
}

/**
 * 에지 (A -> B)를 3구간으로 세분화하고 인접 파편과 100% 동일하게 맞물리는 미세 곡선 균열 적용
 */
function subdivideEdgeWithDeterministicCrack(a, b) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 0.08) return [a];

  // 상단/하단 림 경계(y=0 또는 y=V_HEIGHT)는 직선 유지
  const onBoundary =
    (Math.abs(a.y) < 1e-4 && Math.abs(b.y) < 1e-4) ||
    (Math.abs(a.y - V_HEIGHT) < 1e-4 && Math.abs(b.y - V_HEIGHT) < 1e-4);
  if (onBoundary) {
    return [
      a,
      { x: a.x + (b.x - a.x) * 0.33, y: a.y + (b.y - a.y) * 0.33 },
      { x: a.x + (b.x - a.x) * 0.67, y: a.y + (b.y - a.y) * 0.67 },
    ];
  }

  // 주기 경계(x +- PERIOD_W)에서도 동일 해시가 나오도록 정규화 좌표로 시드 계산
  const wrapX = (x) => ((x % PERIOD_W) + PERIOD_W) % PERIOD_W;
  const ax = wrapX(a.x), ay = a.y;
  const bx = wrapX(b.x), by = b.y;
  const swap = ax > bx || (Math.abs(ax - bx) < 1e-5 && ay > by);

  const p1 = swap ? { x: bx, y: by } : { x: ax, y: ay };
  const p2 = swap ? { x: ax, y: ay } : { x: bx, y: by };

  const hashVal =
    Math.sin(p1.x * 12.9898 + p1.y * 78.233 + p2.x * 37.719 + p2.y * 93.989) * 43758.5453;
  const f1 = hashVal - Math.floor(hashVal) - 0.5;
  const hashVal2 =
    Math.sin(p1.x * 45.164 + p1.y * 19.317 + p2.x * 61.823 + p2.y * 11.412) * 28461.123;
  const f2 = hashVal2 - Math.floor(hashVal2) - 0.5;

  // 방향 독립적인 정규 법선 벡터
  let nx = -(b.y - a.y) / len;
  let ny = (b.x - a.x) / len;
  if (swap) {
    nx = -nx;
    ny = -ny;
  }

  const amp = Math.min(0.055, len * 0.08);
  const t1 = 0.33;
  const t2 = 0.67;
  const d1 = (swap ? f2 : f1) * amp;
  const d2 = (swap ? f1 : f2) * amp;

  return [
    a,
    { x: a.x + (b.x - a.x) * t1 + nx * d1, y: a.y + (b.y - a.y) * t1 + ny * d1 },
    { x: a.x + (b.x - a.x) * t2 + nx * d2, y: a.y + (b.y - a.y) * t2 + ny * d2 },
  ];
}

/**
 * 매끈한 3D 곡면 + 두꺼운 파단면을 가진 79개 보로노이 파편 생성
 */
export function buildPorcelainShards() {
  const seeds = generate79Seeds();
  const rand = mulberry32(998877);
  const shards = [];

  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    // 초기 바운딩 박스
    let poly = [
      { x: s.x - 3.5, y: 0 },
      { x: s.x + 3.5, y: 0 },
      { x: s.x + 3.5, y: V_HEIGHT },
      { x: s.x - 3.5, y: V_HEIGHT },
    ];

    // 주기적 래핑(-1, 0, +1) 포함 모든 이웃 시드로 보로노이 클리핑
    for (let j = 0; j < seeds.length; j++) {
      for (const shift of [-1, 0, 1]) {
        if (i === j && shift === 0) continue;
        const nx = seeds[j].x + shift * PERIOD_W;
        const ny = seeds[j].y;
        const dx = nx - s.x;
        const dy = ny - s.y;
        if (dx * dx + dy * dy > 16) continue;
        poly = clipPolygonHalfPlane(poly, (s.x + nx) / 2, (s.y + ny) / 2, dx, dy);
      }
    }

    if (poly.length < 3) continue;

    // 2D 다각형의 CW 방향 통일 (CCW이면 뒤집어서 3D 외향 와인딩 일치)
    let area = 0;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      area += a.x * b.y - b.x * a.y;
    }
    if (area > 0) {
      poly.reverse();
    }

    // 중복 근접 정점 정리
    const cleanPoly = [];
    for (let k = 0; k < poly.length; k++) {
      const prev = cleanPoly[cleanPoly.length - 1];
      if (!prev || Math.hypot(poly[k].x - prev.x, poly[k].y - prev.y) > 1e-4) {
        cleanPoly.push(poly[k]);
      }
    }
    if (
      cleanPoly.length > 2 &&
      Math.hypot(
        cleanPoly[0].x - cleanPoly[cleanPoly.length - 1].x,
        cleanPoly[0].y - cleanPoly[cleanPoly.length - 1].y
      ) < 1e-4
    ) {
      cleanPoly.pop();
    }
    if (cleanPoly.length < 3) continue;

    // 외곽선 세분화 (자연스러운 도자기 균열 곡선)
    const perim2D = [];
    for (let k = 0; k < cleanPoly.length; k++) {
      const a = cleanPoly[k];
      const b = cleanPoly[(k + 1) % cleanPoly.length];
      const segs = subdivideEdgeWithDeterministicCrack(a, b);
      perim2D.push(...segs);
    }

    // 다각형 중심(2D) 및 중간 링(곡률 보존용) 계산
    const cent2D = { x: 0, y: 0 };
    for (const p of perim2D) {
      cent2D.x += p.x;
      cent2D.y += p.y;
    }
    cent2D.x /= perim2D.length;
    cent2D.y /= perim2D.length;

    const midRing2D = perim2D.map((p) => ({
      x: cent2D.x + (p.x - cent2D.x) * 0.55,
      y: cent2D.y + (p.y - cent2D.y) * 0.55,
    }));

    const toVert = (pt2D) => {
      const theta = pt2D.x / U_SCALE;
      const v = Math.max(0, Math.min(1, pt2D.y / V_HEIGHT));
      const out = moonJarPoint(v, theta);
      const norm = moonJarNormal(v, theta);
      const inn = out.clone().addScaledVector(norm, -JAR_WALL_THICKNESS);
      return { out, inn, norm };
    };

    const cVert = toVert(cent2D);
    const mVerts = midRing2D.map(toVert);
    const pVerts = perim2D.map(toVert);

    // 3D 중심점 계산
    const center = new THREE.Vector3();
    for (const pv of pVerts) center.add(pv.out);
    center.divideScalar(pVerts.length);

    const normalLocal = cVert.norm.clone();

    const glazedPos = [];
    const glazedNorm = [];
    const wallPos = [];
    const wallNorm = [];
    const boundaryPts = [];

    const pushV = (posArr, normArr, p, n) => {
      posArr.push(p.x - center.x, p.y - center.y, p.z - center.z);
      normArr.push(n.x, n.y, n.z);
    };

    const addOuterInnerTri = (va, vb, vc) => {
      // 와인딩 안전 확인: 외향 법선과 일치하도록 정렬
      const e1 = new THREE.Vector3().subVectors(vb.out, va.out);
      const e2 = new THREE.Vector3().subVectors(vc.out, va.out);
      const triN = new THREE.Vector3().crossVectors(e1, e2);
      const flip = triN.dot(va.norm) < 0;

      const tA = va, tB = flip ? vc : vb, tC = flip ? vb : vc;

      // 외벽
      pushV(glazedPos, glazedNorm, tA.out, tA.norm);
      pushV(glazedPos, glazedNorm, tB.out, tB.norm);
      pushV(glazedPos, glazedNorm, tC.out, tC.norm);

      // 내벽 (반전)
      pushV(glazedPos, glazedNorm, tA.inn, tA.norm.clone().negate());
      pushV(glazedPos, glazedNorm, tC.inn, tC.norm.clone().negate());
      pushV(glazedPos, glazedNorm, tB.inn, tB.norm.clone().negate());
    };

    const n = pVerts.length;
    for (let k = 0; k < n; k++) {
      const next = (k + 1) % n;
      // 1. 중심 팬 삼각형
      addOuterInnerTri(cVert, mVerts[k], mVerts[next]);
      // 2. 외곽 링 쿼드 (삼각형 2개)
      addOuterInnerTri(mVerts[k], pVerts[k], pVerts[next]);
      addOuterInnerTri(mVerts[k], pVerts[next], mVerts[next]);

      // 3. 두꺼운 파단면 단면 벽체 (pVerts[k] -> pVerts[next])
      const a = pVerts[k];
      const b = pVerts[next];
      const edgeDir = new THREE.Vector3().subVectors(b.out, a.out);
      const outFromCenter = new THREE.Vector3()
        .addVectors(a.out, b.out)
        .multiplyScalar(0.5)
        .sub(center);

      const eIn = new THREE.Vector3().subVectors(a.inn, a.out);
      let wNorm = new THREE.Vector3().crossVectors(eIn, edgeDir).normalize();
      const flipWall = wNorm.dot(outFromCenter) < 0;
      if (flipWall) wNorm.negate();

      if (!flipWall) {
        pushV(wallPos, wallNorm, a.out, wNorm);
        pushV(wallPos, wallNorm, a.inn, wNorm);
        pushV(wallPos, wallNorm, b.inn, wNorm);

        pushV(wallPos, wallNorm, a.out, wNorm);
        pushV(wallPos, wallNorm, b.inn, wNorm);
        pushV(wallPos, wallNorm, b.out, wNorm);
      } else {
        pushV(wallPos, wallNorm, a.out, wNorm);
        pushV(wallPos, wallNorm, b.inn, wNorm);
        pushV(wallPos, wallNorm, a.inn, wNorm);

        pushV(wallPos, wallNorm, a.out, wNorm);
        pushV(wallPos, wallNorm, b.out, wNorm);
        pushV(wallPos, wallNorm, b.inn, wNorm);
      }

      // 4. 킨츠기 금박 라인
      const offA = a.norm.clone().multiplyScalar(0.008);
      const offB = b.norm.clone().multiplyScalar(0.008);
      boundaryPts.push(
        a.out.x + offA.x - center.x, a.out.y + offA.y - center.y, a.out.z + offA.z - center.z,
        b.out.x + offB.x - center.x, b.out.y + offB.y - center.y, b.out.z + offB.z - center.z
      );
    }

    const totalPositions = new Float32Array(glazedPos.length + wallPos.length);
    totalPositions.set(glazedPos, 0);
    totalPositions.set(wallPos, glazedPos.length);

    const totalNormals = new Float32Array(glazedNorm.length + wallNorm.length);
    totalNormals.set(glazedNorm, 0);
    totalNormals.set(wallNorm, glazedNorm.length);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(totalPositions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(totalNormals, 3));

    const glazedVertexCount = glazedPos.length / 3;
    const wallVertexCount = wallPos.length / 3;
    geometry.clearGroups();
    geometry.addGroup(0, glazedVertexCount, 0);
    geometry.addGroup(glazedVertexCount, wallVertexCount, 1);

    const kintsugiGeo = new THREE.BufferGeometry();
    kintsugiGeo.setAttribute('position', new THREE.Float32BufferAttribute(boundaryPts, 3));

    const layFlatQuat = new THREE.Quaternion().setFromUnitVectors(
      normalLocal,
      new THREE.Vector3(0, 1, 0)
    );
    const faceCameraQuat = new THREE.Quaternion().setFromUnitVectors(
      normalLocal,
      new THREE.Vector3(0, 0, 1)
    );

    const svgPath = buildShardThumbnailSVG(pVerts, center, faceCameraQuat);

    shards.push({
      id: i,
      hash: `SHARD_${String(i).padStart(2, '0')}_${Math.floor(rand() * 1e6).toString(36)}`,
      isHint: s.isHint,
      centerLocal: center,
      normalLocal,
      layFlatQuat,
      faceCameraQuat,
      geometry,
      kintsugiGeo,
      svgPath,
      initialAngle: rand() * Math.PI * 2,
    });
  }

  return shards;
}

function buildShardThumbnailSVG(pVerts, center, faceCameraQuat) {
  const pts2D = pVerts.map((pv) => {
    const q = pv.out.clone().sub(center).applyQuaternion(faceCameraQuat);
    return { x: q.x, y: -q.y };
  });

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts2D) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const w = Math.max(0.01, maxX - minX);
  const h = Math.max(0.01, maxY - minY);
  const scale = 34 / Math.max(w, h);
  const ox = 22 - ((minX + maxX) / 2) * scale;
  const oy = 22 - ((minY + maxY) / 2) * scale;

  const d =
    pts2D
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x * scale + ox).toFixed(1)},${(p.y * scale + oy).toFixed(1)}`)
      .join('') + 'Z';

  return `<svg width="44" height="44" viewBox="0 0 44 44" xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="#f2efe9" stroke="#8e867a" stroke-width="1"/></svg>`;
}
