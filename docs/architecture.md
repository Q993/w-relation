# 架构设计文档

> 项目：小说人物关系构建工具（w-relation）
> 版本：v3.0 · 2026-12（多作品模型 + 选中聚焦 + 嵌入 API）
> 配套文档：[data-model.md](./data-model.md)（数据字典）、[embed-api.md](./embed-api.md)（嵌入 API）

---

## 1. 系统概述

w-relation 是一个**纯前端单页应用**，供小说作者录入人物档案与人物关系，以 **WebGL 三维力导向星图**呈现整部小说的人物网络，支持大规模人物（压力测试档位 100/300/1000）与多格式关系导出。

核心能力：

| 能力 | 说明 |
|---|---|
| 多作品管理 | 作品级数据隔离：新建/重命名/删除/切换作品（切换器），JSON 备份导入生成新作品；每作品独立的人物与关系数据 |
| 人物档案管理 | 新建/编辑/删除人物（姓名、定位、身份、性格、神态、外貌、背景、标签） |
| 关系管理 | 新建/编辑/删除关系（类型、短标签、强度 1-10、方向、描述、依据） |
| 三维星图 | 3d-force-graph（three.js）可旋转/缩放/平移的 3D 力导向布局；节点大小按重要度（度数）、边粗细按强度、边颜色按类型、多边曲率错开 |
| 空间感交互 | 拖拽节点即固定（金环标记、刷新不丢）、双击解锁、点击高亮邻居并打开档案侧栏、轨道旋转、搜索飞行定位、全图适配视野 |
| **选中聚焦** | 选中节点放大 1.6×，一跳邻居径向弹性散开，其余节点原位冻结；取消选中全部弹回（d3 自定义力引擎） |
| 深空主题 | CSS 星云背景 + 场景内星尘粒子 + 可开关的 UnrealBloom 辉光（默认关） |
| 大规模支持 | 压力测试档位 100/300/1000；大图物理参数自适应、边退化 1px、标签自动降级为枢纽模式、像素比降档 |
| 关系导出 | JSON 全量备份（含作品名）/ CSV 边表（Excel）/ GraphML（Gephi/yEd）/ Markdown 清单 / PNG 星图截图；JSON 备份可导入生成新作品 |
| 嵌入 API | `mountWRelation` 编程接口：宿主（如未来 AI 写小说工具）推拉数据、订阅变更、驱动相机与选中（见 embed-api.md） |
| 数据持久化 | localStorage（作品数组 + 活跃作品 ID），v1→v2→v3 结构迁移 |

技术栈（版本均锁定）：

| 依赖 | 版本 | 用途 |
|---|---|---|
| React | 18.3.1 | UI 框架（StrictMode 开启） |
| TypeScript | ~5.9.3（strict 全开） | 类型系统 |
| Vite | 5.4.21 | 构建/开发服务器 |
| 3d-force-graph | 1.80.3 | 三维力导向图引擎（three.js 生态） |
| three | 0.187.0 | 渲染底层（含 UnrealBloomPass 后处理） |
| zustand | 4.5.7 | 全局状态 + persist 中间件 |
| antd | 5.29.3（zh_CN，darkAlgorithm） | Drawer、表单、下拉、消息 |
| Vitest | 2.1.9（jsdom） | 单元/组件测试 |
| pnpm | — | 包管理器 |

---

## 2. 架构决策记录（ADR）

### ADR-1：三维引擎选用 3d-force-graph（three.js），取代 v1 的 AntV G6 4.x

**状态**：已采纳（v2 重构）

**背景**：v1 用 G6 4.8.25 的 forceAtlas2 做二维布局。v2 需求为"三维空间模型 + 支持大量人物"，而 G6 4.x 无三维能力、G6 5.x 三维生态不成熟。

**决策**：`3d-force-graph@1.80.3` + `three@0.187.0`。

**理由**：
1. 一举同时满足三维渲染与万级节点性能两项需求（WebGL + d3-force 的 GPU 化管线，three-forcegraph 是 vasturiano 维护最活跃的 3D 图方案）；
2. 访问器式 API（nodeColor/linkWidth/linkThreeObject…）与 v1 的"样式映射公式集中管理"架构天然契合；
3. 自带 OrbitControls 轨道交互、d3ReheatSimulation、zoomToFit、后处理 Composer；
4. 本项目对引擎做了源码级核验（见 §4 关键行为），不是黑盒接入。

