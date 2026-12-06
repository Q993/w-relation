/**
 * Vitest 全局 setup：为 jsdom 环境补齐 antd 所需的浏览器 API 垫片。
 */

/** matchMedia 垫片：antd 的响应式组件（Drawer/Modal/Grid）依赖该 API。 */
const mockMatchMedia = (query: string): MediaQueryList =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList;

/** ResizeObserver 垫片：jsdom 未实现，图容器与部分 antd 组件会用到。 */
class MockResizeObserver {
  observe(): void {
    /* 测试中无需真实观察 */
  }
  unobserve(): void {
    /* 空实现 */
  }
  disconnect(): void {
    /* 空实现 */
  }
}

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = mockMatchMedia;
  }
  if (!window.ResizeObserver) {
    window.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  }
  installLocalStorageShim();
}

/**
 * localStorage 垫片：vitest 的 jsdom 环境中 localStorage 存在但无任何方法
 * （空壳对象），zustand persist 需要完整的 Storage API。真实浏览器不受影响。
 */
function installLocalStorageShim(): void {
  let usable = false;
  try {
    usable = typeof window.localStorage?.setItem === 'function';
  } catch {
    usable = false;
  }
  if (usable) {
    return;
  }
  const map = new Map<string, string>();
  const shim: Storage = {
    get length(): number {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', { value: shim, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: shim, configurable: true });
}
