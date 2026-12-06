import { describe, expect, it } from 'vitest';
import { createId } from './id';

describe('createId', () => {
  it('应包含指定前缀', () => {
    expect(createId('char')).toMatch(/^char-/);
    expect(createId('rel')).toMatch(/^rel-/);
  });

  it('连续生成 1000 个 ID 均唯一', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      ids.add(createId('x'));
    }
    expect(ids.size).toBe(1000);
  });

  it('不同调用产生不同 ID（同毫秒内也不冲突）', () => {
    const a = createId('t');
    const b = createId('t');
    expect(a).not.toBe(b);
  });
});