**后果**：二维 G6 依赖整体移除；坐标系统从屏幕像素变为三维场景单位（Character.position 为 {x,y,z}）。

### ADR-2：状态管理 Zustand + persist（继承并升级为多作品）

**状态**：已采纳（v3 起为多作品模型）

**理由**：
1. `persist` + `partialize` 一行配置区分数据面（works/activeWorkId）与会话态（选中、相机）；
2. selector 订阅避免无关重渲——图组件只订阅活跃作品拓扑字段，表单只订阅当前人物；
3. `getState()` 允许在 WebGL 事件回调（节点点击/拖拽结束）中命令式读写，无需 dispatch 链；
4. `version: 3` + `migrate`：v1（含 AI 字段、二维坐标）→ 清理补 z；v2（单作品扁平）→ 包装为单个作品（characters/relationships 移入 works[0]）。

### ADR-3：移除 AI 分析层（v2 决策）

**状态**：已采纳

**背景**：v1 为"AI 自动写小说工具"预留了 `AIService` 接口 + Mock/Http 双实现。v2 需求明确"删除掉 AI 分析功能"。

**决策**：完整拆除——`types/ai.ts`、`services/*`、`hooks/useAiAnalysis`、`Relationship.status/confidence` 字段、面板建议区、文档 ai-contract.md、`.env.example` 全部删除，grep 验证零残留。

**后果**：数据模型更干净；若未来重新引入 AI，建议以独立模块（类型 + 服务 + UI 区块）形式回归，而不是提前预留。

### ADR-4：恒屏中文标签（Sprite sizeAttenuation:false）+ 规模化降级

**状态**：已采纳（v2 视觉核心决策）

**背景**：三维标签是世界尺寸还是屏幕尺寸，决定可读性。世界尺寸在特写视角会放大到遮蔽画面，在远景会缩小到不可读。

**决策**：标签用 Canvas2D 绘制深色圆角底板 + 中文文字 → CanvasTexture → `THREE.Sprite`（`sizeAttenuation: false`），像素高度恒定为视口高度 3.2%；当节点数超过 `LABEL_ALL_LIMIT`(80) 时标签模式自动从「全部」降级为「枢纽」，枢纽度数阈值随规模上调（>80 人 → 度数≥5，>300 人 → 度数≥8）。

**理由**：
1. 恒屏标签在任何相机距离下都清晰可读（等效 CSS2D 标签体验，无需额外渲染器）；
2. 规模化降级防止数百标签相互覆盖（300 人合成数据实测：全部标签完全糊死，枢纽+度数门槛后稀疏可读）；
3. 自绘而非 three-spritetext：零额外依赖，底板/描边样式可控。

### ADR-5：localStorage 持久化 + 版本迁移（继承并升级）

**状态**：已采纳

**决策**：persist 键 `w-relation-storage`，`version: 2`；migrate 裁剪 v1 的 `Relationship.status/confidence`，并把 v1 二维 `position:{x,y}` 补 `z:0`。

**后果**：老用户刷新即无缝升级，固定位置保留（落到三维平面）。

### ADR-6：保留 antd 5 作为 UI 组件层（darkAlgorithm）

**状态**：已采纳

**理由**：Drawer 档案侧栏、Form 表单校验、Dropdown 菜单、Modal 确认在深空主题下直接可用；ConfigProvider `darkAlgorithm` + `colorPrimary #3f8cff` 与星图配色统一。

**补充（v3）**：全局反馈统一改走 `App.useApp()` 实例（`message`/`modal`），替代 antd 静态方法——静态调用无法消费动态主题 context，每次触发都会在控制台打出警告（React 以 console.error 输出）。组件树由 `<AntdApp>` 包裹（main.tsx），所有提示/确认语义不变。

### ADR-7：多作品数据模型（works 为唯一数据真相）

**状态**：已采纳（v3）

**背景**：作者可能同时构思多部小说，人物/关系需按作品隔离。

**决策**：store 顶层只保留 `works: Work[]`（每作品含自己的 `characters`/`relationships`）与 `activeWorkId`；**不存在顶层镜像字段**，所有人物/关系 action 只作用于活跃作品（经 `patchActiveWork`）。`characters`/`relationships` 通过选择器（`useActiveCharacters` 等）从活跃作品派生。

