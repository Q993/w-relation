/**
 * GraphScene3D —— 三维人物星图（three.js / 3d-force-graph）。
 *
 * 渲染模型：
 * - 节点 = 发光球体（Lambert 材质 + bloom 辉光），体积 ∝ ∛(关系度数)；
 * - 边 = 关系类型着色的管线（精细模式圆柱 / 大图模式发光线），
 *   单向关系带终点箭头，双向关系两端双箭头（自定义 linkThreeObject）；
 * - 背景为透明画布 + CSS 深空渐变，叠加场景内静态星尘（随相机转动产生视差）；
 * - 交互：轨道旋转/缩放/平移、点击节点开侧栏并聚焦邻居、拖拽即固定（金环）、
 *   双击解锁、搜索定位飞行、标签分级显示；
 * - 选中聚焦：选中节点放大 1.6×、邻居径向弹性散开、取消后弹回（selectionFocus 引擎）。
 *
 * 性能分档（PRETTY_LIMITS）：超过阈值时退化为细线 + 隐藏箭头 + 关闭双向端帽 +
 * 像素比降采样；标签纹理模块级缓存复用。
 * StrictMode 说明：挂载 effect 创建场景后立即灌入当前数据（applyDataTo），
 * 保证双挂载时第二块画布也有数据；拓扑 effect 只负责后续增量刷新。
 */
import { AimOutlined, BulbOutlined, SearchOutlined } from '@ant-design/icons';
import { AutoComplete, Button, Input, Segmented, Spin, Tooltip, Typography } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import * as THREE from 'three';
import { buildGraphData } from '../graph/buildGraphData';
import { createLabelCuller } from '../graph/labelCuller';
import type {
  D3ChargeForce,
  D3LinkForce,
  StarGraphInstance,
  StarLink,
  StarNode,
} from '../graph/graphTypes';
import { TypedForceGraph3D } from '../graph/graphTypes';
import {
  HUB_DEGREE,
  LABEL_ALL_LIMIT,
  LABEL_GAP_WORLD,
  LABEL_TEXT_HEIGHT,
  PRETTY_LIMITS,
  RELATION_TYPE_COLOR,
  RELATION_TYPE_LABEL,
  ROLE_COLOR,
  ROLE_LABEL,
  edgeWidthByStrength,
  hexToRgba,
  linkTooltip,
  nodeTooltip,
} from '../graph/graphStyles';
import { graphHandle } from '../graph/graphHandle';
import { makeLabelSprite } from '../graph/labelSprite';
import {
  CAP_GEO,
  CAP_REL,
  NODE_REL_SIZE,
  capMaterial,
  createPinRing,
  createStarfield,
  decorationGroupOf,
  lightenHex,
  orientCap,
  setPinRingVisible,
} from '../graph/sceneObjects';
import { createSelectionFocus } from '../graph/selectionFocus';
import { activeDataOf, useNovelStore, useActiveCharacters, useActiveRelationships } from '../store/useNovelStore';

/** 标签显示模式。 */
type LabelsMode = 'all' | 'hubs' | 'off';

/** 大图像素比上限（降采样换帧率）。 */
const BIG_GRAPH_PIXEL_RATIO = 1.5;

