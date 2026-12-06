/**
 * CharacterPanel —— 人物侧栏（antd Drawer，深空主题）。
 *
 * 职责（单一）：展示与编辑选中人物的档案、管理其关系（增删改查，大列表可搜索过滤）。
 * 所有数据读写均通过 useNovelStore。
 */
import {
  App,
  Button,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Slider,
  Space,
  Tag,
  Typography,
} from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useEffect, useMemo, useState } from 'react';
import {
  GENDER_LABEL,
  RELATION_TYPE_COLOR,
  RELATION_TYPE_LABEL,
  ROLE_COLOR,
  ROLE_LABEL,
} from '../graph/graphStyles';
import { useNovelStore, useActiveCharacters, useActiveRelationships } from '../store/useNovelStore';
import type { Character, CharacterGender, CharacterRole } from '../types/character';
import type {
  Relationship,
  RelationshipDirection,
  RelationshipDraft,
  RelationshipType,
} from '../types/relationship';

/** 方向符号。 */
const DIRECTION_TEXT: Record<RelationshipDirection, string> = {
  'one-way': '→ 单向',
  'two-way': '↔ 双向',
  none: '— 无向',
};

/** 关系表单值。 */
interface RelationshipFormValues {
  targetId: string;
  type: RelationshipType;
  label: string;
  strength: number;
  direction: RelationshipDirection;
  description?: string;
  evidence?: string;
}

/** 关系列表超过该数量时显示搜索框。 */
const SEARCH_THRESHOLD = 10;

export function CharacterPanel(): JSX.Element {
  const { message } = App.useApp();
  const characters = useActiveCharacters();
  const selectedCharacterId = useNovelStore((s) => s.selectedCharacterId);
  const character = useMemo(
    () => characters.find((c) => c.id === selectedCharacterId) ?? null,
    [characters, selectedCharacterId],
  );

  const nameOf = (id: string): string => characters.find((c) => c.id === id)?.name ?? '（未知人物）';

  return (
    <Drawer
      open={character !== null}
      onClose={() => useNovelStore.getState().selectCharacter(null)}
      width={480}
      destroyOnHidden
      title={
        character ? (
          <Space>
            <span>{character.name}</span>
            <Tag color={ROLE_COLOR[character.role]}>{ROLE_LABEL[character.role]}</Tag>
            {character.position && (
              <Tag color="gold" style={{ marginLeft: 4 }}>
                已固定
              </Tag>
            )}
          </Space>
        ) : (
          '人物档案'
        )
      }
      extra={
        character?.position ? (
          <Button
            size="small"
            onClick={() => {
              useNovelStore.getState().unpinCharacter(character.id);
              message.success('已解除固定，节点将重新参与布局');
            }}
          >
            解除固定
          </Button>
        ) : undefined
      }
    >
      {character && (
        <>
          <ProfileSection character={character} />
          <RelationshipSection character={character} nameOf={nameOf} />
        </>
      )}
    </Drawer>
  );
}