**理由**：
1. 单一数据真相，杜绝镜像不同步；
2. 作品切换 = 换 `activeWorkId` + 清选中，天然实现数据隔离（UI 实测双向隔离通过）；
3. persist 只需持久化 works/activeWorkId，选中态仍属会话态。

**后果**：v2 单作品持久化结构由 migrate 包装迁移；JSON 备份增加 `workName` 字段（schemaVersion 3），导入时 `createWorkWithData` 生成新作品。

### ADR-8：选中聚焦 = d3 自定义力引擎（selectionFocus）

**状态**：已采纳（v3，"突出变大 + 主动散开"需求）

**决策**：`src/graph/selectionFocus.ts` 创建每图实例一个控制器，注册持久自定义力 `focusSpring`（在 link/charge/center 之后执行，每 tick 最后生效）：

- **选中（active）**：选中节点 Mesh 直接 scale ×1.6（绕过 kapsule digest，同步把 `node.val` ×1.6³ 使箭头端帽不陷入球体），一跳邻居以弹簧（刚度 0.2）径向散开至 `[80, 380]` 场景单位（原距 <80 按 ×2.2 放大散开的"主动性"）；**选中节点与非邻居原位硬冻结**（直接钉回 home 并清零速度，抵消斥力/引力的每帧推挤）；fx（用户固定）节点尊重固定意图不参与散开；
- **取消（release）**：targets 清空，全部节点以刚度 0.1 弹簧弹回 home；引擎停止时 `notifyEngineStop` 精确归位（消除弹簧残差）；
- **拓扑变更**：`reset(graph, selection)` 保留幸存节点的原始 home，选中仍有效时完整重演散开。

**理由**：three-forcegraph 内核的节点/边对象位置只在引擎运行时同步，散开/弹回动画必须由 d3 引擎驱动；直接改对象坐标会在下一次 tick 被引擎覆盖。

**关键坑（源码/实测核验）**：kapsule 的 graphData setter digest 是异步的（渲染循环内执行），重建后 `__threeObj` 要等 digest 才存在——放大采用有界逐帧重试（`scheduleScaleUp`，scaleUp 返回 true 即停，30 帧上限，phase/selectedId 守卫），避免静默失败。

**后果**：选中态跨拓扑变更（编辑/增删人物）完整保留（放大 + 散开重演）。

### ADR-9：嵌入 API（为 AI 写小说工具预留的集成契约）

**状态**：已采纳（v3）

**背景**：产品终态是"AI 自动写小说工具"的可嵌入子模块：宿主 AI 生成人物/关系数据后写入，本应用负责三维呈现与人工编辑。

**决策**：`src/embed/wRelationEmbed.tsx` 提供 `mountWRelation(target, options): WRelationApi`——数据推拉（setData/getData/getWorkInfo）、CRUD、选中订阅（onSelectionChange/onDataChange，均深拷贝快照）、相机驱动（focusCharacter/zoomToFit）、导出（exportPNG/exportJSON）、卸载（destroy）。另支持纯数据集成：直接 import `useNovelStore`（模块级单例，多视图自动同步）。

**理由**：宿主无需了解 React 组件树；AI 能力在宿主侧计算后经 API 写入，本模块不内置 AI 依赖（与"融入 AI 项目"的产品定位一致）。完整契约与冒烟验证见 [embed-api.md](./embed-api.md)。

---

## 3. 目录结构

