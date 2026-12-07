import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { THEME_CONFIGS, type GestureType, type LightMode, type TreeTheme } from '../types';
import { audioEngine } from '../utils/audio';

interface ChristmasTreeCanvasProps {
  theme: TreeTheme;
  lightMode: LightMode;
  gesture: GestureType;
  bloomed: boolean;
  handX: number; // -1 ~ 1
  handY: number; // -1 ~ 1
  twoHandZoom: number | null; // 0 ~ 1（双手间距缩放）
  celebrateSignal: number;
  photos: string[];
  photoCaptions?: string[];
  activePhotoIndex: number | null;
  onSelectPhotoIndex?: (index: number | null) => void;
  getFrontPhotoIndexRef?: React.MutableRefObject<(() => number) | null>;
  canvasElRef?: React.MutableRefObject<HTMLCanvasElement | null>;
}

interface InstanceTransformData {
  treePos: THREE.Vector3;
  treeQuat: THREE.Quaternion;
  treeScale: THREE.Vector3;
  bloomPos: THREE.Vector3;
  bloomRotAxis: THREE.Vector3;
  phase: number;
  colorWeight: number;
  hNorm?: number;
  isSnowTip?: boolean;
  colorIdx?: number;
}

/** 生成深邃夜空径向渐变背景贴图，与 Bloom 后期无缝融合 */
function createSkyBackdropTexture(topHex: string, bottomHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 185, 20, 256, 256, 385);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // 背景远处微弱星空点缀
  for (let i = 0; i < 65; i++) {
    const x = (Math.sin(i * 91.7) * 0.5 + 0.5) * 512;
    const y = (Math.cos(i * 53.3) * 0.5 + 0.5) * 340;
    const r = 0.6 + (i % 3) * 0.55;
    ctx.fillStyle = `rgba(255,255,255,${0.12 + (i % 4) * 0.08})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 生成柔和圆形发光粒子纹理 */
function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,250,235,0.85)');
  grad.addColorStop(0.6, 'rgba(255,240,210,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 生成十字星芒光晕纹理（树顶星专用） */
function createStarFlareTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 122);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.2, 'rgba(255,235,180,0.55)');
  g.addColorStop(0.55, 'rgba(255,205,120,0.12)');
  g.addColorStop(1, 'rgba(255,205,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(128, 128);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    const lg = ctx.createLinearGradient(-122, 0, 122, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, i % 2 === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(255,245,215,0.42)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(-122, -2, 244, 4);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 生成拐杖糖红白斜条纹贴图 */
function createCandyCaneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff5f5';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#d90429';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 15, 0);
    ctx.lineTo(i + 15 + 128, 128);
    ctx.lineTo(i + 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 创建 3D 红白拐杖糖几何体（J 形弯钩管体） */
function createCandyCaneGeometry(): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [
    new THREE.Vector3(0, -0.24, 0),
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(0.02, 0.19, 0),
    new THREE.Vector3(0.09, 0.24, 0),
    new THREE.Vector3(0.16, 0.20, 0),
    new THREE.Vector3(0.17, 0.12, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 22, 0.032, 10, false);
}

/** 创建 3D 金色圣诞小铃铛几何体 */
function createBellGeometry(): THREE.LatheGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.15),
    new THREE.Vector2(0.055, 0.14),
    new THREE.Vector2(0.085, 0.07),
    new THREE.Vector2(0.11, -0.04),
    new THREE.Vector2(0.145, -0.11),
    new THREE.Vector2(0.125, -0.12),
    new THREE.Vector2(0.09, -0.07),
  ];
  return new THREE.LatheGeometry(profile, 18);
}

/** 创建树顶 3D 丝带大蝴蝶结组 */
function createTopBowGroup(): { group: THREE.Group; mat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#d90429',
    emissive: '#590d22',
    emissiveIntensity: 0.25,
    roughness: 0.34,
    metalness: 0.28,
  });

  // 左右蝴蝶结双耳
  const loopGeo = new THREE.TorusGeometry(0.24, 0.068, 12, 24);
  const leftLoop = new THREE.Mesh(loopGeo, mat);
  leftLoop.scale.set(1.25, 0.72, 0.55);
  leftLoop.position.set(-0.24, 0.04, 0);
  leftLoop.rotation.z = 0.26;

  const rightLoop = new THREE.Mesh(loopGeo, mat);
  rightLoop.scale.set(1.25, 0.72, 0.55);
  rightLoop.position.set(0.24, 0.04, 0);
  rightLoop.rotation.z = -0.26;

  // 中心结扣
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), mat);
  knot.scale.set(1.1, 0.9, 0.85);

  // 左右两条垂坠丝带尾
  const tailGeo = new THREE.BoxGeometry(0.11, 0.58, 0.028);
  const leftTail = new THREE.Mesh(tailGeo, mat);
  leftTail.position.set(-0.15, -0.32, 0.02);
  leftTail.rotation.z = -0.22;

  const rightTail = new THREE.Mesh(tailGeo, mat);
  rightTail.position.set(0.15, -0.32, 0.02);
  rightTail.rotation.z = 0.22;

  group.add(leftLoop, rightLoop, knot, leftTail, rightTail);
  return { group, mat };
}

/** 创建 3D 倒角五角星几何体 */
function createStarTopperGeometry(outerR = 0.56, innerR = 0.24, depth = 0.14): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.045,
    bevelThickness: 0.055,
  });
  geo.center();
  return geo;
}

/** 生成带自定义手写配文的拍立得 3D 挂饰贴图 */
function createPolaroidTexture(imgSrc: string, caption?: string): Promise<THREE.CanvasTexture> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 576;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#faf6ee';
    ctx.fillRect(0, 0, 480, 576);
    ctx.strokeStyle = 'rgba(214, 175, 95, 0.65)';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 470, 566);

    const label = (caption || '').trim() || '★ Merry Christmas ★';

    const drawCaption = () => {
      ctx.fillStyle = '#5c4730';
      ctx.font = '600 26px "Noto Serif SC", "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 20), 240, 514);
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const boxX = 32;
      const boxY = 32;
      const boxW = 416;
      const boxH = 416;
      const scale = Math.max(boxW / img.width, boxH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = boxX + (boxW - drawW) / 2;
      const dy = boxY + (boxH - drawH) / 2;

      ctx.save();
      ctx.beginPath();
      ctx.rect(boxX, boxY, boxW, boxH);
      ctx.clip();
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();

      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      drawCaption();

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => {
      ctx.fillStyle = '#1b263b';
      ctx.fillRect(32, 32, 416, 416);
      drawCaption();
      const tex = new THREE.CanvasTexture(canvas);
      resolve(tex);
    };
    img.src = imgSrc;
  });
}

/** 计算星河散开位置（三旋臂太空星云分布） */
function makeGalaxyPosition(angleSeed: number, minR: number, maxR: number, heightSpread: number): THREE.Vector3 {
  const arm = Math.floor(Math.random() * 3);
  const r = minR + Math.pow(Math.random(), 0.78) * (maxR - minR);
  const spiralAngle = angleSeed * 0.35 + r * 0.52 + (arm * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.65;
  const y = 0.5 + (Math.random() - 0.5) * heightSpread * (0.45 + Math.exp(-r * 0.16));
  return new THREE.Vector3(Math.cos(spiralAngle) * r, y, Math.sin(spiralAngle) * r);
}

export const ChristmasTreeCanvas: React.FC<ChristmasTreeCanvasProps> = ({
  theme,
  lightMode,
  gesture,
  bloomed,
  handX,
  handY,
  twoHandZoom,
  celebrateSignal,
  photos,
  photoCaptions,
  activePhotoIndex,
  onSelectPhotoIndex,
  getFrontPhotoIndexRef,
  canvasElRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const stateRef = useRef({
    theme,
    lightMode,
    gesture,
    bloomed,
    handX,
    handY,
    twoHandZoom,
    photos,
    activePhotoIndex,
  });
  stateRef.current = {
    theme,
    lightMode,
    gesture,
    bloomed,
    handX,
    handY,
    twoHandZoom,
    photos,
    activePhotoIndex,
  };

  const celebrateTriggerRef = useRef(0);
  const photoGroupRef = useRef<THREE.Group | null>(null);
  const onSelectPhotoIndexRef = useRef(onSelectPhotoIndex);
  onSelectPhotoIndexRef.current = onSelectPhotoIndex;

  useEffect(() => {
    if (celebrateSignal > 0) {
      celebrateTriggerRef.current = 1.0;
    }
  }, [celebrateSignal]);

  // 同步更新树上拍立得照片挂饰（支持最多 8 张 + 自定义配文）
  useEffect(() => {
    const group = photoGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0] as THREE.Mesh;
      group.remove(child);
      child.geometry.dispose();
      const mat = child.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }

    if (!photos || photos.length === 0) return;

    let cancelled = false;
    photos.forEach((src, index) => {
      const caption = photoCaptions?.[index];
      createPolaroidTexture(src, caption).then((tex) => {
        if (cancelled || !photoGroupRef.current) {
          tex.dispose();
          return;
        }
        const geo = new THREE.PlaneGeometry(1.06, 1.28);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          color: new THREE.Color(0.76, 0.75, 0.74),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.98,
        });
        const mesh = new THREE.Mesh(geo, mat);

        const t = (index + 0.5) / photos.length;
        const y = -1.75 + t * 4.55;
        const hNorm = THREE.MathUtils.clamp((y + 2.65) / 6.83, 0, 1);
        const radius = Math.pow(1 - hNorm, 0.88) * 3.18 + 0.56;
        // 黄金螺旋排布，8 张也不重叠
        const angle = index * 2.39996 + 0.45;

        const galAngle = (index / photos.length) * Math.PI * 2;
        const galR = 5.4 + (index % 2) * 0.75;

        mesh.userData = {
          photoIndex: index,
          photoUrl: src,
          treePos: new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius),
          bloomPos: new THREE.Vector3(
            Math.cos(galAngle) * galR,
            0.4 + Math.sin(index * 1.4) * 1.15,
            Math.sin(galAngle) * galR
          ),
          focusLerp: 0,
          angle,
        };
        mesh.position.copy(mesh.userData.treePos);
        photoGroupRef.current.add(mesh);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [photos, photoCaptions]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#040912', 0.02);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 160);
    camera.position.set(0, 1.15, 12.6);
    camera.lookAt(0, 0.55, 0);

    // preserveDrawingBuffer 保证海报实时截图与视频录制永不黑屏
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    if (canvasElRef) {
      canvasElRef.current = renderer.domElement;
    }

    // 工作室环境贴图
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();

    // 选择性 Bloom 后期（高阈值 0.88，灯串与树顶星泛金光，松针与 3D 飞出拍立得清晰锐利）
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.72, 0.45, 0.88);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    // 电影感三点布光
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d0, 2.2);
    keyLight.position.set(6, 9, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.18);
    rimLight.position.set(-7, 6, -6);
    scene.add(rimLight);

    const starPointLight = new THREE.PointLight(0xffe184, 3.8, 16, 1.6);
    starPointLight.position.set(0, 4.6, 0);
    scene.add(starPointLight);

    const warmCoreLight = new THREE.PointLight(0xffb86c, 1.9, 11, 1.5);
    warmCoreLight.position.set(0, 0.4, 2.5);
    scene.add(warmCoreLight);

    const glowTex = createGlowTexture();
    const starFlareTex = createStarFlareTexture();
    const candyTex = createCandyCaneTexture();

    const treeGroup = new THREE.Group();
    scene.add(treeGroup);

    const initialCfg = THEME_CONFIGS[stateRef.current.theme];

    /* =====================================================================
     * 1. 实体树干 + 覆雪基座 + 底部星环
     * ===================================================================== */
    const baseStructGroup = new THREE.Group();
    treeGroup.add(baseStructGroup);

    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.44, 2.2, 16);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#4a2b17',
      roughness: 0.92,
      metalness: 0.04,
    });
    const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
    trunkMesh.position.y = -2.85;
    baseStructGroup.add(trunkMesh);

    const snowMoundGeo = new THREE.SphereGeometry(3.45, 40, 20);
    const snowMoundMat = new THREE.MeshStandardMaterial({
      color: '#cbd9e8',
      roughness: 0.86,
      metalness: 0.05,
    });
    const snowMound = new THREE.Mesh(snowMoundGeo, snowMoundMat);
    snowMound.scale.set(1, 0.13, 1);
    snowMound.position.y = -3.88;
    baseStructGroup.add(snowMound);

    const floorRingGeo = new THREE.RingGeometry(3.35, 3.85, 72);
    const floorRingMat = new THREE.MeshBasicMaterial({
      color: initialCfg.primary,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -3.82;
    baseStructGroup.add(floorRing);

    /* =====================================================================
     * 2. 3,800 簇 9 层实体 PBR 分层松针（轮廓极度立体清晰）
     * ===================================================================== */
    const FOLIAGE_COUNT = 3800;
    const TIER_COUNT = 9;
    const TREE_BOTTOM_Y = -2.65;
    const TREE_TOP_Y = 4.18;
    const TREE_HEIGHT = TREE_TOP_Y - TREE_BOTTOM_Y;
    const MAX_TREE_RADIUS = 3.18;

    const sprigGeo = new THREE.ConeGeometry(0.165, 0.56, 5);
    sprigGeo.translate(0, 0.24, 0);
    const sprigMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.12,
      flatShading: true,
    });

    const foliageMesh = new THREE.InstancedMesh(sprigGeo, sprigMat, FOLIAGE_COUNT);
    foliageMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    treeGroup.add(foliageMesh);

    const foliageData: InstanceTransformData[] = [];
    const dummy = new THREE.Object3D();
    const upVec = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();

    for (let i = 0; i < FOLIAGE_COUNT; i++) {
      const rRand = Math.random();
      const hNorm = 1.0 - Math.pow(rRand, 0.64);
      const tierFloat = hNorm * TIER_COUNT;
      const tierIdx = Math.min(TIER_COUNT - 1, Math.floor(tierFloat));
      const inTier = tierFloat - tierIdx;

      const overallCone = Math.pow(1.0 - hNorm, 0.88) * MAX_TREE_RADIUS;
      const tierSkirt = 0.72 + 0.36 * Math.pow(1.0 - inTier, 1.15);

      const branchesInTier = Math.max(5, Math.round(11 - tierIdx * 0.7));
      const branchIdx = i % branchesInTier;
      const tierAngleOffset = tierIdx * 0.68;
      const baseBranchAngle = (branchIdx / branchesInTier) * Math.PI * 2 + tierAngleOffset;
      const fanSpread = (Math.random() - 0.5) * ((Math.PI * 2) / branchesInTier) * 0.92;
      const angle = baseBranchAngle + fanSpread;

      const radialFrac = 0.24 + 0.76 * Math.pow(Math.random(), 0.58);
      const maxTierR = Math.max(0.18, overallCone * tierSkirt);
      const r = maxTierR * radialFrac;

      const droop = radialFrac * radialFrac * (0.34 * (1 - hNorm * 0.55));
      const y = TREE_BOTTOM_Y + hNorm * TREE_HEIGHT - droop + (Math.random() - 0.5) * 0.08;

      const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
      const upwardPitch = THREE.MathUtils.lerp(-0.32, 0.58, Math.pow(hNorm, 1.35)) + (Math.random() - 0.5) * 0.25;
      dirVec
        .set(
          Math.cos(angle) + (Math.random() - 0.5) * 0.28,
          upwardPitch,
          Math.sin(angle) + (Math.random() - 0.5) * 0.28
        )
        .normalize();

      const treeQuat = new THREE.Quaternion().setFromUnitVectors(upVec, dirVec);
      const sizeScale = THREE.MathUtils.lerp(1.18, 0.58, hNorm) * (0.76 + Math.random() * 0.45);
      const treeScale = new THREE.Vector3(sizeScale * 0.95, sizeScale * 1.08, sizeScale * 0.95);

      dummy.position.copy(treePos);
      dummy.quaternion.copy(treeQuat);
      dummy.scale.copy(treeScale);
      dummy.updateMatrix();
      foliageMesh.setMatrixAt(i, dummy.matrix);

      const isSnowTip = radialFrac > 0.86 && inTier > 0.45 && Math.random() < 0.36;

      foliageData.push({
        treePos,
        treeQuat,
        treeScale,
        bloomPos: makeGalaxyPosition(angle, 2.2, 10.5, 5.2),
        bloomRotAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        phase: Math.random() * Math.PI * 2,
        colorWeight: radialFrac,
        isSnowTip,
      });
    }
    foliageMesh.instanceMatrix.needsUpdate = true;

    /* =====================================================================
     * 3. 240 颗镜面彩球 + 18 根红白拐杖糖 + 16 个金色小铃铛 + 树顶丝带大蝴蝶结
     * ===================================================================== */
    const BAUBLE_COUNT = 240;
    const baubleGeo = new THREE.SphereGeometry(0.135, 18, 18);
    const baubleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.88,
      roughness: 0.14,
      envMapIntensity: 1.35,
    });
    const baubleMesh = new THREE.InstancedMesh(baubleGeo, baubleMat, BAUBLE_COUNT);
    baubleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    treeGroup.add(baubleMesh);

    const baubleData: InstanceTransformData[] = [];
    for (let i = 0; i < BAUBLE_COUNT; i++) {
      const hNorm = 0.04 + (i / BAUBLE_COUNT) * 0.89;
      const tierFloat = hNorm * TIER_COUNT;
      const inTier = tierFloat - Math.floor(tierFloat);
      const overallCone = Math.pow(1.0 - hNorm, 0.88) * MAX_TREE_RADIUS;
      const tierSkirt = 0.74 + 0.34 * Math.pow(1.0 - inTier, 1.15);

      const angle = i * 2.399963 + (Math.random() - 0.5) * 0.2;
      const r = Math.max(0.24, overallCone * tierSkirt * (0.94 + Math.random() * 0.11));
      const y = TREE_BOTTOM_Y + hNorm * TREE_HEIGHT - 0.14;

      const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
      const scaleVal = (0.72 + Math.random() * 0.58) * THREE.MathUtils.lerp(1.1, 0.68, hNorm);
      const treeScale = new THREE.Vector3(scaleVal, scaleVal, scaleVal);
      const treeQuat = new THREE.Quaternion();

      dummy.position.copy(treePos);
      dummy.quaternion.copy(treeQuat);
      dummy.scale.copy(treeScale);
      dummy.updateMatrix();
      baubleMesh.setMatrixAt(i, dummy.matrix);

      baubleData.push({
        treePos,
        treeQuat,
        treeScale,
        bloomPos: makeGalaxyPosition(angle, 3.2, 9.8, 4.6),
        bloomRotAxis: new THREE.Vector3(0, 1, 0),
        phase: Math.random() * Math.PI * 2,
        colorWeight: 1,
        colorIdx: i % 5,
      });
    }
    baubleMesh.instanceMatrix.needsUpdate = true;

    // 18 根 3D 红白条纹拐杖糖（InstancedMesh）
    const CANDY_COUNT = 18;
    const candyGeo = createCandyCaneGeometry();
    const candyMat = new THREE.MeshStandardMaterial({
      map: candyTex,
      roughness: 0.26,
      metalness: 0.12,
    });
    const candyMesh = new THREE.InstancedMesh(candyGeo, candyMat, CANDY_COUNT);
    candyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    treeGroup.add(candyMesh);

    const candyData: InstanceTransformData[] = [];
    for (let i = 0; i < CANDY_COUNT; i++) {
      const hNorm = 0.09 + (i / CANDY_COUNT) * 0.74;
      const angle = i * 2.399963 + 1.1;
      const r = Math.pow(1 - hNorm, 0.88) * MAX_TREE_RADIUS * 1.03 + 0.1;
      const y = TREE_BOTTOM_Y + hNorm * TREE_HEIGHT - 0.12;
      const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

      dummy.position.copy(treePos);
      dummy.rotation.set(0.08, -angle + Math.PI / 2, (i % 2 === 0 ? 1 : -1) * 0.22);
      const sc = THREE.MathUtils.lerp(1.08, 0.78, hNorm);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      candyMesh.setMatrixAt(i, dummy.matrix);

      candyData.push({
        treePos,
        treeQuat: dummy.quaternion.clone(),
        treeScale: dummy.scale.clone(),
        bloomPos: makeGalaxyPosition(angle, 3.8, 9.2, 4.2),
        bloomRotAxis: new THREE.Vector3(Math.random() - 0.5, 1, Math.random() - 0.5).normalize(),
        phase: i * 0.7,
        colorWeight: 1,
      });
    }
    candyMesh.instanceMatrix.needsUpdate = true;

    // 16 个 3D 金色小铃铛（InstancedMesh）
    const BELL_COUNT = 16;
    const bellGeo = createBellGeometry();
    const bellMat = new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#9a6700',
      emissiveIntensity: 0.22,
      metalness: 0.92,
      roughness: 0.15,
      envMapIntensity: 1.4,
    });
    const bellMesh = new THREE.InstancedMesh(bellGeo, bellMat, BELL_COUNT);
    bellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    treeGroup.add(bellMesh);

    const bellData: InstanceTransformData[] = [];
    for (let i = 0; i < BELL_COUNT; i++) {
      const hNorm = 0.12 + (i / BELL_COUNT) * 0.72;
      const angle = i * 2.399963 + 2.35;
      const r = Math.pow(1 - hNorm, 0.88) * MAX_TREE_RADIUS * 1.01 + 0.08;
      const y = TREE_BOTTOM_Y + hNorm * TREE_HEIGHT - 0.15;
      const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

      dummy.position.copy(treePos);
      dummy.rotation.set(0.14, -angle, (i % 2 === 0 ? 1 : -1) * 0.16);
      const sc = THREE.MathUtils.lerp(1.15, 0.82, hNorm);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      bellMesh.setMatrixAt(i, dummy.matrix);

      bellData.push({
        treePos,
        treeQuat: dummy.quaternion.clone(),
        treeScale: dummy.scale.clone(),
        bloomPos: makeGalaxyPosition(angle + 1.2, 3.6, 8.8, 4.4),
        bloomRotAxis: new THREE.Vector3(0.4, 1, -0.3).normalize(),
        phase: i * 0.85,
        colorWeight: 1,
      });
    }
    bellMesh.instanceMatrix.needsUpdate = true;

    // 树顶丝带大蝴蝶结（位于五角星下方树冠顶端）
    const { group: topBowGroup, mat: topBowMat } = createTopBowGroup();
    topBowGroup.position.set(0, TREE_TOP_Y - 0.16, 0.34);
    baseStructGroup.add(topBowGroup);

    // 环绕树身的金色立体丝带饰带
    const garlandPoints: THREE.Vector3[] = [];
    const GARLAND_SAMPLES = 220;
    const GARLAND_TURNS = 6.2;
    for (let i = 0; i <= GARLAND_SAMPLES; i++) {
      const t = i / GARLAND_SAMPLES;
      const hNorm = 0.03 + t * 0.91;
      const y = TREE_BOTTOM_Y + hNorm * TREE_HEIGHT;
      const r = Math.pow(1.0 - hNorm, 0.88) * MAX_TREE_RADIUS * 1.03 + 0.08;
      const angle = t * Math.PI * 2 * GARLAND_TURNS;
      const drape = Math.sin(t * Math.PI * 2 * GARLAND_TURNS * 4) * 0.05;
      garlandPoints.push(new THREE.Vector3(Math.cos(angle) * r, y + drape, Math.sin(angle) * r));
    }
    const garlandCurve = new THREE.CatmullRomCurve3(garlandPoints);
    const garlandGeo = new THREE.TubeGeometry(garlandCurve, 260, 0.036, 8, false);
    const garlandMat = new THREE.MeshStandardMaterial({
      color: initialCfg.garlandColor,
      emissive: initialCfg.garlandColor,
      emissiveIntensity: 0.28,
      metalness: 0.9,
      roughness: 0.2,
    });
    const garlandMesh = new THREE.Mesh(garlandGeo, garlandMat);
    baseStructGroup.add(garlandMesh);

    /* =====================================================================
     * 4. 360 颗暖光 LED 螺旋灯串（支持开场点亮仪式 + 3 种灯效模式）
     * ===================================================================== */
    const LIGHT_BULB_COUNT = 360;
    const bulbGeo = new THREE.SphereGeometry(0.052, 10, 10);
    const bulbMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, LIGHT_BULB_COUNT);
    bulbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    treeGroup.add(bulbMesh);

    const bulbData: InstanceTransformData[] = [];
    for (let i = 0; i < LIGHT_BULB_COUNT; i++) {
      const t = i / LIGHT_BULB_COUNT;
      let treePos: THREE.Vector3;
      let angle: number;
      let hNorm: number;

      if (i < 240) {
        const pt = garlandCurve.getPoint(i / 240);
        angle = Math.atan2(pt.z, pt.x);
        treePos = pt.clone().add(new THREE.Vector3(Math.cos(angle) * 0.06, -0.03, Math.sin(angle) * 0.06));
        hNorm = THREE.MathUtils.clamp((treePos.y - TREE_BOTTOM_Y) / TREE_HEIGHT, 0, 1);
      } else {
        hNorm = 0.05 + Math.random() * 0.88;
        angle = Math.random() * Math.PI * 2;
        const r = Math.pow(1.0 - hNorm, 0.88) * MAX_TREE_RADIUS * (0.9 + Math.random() * 0.14);
        treePos = new THREE.Vector3(Math.cos(angle) * r, TREE_BOTTOM_Y + hNorm * TREE_HEIGHT, Math.sin(angle) * r);
      }

      const scaleVal = 0.8 + Math.random() * 0.45;
      const treeScale = new THREE.Vector3(scaleVal, scaleVal, scaleVal);
      const treeQuat = new THREE.Quaternion();

      dummy.position.copy(treePos);
      dummy.quaternion.copy(treeQuat);
      dummy.scale.copy(treeScale);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);

      bulbData.push({
        treePos,
        treeQuat,
        treeScale,
        bloomPos: makeGalaxyPosition(angle + t * 4, 2.5, 11.2, 5.5),
        bloomRotAxis: new THREE.Vector3(0, 1, 0),
        phase: Math.random() * Math.PI * 2,
        colorWeight: 1,
        hNorm,
        colorIdx: i % 4,
      });
    }
    bulbMesh.instanceMatrix.needsUpdate = true;

    /* =====================================================================
     * 5. 树下 10 个精致丝带礼盒
     * ===================================================================== */
    const giftBoxes: {
      group: THREE.Group;
      treePos: THREE.Vector3;
      bloomPos: THREE.Vector3;
      baseRotY: number;
      phase: number;
    }[] = [];

    const giftPalettes = [
      { box: '#b91c1c', ribbon: '#facc15' },
      { box: '#15803d', ribbon: '#fef08a' },
      { box: '#1d4ed8', ribbon: '#e2e8f0' },
      { box: '#9d174d', ribbon: '#fbcfe8' },
      { box: '#b45309', ribbon: '#fef3c7' },
      { box: '#4338ca', ribbon: '#fde047' },
    ];

    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const w = 0.48 + (i % 3) * 0.16;
      const h = 0.36 + ((i + 1) % 3) * 0.14;
      const d = 0.48 + (i % 2) * 0.14;
      const pal = giftPalettes[i % giftPalettes.length];

      const boxMat = new THREE.MeshStandardMaterial({
        color: pal.box,
        roughness: 0.42,
        metalness: 0.12,
      });
      const ribMat = new THREE.MeshStandardMaterial({
        color: pal.ribbon,
        roughness: 0.25,
        metalness: 0.65,
      });

      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
      const ribA = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, h * 1.03, d * 0.16), ribMat);
      const ribB = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 1.03, d * 1.03), ribMat);
      const bow1 = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 8, 16), ribMat);
      bow1.position.set(-0.06, h * 0.52, 0);
      bow1.rotation.z = 0.4;
      const bow2 = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 8, 16), ribMat);
      bow2.position.set(0.06, h * 0.52, 0);
      bow2.rotation.z = -0.4;

      g.add(boxMesh, ribA, ribB, bow1, bow2);

      const angle = (i / 10) * Math.PI * 2 + 0.22;
      const rad = 1.65 + (i % 2) * 0.92;
      const treePos = new THREE.Vector3(Math.cos(angle) * rad, -3.52 + h * 0.5, Math.sin(angle) * rad);
      const bloomPos = new THREE.Vector3(
        Math.cos(angle) * 7.8,
        -1.2 + Math.sin(i * 1.7) * 2.6,
        Math.sin(angle) * 7.8
      );

      g.position.copy(treePos);
      g.rotation.y = angle + 0.5;
      treeGroup.add(g);
      giftBoxes.push({ group: g, treePos, bloomPos, baseRotY: g.rotation.y, phase: i * 0.8 });
    }

    /* =====================================================================
     * 6. 3D 倒角五角星树顶星 + 十字星芒光环
     * ===================================================================== */
    const starGroup = new THREE.Group();
    starGroup.position.set(0, TREE_TOP_Y + 0.38, 0);

    const starGeo = createStarTopperGeometry(0.56, 0.24, 0.14);
    const starMat = new THREE.MeshStandardMaterial({
      color: '#fff6cc',
      emissive: new THREE.Color(initialCfg.star),
      emissiveIntensity: 2.2,
      metalness: 0.72,
      roughness: 0.16,
    });
    const starMesh = new THREE.Mesh(starGeo, starMat);
    starGroup.add(starMesh);

    const starFlareMat = new THREE.SpriteMaterial({
      map: starFlareTex,
      color: initialCfg.star,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const starFlare = new THREE.Sprite(starFlareMat);
    starFlare.scale.set(2.8, 2.8, 1);
    starGroup.add(starFlare);
    treeGroup.add(starGroup);

    /* =====================================================================
     * 7. 精致外围微星尘（2,600 颗细小微粒）+ 拍立得挂饰容器
     * ===================================================================== */
    const DUST_COUNT = 2600;
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(DUST_COUNT * 3);
    const dustTreePos = new Float32Array(DUST_COUNT * 3);
    const dustBloomPos = new Float32Array(DUST_COUNT * 3);
    const dustColors = new Float32Array(DUST_COUNT * 3);

    for (let i = 0; i < DUST_COUNT; i++) {
      const i3 = i * 3;
      const hNorm = Math.pow(Math.random(), 0.85);
      const y = TREE_BOTTOM_Y + hNorm * (TREE_HEIGHT + 0.4);
      const angle = Math.random() * Math.PI * 2;
      const r = Math.pow(1 - hNorm, 0.88) * MAX_TREE_RADIUS * (1.06 + Math.random() * 0.42) + 0.18;

      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;
      dustTreePos[i3] = tx;
      dustTreePos[i3 + 1] = y;
      dustTreePos[i3 + 2] = tz;

      dustPos[i3] = tx;
      dustPos[i3 + 1] = y;
      dustPos[i3 + 2] = tz;

      const bp = makeGalaxyPosition(angle, 1.5, 11.8, 6.0);
      dustBloomPos[i3] = bp.x;
      dustBloomPos[i3 + 1] = bp.y;
      dustBloomPos[i3 + 2] = bp.z;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));

    const dustMat = new THREE.PointsMaterial({
      size: 0.095,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    treeGroup.add(dustPoints);

    const photoGroup = new THREE.Group();
    photoGroupRef.current = photoGroup;
    treeGroup.add(photoGroup);

    // 暴露“查找当前最面向镜头的拍立得索引”方法给手势捏合调用
    if (getFrontPhotoIndexRef) {
      getFrontPhotoIndexRef.current = () => {
        const children = photoGroup.children;
        if (children.length === 0) return 0;
        treeGroup.updateMatrixWorld(true);
        let bestIdx = 0;
        let bestZ = -Infinity;
        const worldPos = new THREE.Vector3();
        children.forEach((c) => {
          c.getWorldPosition(worldPos);
          if (worldPos.z > bestZ) {
            bestZ = worldPos.z;
            bestIdx = typeof c.userData.photoIndex === 'number' ? c.userData.photoIndex : 0;
          }
        });
        return bestIdx;
      };
    }

    /* =====================================================================
     * 8. 漫天飘雪 + 3D 多彩礼花 + 夜空划过流星
     * ===================================================================== */
    const SNOW_COUNT = 1100;
    const snowGeo = new THREE.BufferGeometry();
    const snowPos = new Float32Array(SNOW_COUNT * 3);
    const snowVel = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 28;
      snowPos[i * 3 + 1] = (Math.random() - 0.5) * 20;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
      snowVel[i] = 0.012 + Math.random() * 0.024;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      size: 0.14,
      map: glowTex,
      color: '#eaf4ff',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    scene.add(snowPoints);

    // 夜空流星尾迹（每隔 4~7 秒划过一次远景星空）
    const METEOR_SEGMENTS = 18;
    const meteorGeo = new THREE.BufferGeometry();
    const meteorPositions = new Float32Array(METEOR_SEGMENTS * 3);
    const meteorColors = new Float32Array(METEOR_SEGMENTS * 3);
    for (let i = 0; i < METEOR_SEGMENTS; i++) {
      const fade = 1 - i / METEOR_SEGMENTS;
      meteorColors[i * 3] = 1.6 * fade;
      meteorColors[i * 3 + 1] = 1.45 * fade;
      meteorColors[i * 3 + 2] = 1.15 * fade;
    }
    meteorGeo.setAttribute('position', new THREE.BufferAttribute(meteorPositions, 3));
    meteorGeo.setAttribute('color', new THREE.BufferAttribute(meteorColors, 3));
    const meteorMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const meteorLine = new THREE.Line(meteorGeo, meteorMat);
    scene.add(meteorLine);

    const meteorState = {
      active: false,
      age: 0,
      duration: 1.15,
      nextSpawn: 3.6,
      start: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    };

    // 3D 多彩礼花
    const FIREWORK_COUNT = 420;
    const fwGeo = new THREE.BufferGeometry();
    const fwPos = new Float32Array(FIREWORK_COUNT * 3);
    const fwColors = new Float32Array(FIREWORK_COUNT * 3);
    const fwVel: THREE.Vector3[] = [];
    for (let i = 0; i < FIREWORK_COUNT; i++) {
      fwPos[i * 3] = 0;
      fwPos[i * 3 + 1] = 100;
      fwPos[i * 3 + 2] = 0;
      fwVel.push(new THREE.Vector3());
    }
    fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3));
    fwGeo.setAttribute('color', new THREE.BufferAttribute(fwColors, 3));
    const fwMat = new THREE.PointsMaterial({
      size: 0.24,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const fwPoints = new THREE.Points(fwGeo, fwMat);
    scene.add(fwPoints);

    /* =====================================================================
     * 9. 主题实时着色函数
     * ===================================================================== */
    const tempColor = new THREE.Color();
    const bulbBaseColors: THREE.Color[] = new Array(LIGHT_BULB_COUNT);
    let skyBgTex: THREE.CanvasTexture | null = null;

    function applyThemeColors(themeKey: TreeTheme) {
      const cfg = THEME_CONFIGS[themeKey];
      if (skyBgTex) skyBgTex.dispose();
      skyBgTex = createSkyBackdropTexture(cfg.bgTop, cfg.bgBottom);
      scene.background = skyBgTex;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(cfg.bgBottom);
      }

      const cDark = new THREE.Color(cfg.foliageDark);
      const cMid = new THREE.Color(cfg.foliageMid);
      const cTip = new THREE.Color(cfg.foliageTip);
      const cSnow = new THREE.Color('#dbeafe');

      for (let i = 0; i < FOLIAGE_COUNT; i++) {
        const d = foliageData[i];
        if (d.isSnowTip) {
          tempColor.copy(cTip).lerp(cSnow, 0.72);
        } else if (d.colorWeight < 0.55) {
          tempColor.copy(cDark).lerp(cMid, d.colorWeight / 0.55);
        } else {
          tempColor.copy(cMid).lerp(cTip, (d.colorWeight - 0.55) / 0.45);
        }
        foliageMesh.setColorAt(i, tempColor);
      }
      if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;

      const ornPalette = cfg.ornamentColors.map((hex) => new THREE.Color(hex));
      for (let i = 0; i < BAUBLE_COUNT; i++) {
        const idx = baubleData[i].colorIdx ?? 0;
        baubleMesh.setColorAt(i, ornPalette[idx % ornPalette.length]);
      }
      if (baubleMesh.instanceColor) baubleMesh.instanceColor.needsUpdate = true;

      const lightPalette = cfg.lightColors.map((hex) => new THREE.Color(hex));
      for (let i = 0; i < LIGHT_BULB_COUNT; i++) {
        const idx = bulbData[i].colorIdx ?? 0;
        const bc = lightPalette[idx % lightPalette.length].clone().multiplyScalar(1.65);
        bulbBaseColors[i] = bc;
        bulbMesh.setColorAt(i, bc);
      }
      if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

      garlandMat.color.set(cfg.garlandColor);
      garlandMat.emissive.set(cfg.garlandColor);
      topBowMat.color.set(cfg.secondary);
      topBowMat.emissive.set(cfg.secondary);
      starMat.emissive.set(cfg.star);
      starFlareMat.color.set(cfg.star);
      starPointLight.color.set(cfg.star);
      floorRingMat.color.set(cfg.primary);

      const cPrimary = new THREE.Color(cfg.primary);
      const cAccent = new THREE.Color(cfg.accent);
      const dustColAttr = dustGeo.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < DUST_COUNT; i++) {
        tempColor.copy(i % 3 === 0 ? cAccent : cPrimary).lerp(cAccent, (i % 7) * 0.1);
        dustColAttr.setXYZ(i, tempColor.r, tempColor.g, tempColor.b);
      }
      dustColAttr.needsUpdate = true;
    }

    applyThemeColors(stateRef.current.theme);

    /* =====================================================================
     * 10. 鼠标/触控拖拽、滚轮缩放与 3D 拍立得点击选中/关闭
     * ===================================================================== */
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let dragRotY = 0;
    let dragRotX = 0;
    let targetZoom = 12.6;
    let downX = 0;
    let downY = 0;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      dragRotY += dx * 0.007;
      dragRotX = THREE.MathUtils.clamp(dragRotX + dy * 0.004, -0.38, 0.42);
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 8 && onSelectPhotoIndexRef.current) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = photoGroup.children.length > 0 ? raycaster.intersectObjects(photoGroup.children) : [];
        if (hits.length > 0) {
          const idx = hits[0].object.userData?.photoIndex;
          if (typeof idx === 'number') {
            // 若点击当前正在眼前展示的大图则关闭，否则飞出这张拍立得
            if (stateRef.current.activePhotoIndex === idx) {
              onSelectPhotoIndexRef.current(null);
            } else {
              onSelectPhotoIndexRef.current(idx);
            }
          }
        } else if (stateRef.current.activePhotoIndex !== null) {
          // 正在 3D 看图时点击画布空白处直接收起飞回树上
          onSelectPhotoIndexRef.current(null);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetZoom = THREE.MathUtils.clamp(targetZoom + e.deltaY * 0.007, 7.2, 20.5);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    /* =====================================================================
     * 11. 主动画循环（开场螺旋点亮 + 3 种灯效 + 3D 拍立得飞出 + 夜空流星）
     * ===================================================================== */
    let animId = 0;
    let bloomFactor = 0;
    let lastMorphRendered = -1;
    let currentTheme = stateRef.current.theme;
    const clock = new THREE.Clock();

    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const spinQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const tmpBulbColor = new THREE.Color();
    const camDir = new THREE.Vector3();
    const heroWorldPos = new THREE.Vector3();
    const heroLocalPos = new THREE.Vector3();
    const restPos = new THREE.Vector3();

    function updateInstancedGroup(
      mesh: THREE.InstancedMesh,
      dataList: InstanceTransformData[],
      morph: number,
      elapsed: number,
      swirlStrength: number,
      scaleShrinkInGalaxy: number
    ) {
      const swirlSin = Math.sin(morph * Math.PI) * swirlStrength;
      const cs = Math.cos(swirlSin);
      const sn = Math.sin(swirlSin);

      for (let i = 0; i < dataList.length; i++) {
        const d = dataList[i];
        tmpPos.lerpVectors(d.treePos, d.bloomPos, morph);

        if (morph > 0.001) {
          const rx = tmpPos.x * cs - tmpPos.z * sn;
          const rz = tmpPos.x * sn + tmpPos.z * cs;
          tmpPos.x = rx;
          tmpPos.z = rz;
          tmpPos.y += Math.sin(elapsed * 1.4 + d.phase) * 0.14 * morph;

          spinQuat.setFromAxisAngle(d.bloomRotAxis, elapsed * 0.65 * morph + d.phase * morph);
          tmpQuat.copy(d.treeQuat).premultiply(spinQuat);
          const sMult = 1.0 - morph * scaleShrinkInGalaxy;
          tmpScale.copy(d.treeScale).multiplyScalar(sMult);
        } else {
          tmpQuat.copy(d.treeQuat);
          tmpScale.copy(d.treeScale);
        }

        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        mesh.setMatrixAt(i, tmpMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const s = stateRef.current;

      // 开场 2.7 秒自底向上螺旋点亮仪式进度 (0 -> 1.2)
      const introProgress = Math.min(1.25, elapsed / 2.2);

      // 主题切换
      if (s.theme !== currentTheme) {
        currentTheme = s.theme;
        applyThemeColors(currentTheme);
      }

      // 星河绽放平滑插值（注意：看图弹窗态不改变 bloomFactor，防止关图误触树形）
      const targetBloom = s.bloomed ? 1 : 0;
      bloomFactor = THREE.MathUtils.lerp(bloomFactor, targetBloom, 0.052);
      if (Math.abs(bloomFactor - targetBloom) < 0.0008) {
        bloomFactor = targetBloom;
      }

      if (bloomFactor > 0.001 || lastMorphRendered > 0.001) {
        updateInstancedGroup(foliageMesh, foliageData, bloomFactor, elapsed, 2.2, 0.35);
        updateInstancedGroup(baubleMesh, baubleData, bloomFactor, elapsed, 1.8, 0.1);
        updateInstancedGroup(candyMesh, candyData, bloomFactor, elapsed, 1.9, 0.05);
        updateInstancedGroup(bellMesh, bellData, bloomFactor, elapsed, 1.9, 0.05);
        updateInstancedGroup(bulbMesh, bulbData, bloomFactor, elapsed, 2.0, 0.0);
        lastMorphRendered = bloomFactor;
      }

      const baseScale = Math.max(0.0001, 1.0 - THREE.MathUtils.smoothstep(bloomFactor, 0.02, 0.55));
      baseStructGroup.scale.setScalar(baseScale);
      baseStructGroup.visible = baseScale > 0.01;

      for (let i = 0; i < giftBoxes.length; i++) {
        const gb = giftBoxes[i];
        gb.group.position.lerpVectors(gb.treePos, gb.bloomPos, bloomFactor);
        gb.group.rotation.y = gb.baseRotY + bloomFactor * elapsed * 0.55;
        gb.group.rotation.x = Math.sin(elapsed * 1.2 + gb.phase) * 0.35 * bloomFactor;
      }

      // 实时音画节拍能量（八音盒开启时精准跟音符脉冲，静音时轻柔兜底）
      const beatLevel = audioEngine.getIsPlaying()
        ? audioEngine.getBeatLevel()
        : Math.max(0, Math.sin(elapsed * 3.8)) * 0.45;

      // LED 螺旋灯串三种模式 + 开场点亮波浪
      for (let i = 0; i < LIGHT_BULB_COUNT; i++) {
        const bd = bulbData[i];
        const hNorm = bd.hNorm ?? 0.5;
        const introGate = THREE.MathUtils.smoothstep(introProgress, hNorm * 0.92, hNorm * 0.92 + 0.16);

        let brightness = 1.0;
        if (s.lightMode === 'chase') {
          // 螺旋追光流转波
          const wave = Math.sin(hNorm * 14.0 - elapsed * 6.0 + bd.phase * 0.35);
          brightness = 0.25 + 1.15 * Math.pow(Math.max(0, wave * 0.5 + 0.5), 2.2);
        } else if (s.lightMode === 'audio') {
          // 音画律动模式
          const shimmer = 0.42 + 0.28 * Math.sin(elapsed * 4.0 + bd.phase);
          brightness = shimmer + beatLevel * (1.25 - hNorm * 0.3);
        } else {
          // 经典暖金呼吸
          brightness = 0.65 + 0.55 * Math.sin(elapsed * 3.2 + bd.phase * 2.5);
        }

        tmpBulbColor.copy(bulbBaseColors[i]).multiplyScalar(brightness * introGate);
        bulbMesh.setColorAt(i, tmpBulbColor);
      }
      if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

      // 地面星环随音画轻微脉动
      floorRingMat.opacity = 0.24 + (s.lightMode === 'audio' ? beatLevel * 0.32 : Math.sin(elapsed * 2.2) * 0.06);

      // 外围微星尘
      const dustAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < DUST_COUNT; i++) {
        const i3 = i * 3;
        const drift = Math.sin(elapsed * 1.8 + i * 0.23) * 0.04;
        dustAttr.setXYZ(
          i,
          THREE.MathUtils.lerp(dustTreePos[i3], dustBloomPos[i3], bloomFactor) + drift,
          THREE.MathUtils.lerp(dustTreePos[i3 + 1], dustBloomPos[i3 + 1], bloomFactor) +
            Math.cos(elapsed * 1.3 + i) * 0.025,
          THREE.MathUtils.lerp(dustTreePos[i3 + 2], dustBloomPos[i3 + 2], bloomFactor) + drift
        );
      }
      dustAttr.needsUpdate = true;

      // 树体自转与手势控速（看图时降速慢旋，观图更沉浸）
      const viewingPhoto = s.activePhotoIndex !== null;
      const handSpin = !viewingPhoto && Math.abs(s.handX) > 0.14 ? s.handX * 0.03 : 0;
      treeGroup.rotation.y += (viewingPhoto ? 0.001 : 0.0036) + handSpin;
      treeGroup.rotation.y = THREE.MathUtils.lerp(
        treeGroup.rotation.y,
        treeGroup.rotation.y + dragRotY * 0.08,
        0.5
      );
      dragRotY *= 0.9;
      treeGroup.rotation.x = THREE.MathUtils.lerp(
        treeGroup.rotation.x,
        dragRotX + (viewingPhoto ? 0 : s.handY * 0.14),
        0.06
      );

      // 摄像机缩放（支持双手间距缩放 + 滚轮缩放）
      if (s.twoHandZoom !== null && !viewingPhoto) {
        targetZoom = THREE.MathUtils.lerp(17.2, 7.6, s.twoHandZoom);
      }
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetZoom, 0.065);

      // 3D 拍立得挂饰：未选中时停留在树上/星河中；选中时直接丝滑飞到镜头正中央放大！
      treeGroup.updateMatrixWorld(true);
      camera.getWorldDirection(camDir);
      heroWorldPos.copy(camera.position).addScaledVector(camDir, 4.35);
      heroWorldPos.y += 0.12;
      heroLocalPos.copy(heroWorldPos);
      treeGroup.worldToLocal(heroLocalPos);

      photoGroup.children.forEach((child) => {
        const mesh = child as THREE.Mesh;
        const { photoIndex, treePos, bloomPos } = mesh.userData as {
          photoIndex?: number;
          treePos?: THREE.Vector3;
          bloomPos?: THREE.Vector3;
        };
        const isFocused = s.activePhotoIndex !== null && photoIndex === s.activePhotoIndex;
        const targetFocus = isFocused ? 1 : 0;
        const prevFocus = typeof mesh.userData.focusLerp === 'number' ? mesh.userData.focusLerp : 0;
        const nextFocus = THREE.MathUtils.lerp(prevFocus, targetFocus, 0.11);
        mesh.userData.focusLerp = nextFocus;

        if (treePos && bloomPos) {
          restPos.lerpVectors(treePos, bloomPos, bloomFactor);
          restPos.y += Math.sin(elapsed * 1.8 + treePos.x) * 0.06;
          mesh.position.lerpVectors(restPos, heroLocalPos, nextFocus);
        }

        // 飞出到镜头前时丝滑放大至 2.18 倍并轻微悬浮
        const sc = THREE.MathUtils.lerp(1.0, 2.18, nextFocus);
        mesh.scale.setScalar(sc);
        mesh.renderOrder = nextFocus > 0.15 ? 20 : 0;
        mesh.lookAt(camera.position);
      });

      // 树顶 3D 五角星：开场点亮至顶端时爆发一次高光脉冲！
      const starIntro = THREE.MathUtils.smoothstep(introProgress, 0.85, 1.15);
      starMesh.rotation.y = elapsed * 0.95;
      starGroup.position.y = TREE_TOP_Y + 0.38 + Math.sin(elapsed * 2.2) * 0.05 + bloomFactor * 1.25;
      const beatBonus = s.lightMode === 'audio' ? beatLevel * 0.75 : 0;
      starMat.emissiveIntensity = (0.35 + starIntro * 2.0) + beatBonus;
      const flareScale = (2.55 + Math.sin(elapsed * 3.4) * 0.28 + beatBonus * 0.9) * Math.max(0.2, starIntro);
      starFlare.scale.set(flareScale, flareScale, 1);

      // 飘雪
      const snowAttr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      const snowBoost = s.gesture === 'victory' ? 2.4 : 1.0;
      for (let i = 0; i < SNOW_COUNT; i++) {
        let sy = snowAttr.getY(i) - snowVel[i] * snowBoost;
        let sx = snowAttr.getX(i) + Math.sin(elapsed + i) * 0.004;
        if (sy < -10) {
          sy = 10;
          sx = (Math.random() - 0.5) * 28;
        }
        snowAttr.setXY(i, sx, sy);
      }
      snowAttr.needsUpdate = true;

      // 夜空流星动画
      if (!meteorState.active && elapsed >= meteorState.nextSpawn) {
        meteorState.active = true;
        meteorState.age = 0;
        const fromLeft = Math.random() > 0.5;
        meteorState.start.set(fromLeft ? -14 : 14, 6.5 + Math.random() * 4.5, -14 - Math.random() * 8);
        meteorState.vel.set(fromLeft ? 19 : -19, -7.5 - Math.random() * 3.5, 0);
      }
      if (meteorState.active) {
        meteorState.age += dt;
        const p = meteorState.age / meteorState.duration;
        if (p >= 1) {
          meteorState.active = false;
          meteorMat.opacity = 0;
          meteorState.nextSpawn = elapsed + 4.2 + Math.random() * 3.8;
        } else {
          const mAttr = meteorGeo.getAttribute('position') as THREE.BufferAttribute;
          const headX = meteorState.start.x + meteorState.vel.x * meteorState.age;
          const headY = meteorState.start.y + meteorState.vel.y * meteorState.age;
          const headZ = meteorState.start.z;
          for (let i = 0; i < METEOR_SEGMENTS; i++) {
            const lag = i * 0.012;
            mAttr.setXYZ(i, headX - meteorState.vel.x * lag, headY - meteorState.vel.y * lag, headZ);
          }
          mAttr.needsUpdate = true;
          meteorMat.opacity = Math.sin(p * Math.PI) * 0.9;
        }
      }

      // 多彩 3D 礼花
      if (celebrateTriggerRef.current > 0.98) {
        const fwAttr = fwGeo.getAttribute('position') as THREE.BufferAttribute;
        const fwColAttr = fwGeo.getAttribute('color') as THREE.BufferAttribute;
        const cfg = THEME_CONFIGS[currentTheme];
        const pal = cfg.ornamentColors.map((c) => new THREE.Color(c).multiplyScalar(1.8));
        const centers = [
          new THREE.Vector3(-2.6, 3.6, -1.2),
          new THREE.Vector3(2.6, 3.9, -0.8),
          new THREE.Vector3(0, 4.9, -1.5),
        ];

        for (let i = 0; i < FIREWORK_COUNT; i++) {
          const origin = centers[i % centers.length];
          fwAttr.setXYZ(i, origin.x, origin.y, origin.z);
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const speed = 0.055 + Math.random() * 0.135;
          fwVel[i].set(
            Math.sin(phi) * Math.cos(theta) * speed,
            Math.cos(phi) * speed + 0.035,
            Math.sin(phi) * Math.sin(theta) * speed
          );
          const col = pal[i % pal.length];
          fwColAttr.setXYZ(i, col.r, col.g, col.b);
        }
        fwAttr.needsUpdate = true;
        fwColAttr.needsUpdate = true;
        fwMat.opacity = 1;
        celebrateTriggerRef.current = 0.95;
      } else if (fwMat.opacity > 0.01) {
        const fwAttr = fwGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < FIREWORK_COUNT; i++) {
          fwVel[i].multiplyScalar(0.985);
          fwVel[i].y -= 0.0019;
          fwAttr.setXYZ(
            i,
            fwAttr.getX(i) + fwVel[i].x,
            fwAttr.getY(i) + fwVel[i].y,
            fwAttr.getZ(i) + fwVel[i].z
          );
        }
        fwAttr.needsUpdate = true;
        fwMat.opacity *= 0.974;
      }

      composer.render();
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);

      if (canvasElRef) canvasElRef.current = null;
      if (getFrontPhotoIndexRef) getFrontPhotoIndexRef.current = null;

      composer.dispose();
      if (skyBgTex) skyBgTex.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      glowTex.dispose();
      starFlareTex.dispose();
      candyTex.dispose();
      sprigGeo.dispose();
      sprigMat.dispose();
      baubleGeo.dispose();
      baubleMat.dispose();
      candyGeo.dispose();
      candyMat.dispose();
      bellGeo.dispose();
      bellMat.dispose();
      topBowMat.dispose();
      bulbGeo.dispose();
      bulbMat.dispose();
      garlandGeo.dispose();
      garlandMat.dispose();
      trunkGeo.dispose();
      trunkMat.dispose();
      snowMoundGeo.dispose();
      snowMoundMat.dispose();
      floorRingGeo.dispose();
      floorRingMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      starFlareMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      meteorGeo.dispose();
      meteorMat.dispose();
      fwGeo.dispose();
      fwMat.dispose();
      renderer.dispose();

      if (container.contains(dom)) {
        container.removeChild(dom);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        inset: 0,
        cursor: 'grab',
        touchAction: 'none',
      }}
    />
  );
};
