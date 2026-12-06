/**
 * 三维图运行时类型：领域派生字段 + 力模拟字段的三方组合，
 * 以及带领域泛型的 ForceGraph3D 构造器别名（官方 d.ts 未开放构造器泛型）。
 */
import ForceGraph3D from '3d-force-graph';
import type { ConfigOptions, ForceGraph3DInstance, LinkObject, NodeObject } from '3d-force-graph';
import type { GraphLink, GraphNode } from './buildGraphData';

/** 图节点：领域派生字段 + 力模拟运行时字段。 */
export type StarNode = GraphNode & NodeObject;
/** 图边：领域派生字段 + 力模拟运行时字段（source/target 摄取后解析为节点引用）。 */
export type StarLink = GraphLink & LinkObject;

/** 带领域泛型的 3d-force-graph 构造器。 */
export const TypedForceGraph3D = ForceGraph3D as unknown as new (
  element: HTMLElement,
  configOptions?: ConfigOptions,
) => ForceGraph3DInstance<StarNode, StarLink>;

/** 泛型化的图实例类型别名。 */
export type StarGraphInstance = ForceGraph3DInstance<StarNode, StarLink>;

/** d3 力对象的形状（three-forcegraph 返回 object，需断言后调用）。 */
export interface D3LinkForce {
  distance(value: number): unknown;
}
/** d3 斥力对象形状。 */
export interface D3ChargeForce {
  strength(value: number): unknown;
}