```
src/
├── App.tsx                    # 顶栏（作品切换器/作品管理/压力测试/导出/新建）+ 空状态 + 全局弹窗
├── main.tsx                   # StrictMode + ConfigProvider(darkAlgorithm + zhCN) + <AntdApp> 包裹
├── index.css                  # 深空背景（星点+星云）、玻璃面板、图层工具栏、图例
├── types/
│   ├── character.ts           # Character/CharacterDraft/CharacterPosition{x,y,z}/role/gender 枚举
│   ├── relationship.ts        # Relationship/RelationshipDraft/type/direction 枚举
│   └── work.ts                # Work{id,name,characters,relationships}/WorkDataSet
├── graph/
│   ├── graphStyles.ts         # 颜色/标签映射、度数-体积公式、强度-边宽公式、性能分档、标签常量
│   ├── buildGraphData.ts      # 领域数据 → {nodes, links}（度数、体积、fx/fy/fz、曲率、悬空过滤）
│   ├── selectionFocus.ts      # 选中聚焦引擎（自定义力 focusSpring：放大/散开/冻结/弹回）
│   ├── labelSprite.ts         # Canvas2D 中文标签 → Sprite（sizeAttenuation:false）
│   └── graphHandle.ts         # 图实例句柄单例（exportPNG/zoomToFit/focusCharacter）
├── components/
│   ├── GraphScene3D.tsx       # 三维星图场景（渲染管线、交互、辉光、星尘、工具栏 UI）
│   ├── CharacterPanel.tsx     # 档案 Drawer（表单 + 关系列表 + 搜索过滤）
│   └── CharacterFormModal.tsx # 新建/编辑人物表单弹窗
├── embed/
│   └── wRelationEmbed.tsx     # mountWRelation 嵌入 API（宿主集成契约，见 docs/embed-api.md）
├── store/
│   └── useNovelStore.ts       # Zustand store v3（多作品 CRUD/级联/固定/importData/作品管理/persist migrate）
├── utils/
│   ├── id.ts                  # createId(prefix)
│   └── export.ts              # JSON/CSV/GraphML/Markdown 生成 + 导入校验 + 下载 + PNG 截图分发
├── mocks/
│   ├── characters.ts          # 演示数据《山河剑影》9 人物
│   ├── relationships.ts       # 演示数据 13 关系
│   └── synthetic.ts           # 合成压力数据生成器（确定性随机 + 优先连接）
└── test/setup.ts              # Vitest jsdom 垫片
```

---

## 4. 三维渲染管线与关键行为（源码级核验）

### 4.1 数据流

```
store(活跃作品 characters/relationships)
  └─ buildGraphData()：度数 → 体积 val=1+degree×0.55；position → fx/fy/fz（固定）；
     同 pair 多边 curvature=0.22 + curveRotation 错开；悬空端点/自环过滤
  └─ applyDataTo(graph)：位置缓存注入 → 性能参数 → graph.graphData(data)
     → selectionFocus.reset(graph, selection)：拓扑重建后选中仍有效则重演聚焦
```

- **位置缓存**：graphData 重设时 three-forcegraph 不保留节点位置，组件自维护 `positionsCacheRef` 注入初始坐标，避免每次编辑后全图重排。
- **访问器刷新**：kapsule 每次赋值即标记变更，因此"同引用刷新"成立：`graph.nodeColor(graph.nodeColor())`。

### 4.2 样式映射公式（graphStyles.ts 唯一来源）

| 维度 | 公式/映射 |
|---|---|
| 节点体积 | `val = 1 + degree × 0.55`（直径 ∝ ∛val，nodeRelSize=4.2） |
| 节点颜色 | role 枚举 → 主角 #ff7a45 / 反派 #b37feb / 配角 #40a9ff / 龙套 #8f9bb3 |
| 边宽度 | `0.7 + strength × 0.18`（大图模式退化为 1px：linkWidth 0） |
| 边颜色 | type 枚举 7 色（亲缘黄/友谊绿/爱恋粉/敌对红/师承青/从属蓝/其他灰） |
| 箭头/端帽 | one-way → 方向箭头；two-way → 双端锥体（linkPositionUpdate 沿曲线/直线定向） |
| 固定标记 | 金色环（Torus，#faad14），`visible = node.fx !== undefined` |

### 4.3 性能分档（PRETTY_LIMITS：500 节点 / 800 边）

| 项 | 精致档（≤限值） | 大图档（>限值） |
|---|---|---|
| 边宽 | 按强度公式 | 1px（linkWidth 0） |
| 箭头/双向端帽 | 显示 | 隐藏（省 drawcall） |
| charge 斥力 | -160 | >150 人 -100 / >600 人 -60 |
| link 距离 | 55 | >150 人 42 / >600 人 34 |
| alphaDecay | 0.03 | >600 人 0.045 |
| 标签 | 全部（≤80 人） | 自动枢纽模式（度数阈值随规模上调） |

### 4.4 交互生命周期（源码核验要点）

