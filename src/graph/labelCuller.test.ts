/**
 * planLabelVisibility 纯函数测试：贪心占位的优先级、相交判定与确定性。
 */
import { describe, expect, it } from 'vitest';
import { planLabelVisibility, type LabelRectCandidate } from './labelCuller';

/** 构造候选矩形（默认无重叠：中心距远大于宽高）。 */
function rectOf(id: string, overrides?: Partial<LabelRectCandidate>): LabelRectCandidate {
  const index = Number(id.replace(/\D/g, '')) || 0;
  return {
    id,
    x: index * 500,
    y: index * 500,
    w: 100,
    h: 20,
    degree: 1,
    val: 1,
    ...overrides,
  };
}

describe('planLabelVisibility', () => {
  it('互不相交的候选全部保留', () => {
    const items = [rectOf('a1'), rectOf('b2'), rectOf('c3')];
    expect(planLabelVisibility(items)).toEqual(new Set(['a1', 'b2', 'c3']));
  });

  it('相交时高 degree 保留、低 degree 落选', () => {
    const items = [
      rectOf('low', { x: 0, y: 0, degree: 1 }),
      rectOf('high', { x: 10, y: 0, degree: 5 }),
    ];
    expect(planLabelVisibility(items)).toEqual(new Set(['high']));
  });

  it('degree 相同时 val 高者保留', () => {
    const items = [
      rectOf('small', { x: 0, y: 0, degree: 3, val: 2 }),
      rectOf('big', { x: 10, y: 0, degree: 3, val: 9 }),
    ];
    expect(planLabelVisibility(items)).toEqual(new Set(['big']));
  });

  it('selected 节点击败更高 degree 的普通节点', () => {
    const items = [
      rectOf('hub', { x: 0, y: 0, degree: 36 }),
      rectOf('picked', { x: 10, y: 0, degree: 1, selected: true }),
    ];
    expect(planLabelVisibility(items)).toEqual(new Set(['picked']));
  });

  it('贴边相邻（间距恰为 margin 及以上）不算重叠', () => {
    // 两矩形各宽 100，中心距 103 = (100+100)/2 + margin → 有 margin 间隙，不算相交。
    const items = [rectOf('a', { x: 0, y: 0, degree: 2 }), rectOf('b', { x: 103, y: 0, degree: 1 })];
    expect(planLabelVisibility(items)).toEqual(new Set(['a', 'b']));
  });

  it('链式遮挡沿优先级传播（占位阻塞后续落选）', () => {
    // high 与 mid 相互遮挡（high 胜），mid 挡住 low 的路径无关 —— low 与 high 不相交时应保留。
    const items = [
      rectOf('high', { x: 0, y: 0, degree: 9 }),
      rectOf('mid', { x: 5, y: 0, degree: 5 }),
      rectOf('far', { x: 600, y: 0, degree: 1 }),
    ];
    expect(planLabelVisibility(items)).toEqual(new Set(['high', 'far']));
  });

  it('空输入返回空集合', () => {
    expect(planLabelVisibility([])).toEqual(new Set());
  });

  it('结果确定性：同一输入乱序多次调用结果一致', () => {
    const items = [
      rectOf('a', { x: 0, y: 0, degree: 3, val: 4 }),
      rectOf('b', { x: 10, y: 0, degree: 3, val: 4 }),
      rectOf('c', { x: 20, y: 0, degree: 7, val: 1 }),
    ];
    const first = planLabelVisibility(items);
    for (let i = 0; i < 5; i += 1) {
      const shuffled = [...items].reverse();
      expect(planLabelVisibility(shuffled)).toEqual(first);
    }
  });
});
