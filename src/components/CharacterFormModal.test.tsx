/**
 * CharacterFormModal 渲染测试（jsdom + @testing-library/react）。
 * 验证 antd 表单在测试环境可用、新建/编辑标题切换与回填正确、取消回调接通。
 *
 * 注意：antd Modal 内容经 rc-motion 异步挂载，断言前需 flush（act + sleep）。
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterFormModal } from './CharacterFormModal';
import type { Character } from '../types/character';

const T = '2026-01-01T00:00:00.000Z';

const sample: Character = {
  id: 'char-1',
  name: '沈青澜',
  role: 'protagonist',
  identity: '青云门外门弟子',
  personality: ['坚韧'],
  expression: '眼神清亮',
  createdAt: T,
  updatedAt: T,
};

/** 等待 rc-motion 完成弹窗内容异步挂载。 */
async function flushModal(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 400));
}

describe('CharacterFormModal', () => {
  afterEach(() => {
    // vitest globals 关闭时 RTL 不会自动清理，必须显式卸载，避免弹窗跨用例残留。
    cleanup();
  });

  it('新建模式渲染标题与必填字段', async () => {
    render(<CharacterFormModal open initial={null} onClose={() => undefined} />);
    await flushModal();
    expect(screen.getByText('新建人物')).toBeTruthy();
    expect(screen.getByLabelText(/姓名/)).toBeTruthy();
    expect(screen.getByLabelText(/身份/)).toBeTruthy();
  });

  it('编辑模式渲染标题并回填姓名', async () => {
    render(<CharacterFormModal open initial={sample} onClose={() => undefined} />);
    await flushModal();
    expect(screen.getByText('编辑人物')).toBeTruthy();
    const nameInput = screen.getByLabelText(/姓名/) as HTMLInputElement;
    expect(nameInput.value).toBe('沈青澜');
  });

  it('点击取消按钮触发 onClose', async () => {
    const onClose = vi.fn();
    render(<CharacterFormModal open initial={null} onClose={onClose} />);
    // 用 footer 中的默认按钮定位"取消"（antd 对两字中文按钮自动插空格，
    // 可访问名不稳定；按结构定位最可靠）。
    const cancelBtn = await waitFor(() => {
      const btn = document.querySelector(
        '.ant-modal-footer .ant-btn-default',
      ) as HTMLButtonElement | null;
      if (!btn) {
        throw new Error('footer 取消按钮尚未挂载');
      }
      return btn;
    });
    fireEvent.click(cancelBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
