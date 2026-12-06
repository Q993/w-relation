/**
 * 三维场景共享对象与工具：固定金环、双向端帽、星尘、节点半径换算、
 * 标签精灵的屏幕尺寸补偿。模块级缓存几何体/材质，避免每节点/每边重建。
 */
import * as THREE from 'three';
import { PIN_RING_COLOR, PIN_RING_SCALE } from './graphStyles';
import type { StarNode } from './graphTypes';

/** 节点基准尺寸（three-forcegraph nodeRelSize，直径 = ∛val × 该值）。 */
export const NODE_REL_SIZE = 4.2;
/** 双向端帽距端点的相对位置。 */
export const CAP_REL = 0.12;
/** 场景星尘数量。 */
const STAR_COUNT = 1600;

/** 固定金环共享几何体与材质。 */
const PIN_RING_GEO = new THREE.TorusGeometry(1, 0.085, 8, 40);
const PIN_RING_MAT = new THREE.MeshBasicMaterial({
  color: PIN_RING_COLOR,
  transparent: true,
  opacity: 0.92,
});
/** 双向端帽共享几何体与按色缓存的材质。 */
export const CAP_GEO = new THREE.ConeGeometry(1.15, 3.4, 10);
const capMats = new Map<string, THREE.MeshBasicMaterial>();

/** 按颜色取共享端帽材质。 */
export function capMaterial(color: string): THREE.MeshBasicMaterial {
  let mat = capMats.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color });
    capMats.set(color, mat);
  }
  return mat;
}

/** 节点半径（与 three-forcegraph 内部公式一致：∛val × nodeRelSize）。 */
export function radiusOf(node: StarNode): number {
  return Math.cbrt(node.val || 1) * NODE_REL_SIZE;
}

/** 提亮颜色（与白色按比例混合），用于选中节点。 */
export function lightenHex(hex: string, amount: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

/** 在场景中生成静态星尘（球壳分布，随相机转动产生视差）。 */
export function createStarfield(): THREE.Points {
  const positions = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const radius = 550 + Math.random() * 750;
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    size: 1.6,
    color: '#dfe8ff',
    transparent: true,
    opacity: 0.75,
    sizeAttenuation: false,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}

/** 构造固定金环（半径按节点半径缩放，默认隐藏）。 */
export function createPinRing(node: StarNode): THREE.Mesh {
  const ring = new THREE.Mesh(PIN_RING_GEO, PIN_RING_MAT);
  ring.name = 'pin-ring';
  ring.scale.setScalar(radiusOf(node) * PIN_RING_SCALE);
  ring.rotation.x = Math.PI / 2;
  ring.visible = node.fx !== undefined;
  return ring;
}

/** 就地切换节点金环可见性。 */
export function setPinRingVisible(node: StarNode, visible: boolean): void {
  const obj = (node as unknown as { __threeObj?: THREE.Object3D }).__threeObj;
  obj?.traverse((child) => {
    if (child.name === 'pin-ring') {
      child.visible = visible;
    }
  });
}

/** 定向一个端帽锥体到指定点与朝向。 */
export function orientCap(cap: THREE.Object3D, point: THREE.Vector3, direction: THREE.Vector3): void {
  cap.position.copy(point);
  cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
}

/**
 * 标签精灵屏幕尺寸补偿：父级节点被整体缩放 k 倍时，恒屏精灵需要反向缩放 1/k
 * 才能保持屏幕像素大小不变（sizeAttenuation:false 下父级缩放仍会作用于精灵）。
 * @param node 目标节点。
 * @param factor 补偿系数（= 1 / 节点缩放倍数；1 表示还原）。
 */
export function compensateLabelSprite(node: StarNode, factor: number): void {
  const obj = (node as unknown as { __threeObj?: THREE.Object3D }).__threeObj;
  obj?.traverse((child) => {
    if (child.name === 'label-sprite') {
      child.scale.multiplyScalar(factor);
    }
  });
}

/** 取节点的装饰组（nodeThreeObjectExtend 模式下为默认球体 Mesh 的 children[0]）。 */
export function decorationGroupOf(node: StarNode): THREE.Object3D | undefined {
  const obj = (node as unknown as { __threeObj?: THREE.Object3D }).__threeObj;
  return obj?.children[0];
}