/** 档案编辑区。 */
function ProfileSection({ character }: { character: Character }): JSX.Element {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const open = useNovelStore((s) => s.selectedCharacterId !== null);

  useEffect(() => {
    // 仅在切换人物时重置表单，避免覆盖正在进行的输入。
    form.setFieldsValue(character);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, open]);

  return (
    <section>
      <Typography.Title level={5} style={{ marginTop: 4 }}>
        档案
      </Typography.Title>
      <Form
        form={form}
        layout="vertical"
        size="small"
        onFinish={(values) => {
          useNovelStore.getState().updateCharacter(character.id, values);
          message.success('档案已保存');
        }}
      >
        <div style={{ display: 'flex', gap: 12 }}>
          <Form.Item
            name="name"
            label="姓名"
            style={{ flex: 1 }}
            rules={[{ required: true, message: '姓名不能为空' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="role" label="定位" style={{ flex: 1 }}>
            <Select<CharacterRole>
              options={(Object.keys(ROLE_LABEL) as CharacterRole[]).map((r) => ({
                value: r,
                label: ROLE_LABEL[r],
              }))}
            />
          </Form.Item>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Form.Item name="identity" label="身份" style={{ flex: 2 }}>
            <Input />
          </Form.Item>
          <Form.Item name="age" label="年龄" style={{ flex: 1 }}>
            <InputNumber min={0} max={999} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="gender" label="性别" style={{ flex: 1 }}>
            <Select<CharacterGender>
              allowClear
              options={(Object.keys(GENDER_LABEL) as CharacterGender[]).map((g) => ({
                value: g,
                label: GENDER_LABEL[g],
              }))}
            />
          </Form.Item>
        </div>
        <Form.Item name="aliases" label="别名">
          <Select mode="tags" open={false} suffixIcon={null} placeholder="回车添加" />
        </Form.Item>
        <Form.Item name="personality" label="性格特征">
          <Select mode="tags" open={false} suffixIcon={null} placeholder="回车添加" />
        </Form.Item>
        <Form.Item name="expression" label="神态描写">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="appearance" label="外貌描写">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="background" label="背景故事">
          <Input.TextArea rows={3} />
        </Form.Item>
        <Form.Item name="tags" label="标签">
          <Select mode="tags" open={false} suffixIcon={null} placeholder="回车添加" />
        </Form.Item>
        <Space style={{ marginBottom: 16 }}>
          <Button type="primary" size="small" onClick={() => form.submit()}>
            保存档案
          </Button>
          <Popconfirm
            title="删除人物"
            description="将同时删除其全部关系，确认？"
            okText="删除"
            okButtonProps={{ danger: true }}
            cancelText="取消"
            onConfirm={() => useNovelStore.getState().removeCharacter(character.id)}
          >
            <Button danger size="small">
              删除人物
            </Button>
          </Popconfirm>
        </Space>
      </Form>
    </section>
  );
}

/** 关系管理区（大列表带搜索过滤）。 */
function RelationshipSection({
  character,
  nameOf,
}: {
  character: Character;
  nameOf: (id: string) => string;
}): JSX.Element {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Relationship | null>(null);
  const [keyword, setKeyword] = useState('');
  const relationships = useActiveRelationships();
  const mine = relationships.filter(
    (r) => r.sourceId === character.id || r.targetId === character.id,
  );
  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) {
      return mine;
    }
    return mine.filter(
      (r) =>
        r.label.toLowerCase().includes(kw) ||
        r.type.toLowerCase().includes(kw) ||
        nameOf(r.sourceId).toLowerCase().includes(kw) ||
        nameOf(r.targetId).toLowerCase().includes(kw),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, keyword]);

  return (
    <section>
      <Typography.Title level={5}>
        关系（{mine.length}）
        <Button
          size="small"
          type="link"
          style={{ marginLeft: 8 }}
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
        >
          + 新建关系
        </Button>
      </Typography.Title>
      {mine.length > SEARCH_THRESHOLD && (
        <Input
          size="small"
          allowClear
          placeholder="过滤关系（标签 / 人物 / 类型）"
          prefix={<SearchOutlined style={{ color: 'rgba(230,238,250,0.4)' }} />}
          style={{ marginBottom: 8 }}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      )}
      {mine.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无关系" />
      ) : (
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          {filtered.map((r) => {
            return (
              <div key={r.id} className="rel-row">
                <Tag color={RELATION_TYPE_COLOR[r.type]}>{RELATION_TYPE_LABEL[r.type]}</Tag>
                <span style={{ fontSize: 13 }}>
                  {r.sourceId === character.id ? '我' : nameOf(r.sourceId)}
                  {DIRECTION_TEXT[r.direction].slice(0, 1)}
                  {r.targetId === character.id ? '我' : nameOf(r.targetId)}
                </span>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {r.label} · {r.strength}/10
                </Typography.Text>
                <span style={{ flex: 1 }} />
                <Button
                  size="small"
                  type="text"
                  onClick={() => {
                    setEditing(r);
                    setModalOpen(true);
                  }}
                >
                  编辑
                </Button>
                <Popconfirm
                  title="删除该关系？"
                  okText="删除"
                  okButtonProps={{ danger: true }}
                  cancelText="取消"
                  onConfirm={() => useNovelStore.getState().removeRelationship(r.id)}
                >
                  <Button size="small" type="text" danger>
                    删除
                  </Button>
                </Popconfirm>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="无匹配关系" />
          )}
        </div>
      )}
      <RelationshipModal
        open={modalOpen}
        characterId={character.id}
        characters={useActiveCharacters()}
        editing={editing}
        onClose={() => setModalOpen(false)}
      />
    </section>
  );
}

/** 关系新建/编辑弹窗。 */
function RelationshipModal({
  open,
  characterId,
  characters,
  editing,
  onClose,
}: {
  open: boolean;
  characterId: string;
  characters: Character[];
  editing: Relationship | null;
  onClose: () => void;
}): JSX.Element {
  const { message } = App.useApp();
  const [form] = Form.useForm<RelationshipFormValues>();
  const others = characters.filter((c) => c.id !== characterId);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (editing) {
      form.setFieldsValue({
        targetId: editing.targetId === characterId ? editing.sourceId : editing.targetId,
        type: editing.type,
        label: editing.label,
        strength: editing.strength,
        direction: editing.direction,
        description: editing.description,
        evidence: editing.evidence,
      });
    } else {
      form.resetFields();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, characterId]);

  const handleFinish = (values: RelationshipFormValues): void => {
    const store = useNovelStore.getState();
    const draft: RelationshipDraft = {
      sourceId: characterId,
      targetId: values.targetId,
      type: values.type,
      label: values.label,
      strength: values.strength,
      direction: values.direction,
      description: values.description,
      evidence: values.evidence,
    };
    if (editing) {
      store.updateRelationship(editing.id, draft);
      message.success('关系已更新');
    } else {
      store.addRelationship(draft);
      message.success('关系已创建');
    }
    onClose();
  };

  return (
    <Modal
      title={editing ? '编辑关系' : '新建关系'}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={editing ? '保存' : '创建'}
      cancelText="取消"
      destroyOnHidden
      maskClosable={false}
    >
      <Form<RelationshipFormValues>
        form={form}
        layout="vertical"
        onFinish={handleFinish}
        initialValues={{ strength: 5, direction: 'two-way', type: 'friend' }}
      >
        <Form.Item
          name="targetId"
          label="对方人物"
          rules={[{ required: true, message: '请选择对方人物' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="选择另一位人物"
            options={others.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
        <div style={{ display: 'flex', gap: 12 }}>
          <Form.Item
            name="type"
            label="类型"
            style={{ flex: 1 }}
            rules={[{ required: true, message: '请选择类型' }]}
          >
            <Select<RelationshipType>
              options={(Object.keys(RELATION_TYPE_LABEL) as RelationshipType[]).map((t) => ({
                value: t,
                label: RELATION_TYPE_LABEL[t],
              }))}
            />
          </Form.Item>
          <Form.Item
            name="label"
            label="短标签"
            style={{ flex: 1 }}
            rules={[{ required: true, message: '请输入短标签，如：师徒' }]}
          >
            <Input placeholder="如：师徒" />
          </Form.Item>
        </div>
        <StrengthSlider form={form} />
        <Form.Item name="direction" label="方向">
          <Radio.Group
            options={[
              { value: 'one-way', label: '单向 →' },
              { value: 'two-way', label: '双向 ↔' },
              { value: 'none', label: '无向 —' },
            ]}
            optionType="button"
            buttonStyle="solid"
          />
        </Form.Item>
        <Form.Item name="description" label="描述（可选）">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="evidence" label="依据/出处（可选）">
          <Input.TextArea rows={2} placeholder="原著引文或设定出处" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** 强度滑块（标签实时显示当前值）。 */
function StrengthSlider({
  form,
}: {
  form: ReturnType<typeof Form.useForm<RelationshipFormValues>>[0];
}): JSX.Element {
  const strength = Form.useWatch('strength', form) ?? 5;
  return (
    <Form.Item name="strength" label={`强度：${strength}/10`}>
      <Slider min={1} max={10} step={1} marks={{ 1: '1', 5: '5', 10: '10' }} />
    </Form.Item>
  );
}
