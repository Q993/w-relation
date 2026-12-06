# 人物关系星图（w-relation）

为小说作者打造的**三维人物关系星图编辑器**：录入人物档案与关系，以 WebGL 力导向星图呈现整部小说的人物网络——可旋转、可缩放、可拖拽固定的深空星系，支持**多作品管理**、**选中聚焦**（突出变大 + 邻居主动散开）与上百人物的大规模关系网，并提供**嵌入 API** 供未来 AI 写小说工具集成。

> 设计文档：[docs/architecture.md](docs/architecture.md)（含 9 条 ADR）
> 数据字典：[docs/data-model.md](docs/data-model.md)
> 嵌入 API：[docs/embed-api.md](docs/embed-api.md)

## 技术栈

React 18 · TypeScript（strict 全开）· Vite 5 · **3d-force-graph 1.80.3**（three.js 0.187 WebGL 力导向）· Zustand 4（localStorage 持久化）· Ant Design 5（darkAlgorithm）· Vitest · pnpm

## 快速开始

```bash
# 1. 安装依赖（需要 pnpm）
pnpm install

# 2. 启动开发服务器（首访自动载入《山河剑影》示例数据：9 人物 / 13 关系）
pnpm dev          # → http://localhost:5173

# 3. 测试 / 构建
pnpm test         # Vitest 全量（44 用例）
pnpm build        # tsc -b 严格检查 + 生产构建
```

## 核心交互

| 操作 | 效果 |
|---|---|
| **作品切换器 / 作品管理菜单** | 多作品数据隔离：新建 / 重命名 / 删除（确认弹窗）/ 切换；导入 JSON 备份生成新作品 |
| **左键拖拽旋转 / 滚轮缩放 / 右键平移** | 轨道相机自由观察星图 |
| **点击节点** | 选中聚焦：节点放大 1.6×、一跳邻居径向弹性散开、其余节点原位冻结；取消选中全部弹回 |
| **拖拽节点松手** | 固定该节点（金色圆环标记），三维坐标写入 `Character.position` **持久化**——刷新后仍在 |
| **双击节点** | 解除固定，交还力导向布局 |
| **搜索框输入人名回车** | 相机飞行至该人物并选中 |
| **靶心按钮** | 全图适配视野 |
| **灯泡按钮** | 辉光（UnrealBloom）开关，默认关闭 |
| **标签 Segmented** | 全部标签 / 枢纽（重要人物）/ 隐藏；大图自动降级为枢纽 |
| **压力测试菜单** | 一键载入 100 / 300 / 1000 人合成星图（替换当前作品数据，需确认） |
| **导出菜单** | JSON 备份 / CSV 边表（Excel）/ GraphML（Gephi/yEd）/ Markdown 清单 / PNG 星图截图；文件名含作品名 |

## 目录结构

```
src/
├── types/          # 领域类型：character / relationship / work
├── graph/          # 三维图层：graphStyles（样式公式）/ buildGraphData（映射）/ selectionFocus（选中聚焦引擎）/ labelSprite（中文标签）/ graphHandle
├── components/     # GraphScene3D（WebGL 星图）/ CharacterPanel（档案侧栏）/ CharacterFormModal
├── embed/          # mountWRelation 嵌入 API（宿主集成契约，见 docs/embed-api.md）
├── store/          # zustand v3：多作品 CRUD / 级联删除 / 固定与解锁 / 作品管理 / persist(v1→v3 migrate)
├── utils/          # id 生成 / export（JSON·CSV·GraphML·Markdown·PNG + 备份导入校验）
├── mocks/          # 《山河剑影》演示数据 + 合成压力数据生成器（100/300/1000）
└── test/           # jsdom 垫片
```

## 数据说明

- **存储**：localStorage `w-relation-storage`，持久化多作品数据面（`works` + `activeWorkId`）；`version: 3`，v1/v2 旧数据自动迁移（裁剪废弃 AI 字段、二维坐标补 z=0、单作品扁平结构包装为作品）。
- **节点大小**：按参与关系数（度数）增长；**边粗细**：按强度 1-10；**边颜色**：按关系类型；**多边**：同对人物多条边自动错开曲率。
- **JSON 备份**：`schemaVersion: 3` 含 `workName`，导入生成新作品（不覆盖既有数据）；结构见 [docs/data-model.md](docs/data-model.md) §4。
- **嵌入集成**：宿主（AI 写小说工具）经 `mountWRelation` 推拉数据、订阅选中与数据变化，见 [docs/embed-api.md](docs/embed-api.md)。

## 验收清单（已逐项验证）

- [x] 三维渲染：星空背景 + 深空配色星图，轨道旋转 / 缩放 / 平移流畅
- [x] 选中聚焦：选中节点放大 1.6×、邻居散开 63~93u、非邻居 0u 冻结、取消选中弹回 0u 残差；fx 固定节点不参与散开；选中态跨拓扑变更保留
- [x] 拖拽节点 → 金环固定 → **刷新页面位置仍在** → 双击解锁（合成 pointer 事件 + DragControls 实测）
- [x] 点击节点 → 选中聚焦 + 档案侧栏打开；点空白清除
- [x] 搜索飞行定位（恒定屏幕尺寸中文标签，远近皆清晰）
- [x] 标签模式三态：全部 / 枢纽（度数≥3 名单精确吻合）/ 隐藏；大图自动降级（100 人实测触发）
- [x] 多作品管理：新建（空状态卡片）/ 重命名 / 删除（确认弹窗含影响范围）/ 单作品禁用删除 / 双向切换数据隔离 / 导入 JSON 备份（非法备份正确报错）
- [x] 导出：JSON / CSV（BOM+转义）/ GraphML（Gephi 可导入）/ Markdown / PNG 截图
- [x] 压力测试 100 / 300 / 1000 人载入渲染（store 与图节点/边数一致）
- [x] 嵌入 API 冒烟：mountWRelation 挂载 / initialData / getWorkInfo / getData 深拷贝 / 选中与数据订阅 / 级联删除 / setData / exportJSON / destroy
- [x] v1 → v2 → v3 数据迁移（单测覆盖 + 文档同步）
- [x] StrictMode 下单实例、事件不重复触发，控制台零报错零警告（antd 静态方法警告已通过 `App.useApp()` 修复）
- [x] `pnpm test` 44 用例全绿；`pnpm build` 零错误

## 已知限制

- 单机 localStorage 存储（无用户系统/云同步）
- 生产构建单 chunk 约 2.4MB（three.js + antd，gzip 710KB），本地工具场景不拆包
- 1000 人档位为合成数据极限演示；中文人名随机生成，可能出现同名（已加序号后缀兜底）
