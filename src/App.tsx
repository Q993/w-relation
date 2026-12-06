/**
 * App —— 应用骨架（深空主题）。
 * 布局：玻璃质感顶栏（作品切换/作品管理 / 压力测试 / 导出 / 新建人物）
 * + 三维人物星图 + 人物侧栏。
 * 首次访问（活跃作品为空）自动载入演示数据。
 */
import {
  CodeOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileMarkdownOutlined,
  FileAddOutlined,
  MoreOutlined,
  PlusOutlined,
  ProjectOutlined,
} from '@ant-design/icons';
import {
  App as AntdApp,
  Button,
  Dropdown,
  Empty,
  Input,
  Modal,
  Select,
  Space,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { CharacterFormModal } from './components/CharacterFormModal';
import { CharacterPanel } from './components/CharacterPanel';
import { GraphScene3D } from './components/GraphScene3D';
import { generateSyntheticData } from './mocks/synthetic';
import { DEFAULT_WORK_NAME, useNovelStore, useActiveCharacters, useActiveWork } from './store/useNovelStore';
import { exportGraphPNG, exportRelations, importJsonBackup } from './utils/export';
import type { Character } from './types/character';

/** 压力测试档位。 */
const STRESS_LEVELS = [100, 300, 1000];

/** App 属性：chrome=false 时以"无顶栏"模式渲染（嵌入宿主容器用，见 src/embed）。 */
interface AppProps {
  chrome?: boolean;
}

export default function App({ chrome = true }: AppProps = {}): JSX.Element {
  const { message, modal } = AntdApp.useApp();
  const seedDemoData = useNovelStore((s) => s.seedDemoData);
  const works = useNovelStore((s) => s.works);
  const activeWork = useActiveWork();
  const characterCount = useActiveCharacters().length;
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Character | null>(null);
  /** 作品名弹窗：null 关闭；'create' | 'rename' 决定提交行为。 */
  const [workPrompt, setWorkPrompt] = useState<'create' | 'rename' | null>(null);
  const [workNameInput, setWorkNameInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    seedDemoData();
  }, [seedDemoData]);

  const openCreate = (): void => {
    setEditing(null);
    setModalOpen(true);
  };

  const loadStress = (count: number): void => {
    modal.confirm({
      title: `载入 ${count} 人物压力测试数据？`,
      content: `将整体替换作品「${activeWork.name}」的人物与关系数据，该操作不可撤销。`,
      okText: '替换载入',
      cancelText: '取消',
      onOk: () => {
        useNovelStore.getState().importData(generateSyntheticData(count));
        message.success(`已载入 ${count} 人物合成星图`);
      },
    });
  };

  const handleExportPNG = async (): Promise<void> => {
    const filename = await exportGraphPNG(activeWork.name);
    if (filename) {
      message.success(`已导出星图截图：${filename}`);
    } else {
      message.warning('三维图尚未就绪，无法截图');
    }
  };

  const exportMenu = {
    items: [
      { key: 'json', icon: <CodeOutlined />, label: 'JSON 全量备份' },
      { key: 'csv', icon: <FileExcelOutlined />, label: 'CSV 关系边表（Excel）' },
      { key: 'graphml', icon: <ProjectOutlined />, label: 'GraphML（Gephi/yEd）' },
      { key: 'markdown', icon: <FileMarkdownOutlined />, label: 'Markdown 关系清单' },
      { type: 'divider' as const },
      { key: 'png', icon: <FileImageOutlined />, label: 'PNG 星图截图（当前视角）' },
    ],
    onClick: ({ key }: { key: string }) => {
      const active = activeWork;
      if (key === 'png') {
        void handleExportPNG();
        return;
      }
      if (active.characters.length === 0 && active.relationships.length === 0) {
        message.warning('暂无数据可导出');
        return;
      }
      const filename = exportRelations(key as 'json' | 'csv' | 'graphml' | 'markdown', {
        characters: active.characters,
        relationships: active.relationships,
        workName: active.name,
      });
      message.success(`已导出：${filename}`);
    },
  };

  const openWorkPrompt = (mode: 'create' | 'rename'): void => {
    setWorkNameInput(mode === 'rename' ? activeWork.name : '');
    setWorkPrompt(mode);
  };

  const submitWorkPrompt = (): void => {
    const store = useNovelStore.getState();
    if (workPrompt === 'create') {
      const work = store.addWork(workNameInput);
      message.success(`已创建作品「${work.name}」`);
    } else if (workPrompt === 'rename') {
      store.renameWork(activeWork.id, workNameInput);
      message.success('已重命名作品');
    }
    setWorkPrompt(null);
  };

  const confirmRemoveWork = (): void => {
    modal.confirm({
      title: `删除作品「${activeWork.name}」？`,
      content: `将删除该作品的 ${activeWork.characters.length} 位人物与 ${activeWork.relationships.length} 条关系，该操作不可撤销。`,
      okText: '删除作品',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => {
        useNovelStore.getState().removeWork(activeWork.id);
        message.success('作品已删除');
      },
    });
  };

  const handleImportFile = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const result = importJsonBackup(text);
      const work = useNovelStore.getState().createWorkWithData(result.workName, result.data);
      message.success(
        `已导入作品「${work.name}」：${result.data.characters.length} 位人物 · ${result.data.relationships.length} 条关系`,
      );
    } catch (error) {
      message.error(
        `导入失败：${error instanceof Error ? error.message : '文件不是有效的 w-relation 备份'}`,
      );
    }
  };

  const workMenu = {
    items: [
      { key: 'create', icon: <PlusOutlined />, label: '新建作品' },
      { key: 'rename', icon: <FileAddOutlined />, label: '重命名当前作品' },
      {
        key: 'remove',
        icon: <FileAddOutlined />,
        label: '删除当前作品',
        disabled: works.length <= 1,
        danger: true,
      },
      { type: 'divider' as const },
      { key: 'import', icon: <DownloadOutlined />, label: '导入 JSON 备份（生成新作品）' },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'create' || key === 'rename') {
        openWorkPrompt(key);
      } else if (key === 'remove') {
        confirmRemoveWork();
      } else if (key === 'import') {
        fileInputRef.current?.click();
      }
    },
  };

  const stressMenu = {
    items: STRESS_LEVELS.map((count) => ({ key: String(count), label: `${count} 人物合成星图` })),
    onClick: ({ key }: { key: string }) => loadStress(Number(key)),
  };

  return (
    <div className={`app-shell${chrome ? '' : ' embedded'}`}>
      {chrome && (
        <header className="app-header glass">
        <div className="brand">
          <span className="brand-glyph" aria-hidden />
          <div>
            <Typography.Title level={4} className="brand-title">
              人物关系星图
            </Typography.Title>
            <Typography.Text className="brand-sub" type="secondary">
              小说人物关系构建工具
            </Typography.Text>
          </div>
        </div>
        <Select
          className="work-switcher"
          size="small"
          value={activeWork.id}
          onChange={(id) => useNovelStore.getState().switchWork(id)}
          options={works.map((w) => ({ value: w.id, label: w.name }))}
          popupMatchSelectWidth={false}
          title="切换作品"
        />
        <Dropdown menu={workMenu} trigger={['click']}>
          <Button size="small" icon={<MoreOutlined />} title="作品管理">
            作品
          </Button>
        </Dropdown>
        <span className="header-spacer" />
        <Space size={8}>
          <Dropdown menu={stressMenu} trigger={['click']}>
            <Button icon={<ExperimentOutlined />}>压力测试</Button>
          </Dropdown>
          <Dropdown menu={exportMenu} trigger={['click']}>
            <Button icon={<DownloadOutlined />}>导出</Button>
          </Dropdown>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建人物
          </Button>
        </Space>
      </header>
      )}
      <main className="app-main">
        <GraphScene3D />
        {characterCount === 0 && (
          <div className="empty-stage">
            <div className="glass empty-card">
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <>
                    <Typography.Title level={4} style={{ marginTop: 8 }}>
                      构建「{activeWork.name}」的人物宇宙
                    </Typography.Title>
                    <Typography.Text type="secondary">
                      录入人物与关系，在三维星图中纵览整个故事
                    </Typography.Text>
                  </>
                }
              />
              <Space style={{ marginTop: 20 }}>
                <Button type="primary" onClick={openCreate}>
                  新建人物
                </Button>
                <Button onClick={() => useNovelStore.getState().seedDemoData()}>
                  载入示例数据
                </Button>
                <Button onClick={() => loadStress(300)}>压力测试（300）</Button>
              </Space>
            </div>
          </div>
        )}
      </main>
      <CharacterPanel />
      <CharacterFormModal open={modalOpen} initial={editing} onClose={() => setModalOpen(false)} />
      <Modal
        open={workPrompt !== null}
        title={workPrompt === 'create' ? '新建作品' : '重命名作品'}
        okText={workPrompt === 'create' ? '创建' : '保存'}
        cancelText="取消"
        onOk={submitWorkPrompt}
        onCancel={() => setWorkPrompt(null)}
        destroyOnHidden
      >
        <Input
          value={workNameInput}
          placeholder={`作品名（默认「${DEFAULT_WORK_NAME}」）`}
          maxLength={40}
          onChange={(e) => setWorkNameInput(e.target.value)}
          onPressEnter={submitWorkPrompt}
        />
      </Modal>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleImportFile(file);
          }
          e.target.value = '';
        }}
      />
    </div>
  );
}
