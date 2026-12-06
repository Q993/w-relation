/**
 * 三维图实例句柄注册表。
 * GraphScene3D 挂载后写入句柄，导出功能（PNG 截图）与工具栏以外的调用方
 * 通过 graphHandle.current 访问图能力，避免跨组件传 ref 的层级耦合。
 */
export interface GraphHandle {
  /** 将当前画布导出为 PNG Blob（renderer 已开启 preserveDrawingBuffer）。 */
  exportPNG(): Promise<Blob | null>;
  /** 让全图缩放适配视野。 */
  zoomToFit(): void;
  /** 将相机平移飞行到指定人物节点。 */
  focusCharacter(id: string): void;
}

/** 当前活跃的图句柄（null 表示图尚未挂载）。 */
export const graphHandle: { current: GraphHandle | null } = { current: null };
