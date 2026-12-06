/**
 * 中文文字标签精灵（THREE.Sprite）工具。
 * 用 Canvas 2D 绘制文字（含深色底板）后转为 CanvasTexture，
 * 挂到节点对象上作为三维空间中的常驻标签。
 * 自绘而非引入 three-spritetext：避免额外依赖，且底板/描边样式可控。
 */
import * as THREE from 'three';

/** 标签精灵配置。 */
export interface LabelSpriteOptions {
  /**
   * 标签高度（视口高度占比，0.04 ≈ 视口高的 4%）。
   * 精灵使用 sizeAttenuation:false，屏幕像素大小恒定，不随相机距离缩放。
   */
  textHeight?: number;
  /** 文字颜色。 */
  color?: string;
  /** 底板颜色（透明 rgba 字符串）；不传则无底板。 */
  background?: string;
  /** 字重。 */
  fontWeight?: number;
}

/** 内部：canvas 绘制使用的像素字号（保证中文清晰度）。 */
const CANVAS_FONT_SIZE = 64;
/** 内部：文字与底板边缘的留白（px）。 */
const CANVAS_PADDING = 14;
/** 内部：纹理缓存上限（超出整体清空重建，防 GPU 内存无界增长）。 */
const TEXTURE_CACHE_LIMIT = 4000;

/**
 * 纹理缓存（键 = 样式参数 + 文本）。装饰对象重建（标签模式切换、数据重灌）时
 * 同名标签复用同一张 CanvasTexture，避免重复绘制与 GPU 上传。
 */
const textureCache = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();

/** 缓存键。 */
function cacheKey(text: string, color: string, background: string, fontWeight: number): string {
  return `${fontWeight}|${color}|${background}|${text}`;
}

/** 清空纹理缓存（标签样式变更或缓存超限时调用）。 */
export function clearLabelTextureCache(): void {
  for (const entry of textureCache.values()) {
    entry.texture.dispose();
  }
  textureCache.clear();
}

/**
 * 生成一张文字标签精灵。
 * @param text 标签文本（支持中文）。
 * @param options 样式配置。
 */
export function makeLabelSprite(text: string, options: LabelSpriteOptions = {}): THREE.Sprite {
  const {
    textHeight = 10,
    color = '#cfd9ea',
    background = 'rgba(7,11,22,0.82)',
    fontWeight = 500,
  } = options;

  const font = `${fontWeight} ${CANVAS_FONT_SIZE}px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`;
  const key = cacheKey(text, color, background, fontWeight);

  const cached = textureCache.get(key);
  if (cached) {
    const material = new THREE.SpriteMaterial({
      map: cached.texture,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: false,
    });
    const sprite = new THREE.Sprite(material);
    const aspect = cached.aspect;
    sprite.scale.set(textHeight * aspect, textHeight, 1);
    sprite.renderOrder = 20;
    return sprite;
  }

  if (textureCache.size >= TEXTURE_CACHE_LIMIT) {
    clearLabelTextureCache();
  }

  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) {
    throw new Error('makeLabelSprite: 无法创建 2D 上下文');
  }
  measure.font = font;
  const textWidth = measure.measureText(text).width;

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(textWidth + CANVAS_PADDING * 2);
  canvas.height = Math.ceil(CANVAS_FONT_SIZE * 1.3);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('makeLabelSprite: 无法创建 2D 上下文');
  }
  if (background) {
    ctx.fillStyle = background;
    const radius = 12;
    const w = canvas.width;
    const h = canvas.height;
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(w - radius, 0);
    ctx.quadraticCurveTo(w, 0, w, radius);
    ctx.lineTo(w, h - radius);
    ctx.quadraticCurveTo(w, h, w - radius, h);
    ctx.lineTo(radius, h);
    ctx.quadraticCurveTo(0, h, 0, h - radius);
    ctx.lineTo(0, radius);
    ctx.quadraticCurveTo(0, 0, radius, 0);
    ctx.fill();
  }
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const aspect = canvas.width / canvas.height;
  textureCache.set(key, { texture, aspect });

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(textHeight * aspect, textHeight, 1);
  sprite.renderOrder = 20;
  return sprite;
}