| 交互 | 实现 |
|---|---|
| 拖拽即固定 | three.js DragControls 监听 canvas；dragend 回调写 `node.fx=node.x` + `pinCharacter`（持久化） |
| 双击解锁 | 380ms 内两次同节点点击 → 清 fx/fy/fz + `d3ReheatSimulation()` + `unpinCharacter` |
| 点击选中 | `onNodeClick → selectCharacter`（打开档案 Drawer + 触发选中聚焦，见 §ADR-8） |
| 选中聚焦 | 选中节点放大 1.6× + 一跳邻居径向弹性散开（63~93u 实测）+ 其余节点原位冻结；取消选中全部弹回（0u 残差实测） |
| 搜索飞行 | AutoComplete → `focusCharacter`：相机飞至节点 130 距离处（约 15% 视口高度），同时选中 |
| 全图适配 | `zoomToFit(700ms, padding 70)`（引擎首次停止时自动执行一次） |
| 辉光 | UnrealBloomPass（strength 0.55 / radius 0.5 / threshold 0.42），默认关、按钮开关；preserveDrawingBuffer 支持 PNG 截图 |

### 4.5 标签管线（labelSprite.ts）

Canvas 64px 字号绘制（中文清晰）→ 圆角深色底板（rgba(7,11,22,0.82)）→ `CanvasTexture(sRGB)` → Sprite（`sizeAttenuation:false`、depthWrite:false、renderOrder 20）。标签模式切换时**先 dispose 旧纹理再重建**，避免 GPU 内存泄漏。

---

## 5. 状态管理

- **数据面**（persist）：`works`（每作品含自己的 characters/relationships）与 `activeWorkId`。
- **会话面**（不持久化）：`selectedCharacterId`（切作品/导入时自动清空）。
- **派生选择器**：`useActiveWork` / `useActiveCharacters` / `useActiveRelationships` 从活跃作品派生，顶层无镜像字段（ADR-7）。
- 人物/关系 action：`addCharacter/updateCharacter/removeCharacter`（级联删除关系与选中态）、`addRelationship`（自环拒绝）、`pinCharacter/unpinCharacter`——全部只作用于活跃作品。
- 作品 action：`addWork` / `renameWork` / `removeWork`（至少保留一个作品，最后作品不可删）/ `switchWork`（清选中）/ `createWorkWithData`（JSON 导入用）/ `importData`（整体替换活跃作品数据面）/ `seedDemoData`（仅空作品时生效）/ `resetAll`（清空全部作品回到单个空白作品）。
- 级联、校验、作品隔离、migrate 规则均有对应单测（useNovelStore.test.ts，44 用例）。

## 6. 导出管线（utils/export.ts）

| 格式 | 内容 | 用途 |
|---|---|---|
| JSON | `{app, schemaVersion:3, workName, exportedAt, characters, relationships}` | 全量备份/迁移/跨作品导入 |
| CSV | BOM + `\r\n` + 逗号转义；起点/方向/终点/类型/标签/强度/描述/依据 | Excel 边表 |
| GraphML | 标准 key/graph/node/edge 骨架 + XML 转义 | Gephi/yEd 导入 |
| Markdown | 关系总表 + 人物索引（中文类型/定位标签） | 人读清单 |
| PNG | `graphHandle.exportPNG()` 经 renderer.toBlob（preserveDrawingBuffer） | 当前视角截图 |

- 下载统一走 `downloadBlob`（4s 后 revoke URL），**文件名含作品名**（如 `w-relation-未命名作品-备份-20261206.json`）。
- `importJsonBackup(text)`：校验 `app` 标识与字段合法性（role 枚举、强度范围等），v2 旧备份（无 workName）兼容导入；导入经 `createWorkWithData` 生成**新作品**并激活，不覆盖既有作品。

## 7. 验证体系

- `pnpm test`：44 用例（store 契约含多作品管理 / buildGraphData 映射 / 导出四格式 + 备份导入校验 / ID 唯一性 / 表单组件渲染）。
- `pnpm build`：tsc strict 零错误 + Vite 产物构建。
- 浏览器验收：见 README 验收清单章节（含合成 pointer 事件驱动的交互级验证：选中聚焦散开/弹回、拖拽固定、双击解锁、作品隔离、JSON 导入导出、嵌入 API 冒烟）。