export function GraphScene3D(): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const graphRef = useRef<StarGraphInstance | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const firstFitDoneRef = useRef(false);
  const positionsCacheRef = useRef(new Map<string, { x: number; y: number; z: number }>());
  const lastClickRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const prettyRef = useRef(true);
  const selectedIdRef = useRef<string | null>(null);
  const neighborIdsRef = useRef<Set<string>>(new Set());
  const labelsModeRef = useRef<LabelsMode>('all');
  /** 枢纽标签的度数阈值：随图规模动态上调（applyDataTo 设置）。 */
  const hubDegreeRef = useRef(HUB_DEGREE);
  /** 选中聚焦效果引擎（放大 + 邻居散开 + 弹回）。 */
  const selectionFocusRef = useRef(createSelectionFocus());

  const characters = useActiveCharacters();
  const relationships = useActiveRelationships();
  const selectedCharacterId = useNovelStore((s) => s.selectedCharacterId);
  const [engineRunning, setEngineRunning] = useState(false);
  const [stats, setStats] = useState<{ nodes: number; links: number }>({ nodes: 0, links: 0 });
  const [labelsMode, setLabelsMode] = useState<LabelsMode>('all');
  const [bloomOn, setBloomOn] = useState(false);

  /** 节点颜色：选中时聚焦邻居、淡化其余。 */
  const nodeColorAccessor = useCallback((node: StarNode): string => {
    const selected = selectedIdRef.current;
    if (!selected) {
      return node.color;
    }
    if (node.id === selected) {
      return lightenHex(node.color, 0.45);
    }
    if (neighborIdsRef.current.has(node.id)) {
      return node.color;
    }
    return hexToRgba(node.color, 0.1);
  }, []);

  /** 边可见性：选中时仅保留该人物的直接关系（聚焦模式）。 */
  const linkVisibilityAccessor = useCallback((link: StarLink): boolean => {
    const selected = selectedIdRef.current;
    if (!selected) {
      return true;
    }
    const sid = typeof link.source === 'object' ? (link.source as StarNode).id : link.source;
    const tid = typeof link.target === 'object' ? (link.target as StarNode).id : link.target;
    return sid === selected || tid === selected;
  }, []);

  /** 边颜色。 */
  const linkColorAccessor = useCallback((link: StarLink): string => link.color, []);

  /** 节点装饰：标签精灵 + 固定金环（extend 模式下作为默认球体的子对象）。 */
  const nodeDecorations = useCallback((node: StarNode): THREE.Object3D => {
    const group = new THREE.Group();
    const mode = labelsModeRef.current;
    if (mode === 'all' || (mode === 'hubs' && node.degree >= hubDegreeRef.current)) {
      const sprite = makeLabelSprite(node.name, { textHeight: LABEL_TEXT_HEIGHT });
      sprite.name = 'label-sprite';
      sprite.position.y = Math.cbrt(node.val || 1) * NODE_REL_SIZE + LABEL_GAP_WORLD;
      group.add(sprite);
    }
    group.add(createPinRing(node));
    return group;
  }, []);

  /** 双向端帽：仅精细模式下的双向关系生成双锥体（其余返回 null 走默认线体）。 */
  const linkEndCaps = useCallback((link: StarLink): THREE.Object3D | null => {
    if (!prettyRef.current || link.direction !== 'two-way') {
      return null;
    }
    const group = new THREE.Group();
    const mat = capMaterial(link.color);
    const near = new THREE.Mesh(CAP_GEO, mat);
    near.name = 'cap-near';
    const far = new THREE.Mesh(CAP_GEO, mat);
    far.name = 'cap-far';
    group.add(near, far);
    return group;
  }, []);

  /** 每帧定向双向端帽（直线或沿曲线取点），返回 false 让默认线体定位继续。 */
  const linkPositionUpdate = useCallback(
    (
      obj: THREE.Object3D | undefined,
      coords: { start: { x: number; y: number; z: number }; end: { x: number; y: number; z: number } },
      link: StarLink,
    ): boolean => {
      if (!obj || obj.type !== 'Group' || obj.children.length < 2) {
        return false;
      }
      const near = obj.children[0];
      const far = obj.children[1];
      const curve = (link as unknown as { __curve?: THREE.QuadraticBezierCurve3 | null }).__curve;
      if (curve) {
        const nearPoint = curve.getPoint(CAP_REL);
        const farPoint = curve.getPoint(1 - CAP_REL);
        orientCap(near, nearPoint, curve.getTangent(CAP_REL).negate());
        orientCap(far, farPoint, curve.getTangent(1 - CAP_REL));
      } else {
        const start = new THREE.Vector3(coords.start.x, coords.start.y, coords.start.z);
        const end = new THREE.Vector3(coords.end.x, coords.end.y, coords.end.z);
        const dir = end.clone().sub(start);
        const len = dir.length();
        if (len < 1e-4) {
          return false;
        }
        dir.divideScalar(len);
        orientCap(near, start.clone().addScaledVector(dir, len * CAP_REL), dir.clone().negate());
        orientCap(far, end.clone().addScaledVector(dir, -len * CAP_REL), dir);
      }
      return false;
    },
    [],
  );

  /**
   * 将当前 store 数据灌入图实例。
   * 挂载与拓扑变化共用；保留既有节点位置（新对象注入缓存坐标），按规模切换性能档位。
   */
  const applyDataTo = useCallback((graph: StarGraphInstance): void => {
    const state = useNovelStore.getState();
    const { characters: chars, relationships: rels } = activeDataOf(state);
    const cache = positionsCacheRef.current;
    graph.graphData().nodes.forEach((n) => {
      cache.set(n.id, { x: n.x ?? 0, y: n.y ?? 0, z: n.z ?? 0 });
    });
    const data = buildGraphData({ characters: chars, relationships: rels });
    data.nodes.forEach((n) => {
      if (n.fx === undefined) {
        const cached = cache.get(n.id);
        if (cached) {
          n.x = cached.x;
          n.y = cached.y;
          n.z = cached.z;
        }
      }
    });
    // 修剪缓存：已删除的人物不再占据内存。
    const validIds = new Set(data.nodes.map((n) => n.id));
    for (const key of Array.from(cache.keys())) {
      if (!validIds.has(key)) {
        cache.delete(key);
      }
    }
    const nodeCount = data.nodes.length;
    const pretty = nodeCount <= PRETTY_LIMITS.nodes && data.links.length <= PRETTY_LIMITS.links;
    prettyRef.current = pretty;
    // 大图降采样像素比，换取填充率（回小图时恢复）。
    const renderer = graph.renderer();
    const targetRatio = pretty ? window.devicePixelRatio : Math.min(window.devicePixelRatio, BIG_GRAPH_PIXEL_RATIO);
    if (Math.abs(renderer.getPixelRatio() - targetRatio) > 0.01) {
      renderer.setPixelRatio(targetRatio);
    }
    // 恒屏标签超过一定数量会相互覆盖且剔除后可读标签所剩无几，自动降级为
    // 枢纽标签（用户可手动改回；剩余零星重叠由 labelCuller 屏幕占位剔除兜底）。
    if (labelsModeRef.current === 'all' && nodeCount > LABEL_ALL_LIMIT) {
      setLabelsMode('hubs');
      labelsModeRef.current = 'hubs';
    }
    // 图越大，枢纽标签的度数门槛越高，保证标签稀疏可读。
    hubDegreeRef.current = nodeCount > 300 ? 8 : nodeCount > LABEL_ALL_LIMIT ? 5 : HUB_DEGREE;
    graph.linkWidth((l) => (pretty ? edgeWidthByStrength(l.strength) : 0));
    graph.linkDirectionalArrowLength((l) => (pretty && l.direction === 'one-way' ? 4.5 : 0));
    const charge = graph.d3Force('charge') as unknown as D3ChargeForce | undefined;
    if (charge?.strength) {
      charge.strength(-(nodeCount > 600 ? 60 : nodeCount > 150 ? 100 : 160));
    }
    const linkForce = graph.d3Force('link') as unknown as D3LinkForce | undefined;
    if (linkForce?.distance) {
      linkForce.distance(nodeCount > 600 ? 34 : nodeCount > 150 ? 42 : 55);
    }
    graph.d3AlphaDecay(nodeCount > 600 ? 0.045 : 0.03);
    graph.graphData(data);
    setStats({ nodes: nodeCount, links: data.links.length });
    if (nodeCount > 0) {
      setEngineRunning(true);
    }
    // 拓扑重建后选中聚焦失效（节点对象全部重建）：终止动画；选中仍存在则保留放大并冻结现场。
    const selection = selectedIdRef.current
      ? { id: selectedIdRef.current, neighbors: neighborIdsRef.current }
      : undefined;
    selectionFocusRef.current.reset(graph, selection);
  }, []);

  /** 挂载：创建三维场景并灌入数据（StrictMode 下销毁重建安全，init 会擦除旧画布）。 */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const graph = new TypedForceGraph3D(el, {
      rendererConfig: { antialias: true, alpha: true, preserveDrawingBuffer: true },
      controlType: 'orbit',
    });
    graphRef.current = graph;

    graph.showNavInfo(false);
    graph.backgroundColor('rgba(0,0,0,0)');
    graph.nodeRelSize(NODE_REL_SIZE);
    graph.nodeResolution(14);
    graph.nodeOpacity(0.95);
    graph.nodeVal((n) => n.val);
    graph.nodeColor(nodeColorAccessor);
    graph.nodeThreeObjectExtend(true);
    graph.nodeThreeObject(nodeDecorations);
    graph.nodeLabel((n) => nodeTooltip(n.name, n.role));
    graph.linkLabel((l) => {
      // 摄取后 source/target 由库解析为节点引用；类型上是摄取前 string，运行时断言。
      const source = l.source as unknown as StarNode | undefined;
      const target = l.target as unknown as StarNode | undefined;
      return linkTooltip(source?.name ?? '?', target?.name ?? '?', l.label, l.direction, l.strength);
    });
    graph.linkColor(linkColorAccessor);
    graph.linkOpacity(0.62);
    graph.linkCurvature((l) => l.curvature ?? 0);
    graph.linkCurveRotation((l) => l.curveRotation ?? 0);
    graph.linkVisibility(linkVisibilityAccessor);
    graph.linkThreeObjectExtend(true);
    // 返回 null 时库回退到默认线体（源码核验：falsy 即用默认对象）。
    graph.linkThreeObject(linkEndCaps as unknown as (l: StarLink) => THREE.Object3D);
    graph.linkPositionUpdate(linkPositionUpdate);
    // 选中聚焦引擎的自定义弹簧力（link/charge/center 之后注册，每 tick 最后执行）。
    graph.d3Force('focusSpring', () => selectionFocusRef.current.force());

    graph.scene().add(createStarfield());

    graph.onNodeClick((node) => {
      const now = Date.now();
      const last = lastClickRef.current;
      const isDoubleClick = last.id === node.id && now - last.time < 380;
      lastClickRef.current = { id: node.id, time: now };
      if (isDoubleClick) {
        if (node.fx !== undefined) {
          delete node.fx;
          delete node.fy;
          delete node.fz;
          graph.d3ReheatSimulation();
        }
        useNovelStore.getState().unpinCharacter(node.id);
        setPinRingVisible(node, false);
        return;
      }
      useNovelStore.getState().selectCharacter(node.id);
    });
    graph.onBackgroundClick(() => useNovelStore.getState().selectCharacter(null));
    graph.onNodeDragEnd((node) => {
      node.fx = node.x;
      node.fy = node.y;
      node.fz = node.z;
      setPinRingVisible(node, true);
      useNovelStore.getState().pinCharacter(node.id, {
        x: node.x ?? 0,
        y: node.y ?? 0,
        z: node.z ?? 0,
      });
    });
    graph.onEngineStop(() => {
      setEngineRunning(false);
      selectionFocusRef.current.notifyEngineStop(graph);
      if (!firstFitDoneRef.current) {
        firstFitDoneRef.current = true;
        graph.zoomToFit(700, 70);
      }
    });

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(el.clientWidth || 800, el.clientHeight || 600),
      0.55,
      0.5,
      0.42,
    );
    bloomPassRef.current = bloomPass;
    bloomPass.enabled = bloomOn;
    graph.postProcessingComposer().addPass(bloomPass);

    graphHandle.current = {
      exportPNG: () =>
        new Promise<Blob | null>((resolve) => {
          graph.renderer().domElement.toBlob((blob: Blob | null) => resolve(blob), 'image/png');
        }),
      zoomToFit: () => graph.zoomToFit(500, 70),
      focusCharacter: (id) => focusCharacterOn(graph, id),
    };
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__wRelationGraph = graph;
      (window as unknown as Record<string, unknown>).__wRelationStore = useNovelStore;
    }

    applyDataTo(graph);

    // 标签碰撞剔除循环：恒屏标签在密集区相互覆盖，按屏幕占位贪心剔除
    // （跟随相机/引擎运动自动重算，选中节点标签最高优先）。
    const labelCuller = createLabelCuller();
    let cullRaf = 0;
    const cullLoop = (): void => {
      cullRaf = requestAnimationFrame(cullLoop);
      labelCuller.tick(graph, selectedIdRef.current);
    };
    cullRaf = requestAnimationFrame(cullLoop);

    return () => {
      cancelAnimationFrame(cullRaf);
      labelCuller.dispose();
      graphHandle.current = null;
      selectionFocusRef.current.dispose();
      graph._destructor();
      graphRef.current = null;
      bloomPassRef.current = null;
    };
    // 依赖中的访问器均为 useCallback([]) 稳定引用；bloomOn 只作初值读取。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyDataTo, nodeColorAccessor, linkColorAccessor, linkVisibilityAccessor, nodeDecorations, linkEndCaps, linkPositionUpdate]);

  /** 拓扑变化：灌入最新数据（人物/关系结构变化）。 */
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) {
      return;
    }
    applyDataTo(graph);
  }, [applyDataTo, characters, relationships]);

  /** 位置变化：就地更新 fx/fy/fz 与金环，不触发整图重排；有解锁时重新启动力模拟。 */
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) {
      return;
    }
    const charMap = new Map(activeDataOf(useNovelStore.getState()).characters.map((c) => [c.id, c]));
    let releasedAny = false;
    graph.graphData().nodes.forEach((node) => {
      const c = charMap.get(node.id);
      if (!c) {
        return;
      }
      if (c.position) {
        node.fx = c.position.x;
        node.fy = c.position.y;
        node.fz = c.position.z;
      } else if (node.fx !== undefined) {
        delete node.fx;
        delete node.fy;
        delete node.fz;
        releasedAny = true;
      }
      setPinRingVisible(node, c.position !== undefined);
    });
    if (releasedAny) {
      graph.d3ReheatSimulation();
    }
  }, [characters]);

  /** 选中变化：更新聚焦引用，驱动选中聚焦引擎并刷新节点颜色与边可见性。 */
  useEffect(() => {
    selectedIdRef.current = selectedCharacterId;
    const set = new Set<string>();
    if (selectedCharacterId) {
      for (const r of activeDataOf(useNovelStore.getState()).relationships) {
        if (r.sourceId === selectedCharacterId) {
          set.add(r.targetId);
        } else if (r.targetId === selectedCharacterId) {
          set.add(r.sourceId);
        }
      }
    }
    neighborIdsRef.current = set;
    const graph = graphRef.current;
    if (!graph) {
      return;
    }
    selectionFocusRef.current.handleSelectionChange(graph, selectedCharacterId, set);
    graph.nodeColor(nodeColorAccessor);
    graph.linkVisibility(linkVisibilityAccessor);
    graph.linkColor(linkColorAccessor);
  }, [selectedCharacterId, nodeColorAccessor, linkVisibilityAccessor, linkColorAccessor]);

  /** 标签模式切换：重建节点装饰对象（仅释放 per-sprite 材质；纹理由模块缓存复用）。 */
  useEffect(() => {
    labelsModeRef.current = labelsMode;
    const graph = graphRef.current;
    if (!graph) {
      return;
    }
    graph.graphData().nodes.forEach((n) => {
      const group = decorationGroupOf(n);
      group?.traverse((child) => {
        if (child.name === 'label-sprite') {
          (child as THREE.Sprite).material.dispose();
        }
      });
    });
    graph.nodeThreeObject(nodeDecorations);
  }, [labelsMode, nodeDecorations]);

  /** 辉光开关。 */
  useEffect(() => {
    if (bloomPassRef.current) {
      bloomPassRef.current.enabled = bloomOn;
    }
  }, [bloomOn]);

  const searchOptions = useMemo(
    () =>
      characters.map((c) => ({
        value: c.name,
        key: c.id,
        characterId: c.id,
      })),
    [characters],
  );

  const handleSearch = (_name: string, option: { characterId?: string }): void => {
    if (option?.characterId) {
      graphHandle.current?.focusCharacter(option.characterId);
    }
  };

  return (
    <div className="graph-stage" data-testid="graph-stage">
      <div ref={containerRef} className="graph-canvas-host" />
      <div className="graph-overlay">
        <div className="graph-toolbar glass graph-toolbar-top">
          <AutoComplete
            style={{ width: 250 }}
            options={searchOptions}
            filterOption={(input, option) =>
              String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())
            }
            onSelect={handleSearch}
            allowClear
          >
            <Input
              size="small"
              placeholder="搜索人物并飞行定位…"
              prefix={<SearchOutlined style={{ color: 'rgba(220,230,255,0.45)' }} />}
              variant="borderless"
            />
          </AutoComplete>
          <Typography.Text className="graph-stats" type="secondary">
            {stats.nodes} 人物 · {stats.links} 关系{prettyRef.current ? '' : ' · 大图模式'}
          </Typography.Text>
        </div>
        <div className="graph-toolbar glass graph-toolbar-actions">
          <Segmented
            size="small"
            value={labelsMode}
            onChange={(v) => setLabelsMode(v as LabelsMode)}
            options={[
              { value: 'all', label: '全部标签' },
              { value: 'hubs', label: '枢纽' },
              { value: 'off', label: '隐藏' },
            ]}
          />
          <Tooltip title="辉光效果开关">
            <Button
              size="small"
              type={bloomOn ? 'primary' : 'text'}
              icon={<BulbOutlined />}
              onClick={() => setBloomOn((v) => !v)}
            />
          </Tooltip>
          <Tooltip title="全图适配视野">
            <Button
              size="small"
              icon={<AimOutlined />}
              onClick={() => graphHandle.current?.zoomToFit()}
            />
          </Tooltip>
        </div>
        <div className="graph-toolbar glass graph-legend">
          <div className="legend-row">
            {(Object.keys(ROLE_LABEL) as Array<keyof typeof ROLE_LABEL>).map((role) => (
              <span key={role} className="legend-item">
                <i style={{ background: ROLE_COLOR[role] }} />
                {ROLE_LABEL[role]}
              </span>
            ))}
          </div>
          <div className="legend-row">
            {(Object.keys(RELATION_TYPE_LABEL) as Array<keyof typeof RELATION_TYPE_LABEL>).map((t) => (
              <span key={t} className="legend-item">
                <i style={{ background: RELATION_TYPE_COLOR[t] }} />
                {RELATION_TYPE_LABEL[t]}
              </span>
            ))}
          </div>
        </div>
        {engineRunning && (
          <div className="graph-loading">
            <Spin size="small" />
            <Typography.Text type="secondary">星图收敛中…</Typography.Text>
          </div>
        )}
      </div>
    </div>
  );
}

/** 相机飞行到指定人物（同时打开其侧栏）。 */
function focusCharacterOn(graph: StarGraphInstance, id: string): void {
  const node = graph.graphData().nodes.find((n) => n.id === id);
  if (!node) {
    return;
  }
  useNovelStore.getState().selectCharacter(id);
  const nx = node.x ?? 0;
  const ny = node.y ?? 0;
  const nz = node.z ?? 0;
  // 视距与节点尺度匹配：默认 FOV 40° 下，130 单位时节点约占视口高度 15%。
  const dist = 130;
  graph.cameraPosition(
    { x: nx + dist * 0.55, y: ny + dist * 0.4, z: nz + dist * 0.75 },
    { x: nx, y: ny, z: nz },
    700,
  );
  const controls = graph.controls() as unknown as { target?: THREE.Vector3; update?: () => void };
  if (controls?.target) {
    controls.target.set(nx, ny, nz);
    controls.update?.();
  }
}
