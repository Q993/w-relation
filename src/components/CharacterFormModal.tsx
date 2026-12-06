/**
 * CharacterFormModal —— 新建/编辑人物的表单弹窗（antd Form）。
 * 字段与必填规则与 docs/data-model.md 数据字典一致。
 */
import { App, Form, Input, InputNumber, Modal, Select } from 'antd';
import type { CharacterDraft } from '../types/character';
import { GENDER_LABEL, ROLE_LABEL } from '../graph/graphStyles';
import type { Character, CharacterGender, CharacterRole } from '../types/character';
import { useNovelStore } from '../store/useNovelStore';

/** 组件属性。 */
interface CharacterFormModalProps {
  /** 是否可见。 */
  open: boolean;
  /** 编辑目标（null 表示新建）。 */
  initial: Character | null;
  /** 关闭回调（保存成功后也会调用）。 */
  onClose: () => void;
}

/** 表单值形状（与 CharacterDraft 对齐，数组字段可为 undefined）。 */
interface CharacterFormValues {
  name: string;
  aliases?: string[];
  role: CharacterRole;
  age?: number;
  gender?: CharacterGender;
  identity: string;
  personality: string[];
  expression: string;
  appearance?: string;
  background?: string;
  tags?: string[];
}

export function CharacterFormModal({ open, initial, onClose }: CharacterFormModalProps): JSX.Element {
  const { message } = App.useApp();
  const [form] = Form.useForm<CharacterFormValues>();

  const handleFinish = (values: CharacterFormValues): void => {
    const store = useNovelStore.getState();
    const draft: CharacterDraft = {
      name: values.name,
      role: values.role,
      identity: values.identity,
      personality: values.personality ?? [],
      expression: values.expression,
      aliases: values.aliases?.length ? values.aliases : undefined,
      age: values.age,
      gender: values.gender,
      appearance: values.appearance,
      background: values.background,
      tags: values.tags?.length ? values.tags : undefined,
    };
    if (initial) {
      store.updateCharacter(initial.id, draft);
      message.success(`已更新人物「${draft.name}」`);
    } else {
      const created = store.addCharacter(draft);
      message.success(`已创建人物「${created.name}」`);
    }
    onClose();
  };

  return (
    <Modal
      title={initial ? '编辑人物' : '新建人物'}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={initial ? '保存' : '创建'}
      cancelText="取消"
      width={560}
      destroyOnHidden
      forceRender
      maskClosable={false}
    >
      <Form<CharacterFormValues>
        form={form}
        layout="vertical"
        // 借助 destroyOnHidden：每次打开都重新挂载表单，initialValues 天然生效，
        // 规避 antd Modal 中 setFieldsValue 时序问题。
        initialValues={(initial as unknown as CharacterFormValues) ?? {}}
        onFinish={handleFinish}
        style={{ maxHeight: '62vh', overflowY: 'auto', paddingRight: 8 }}
      >
        <Form.Item
          name="name"
          label="姓名"
          rules={[{ required: true, message: '请输入人物姓名' }]}
        >
          <Input placeholder="如：沈青澜" />
        </Form.Item>
        <Form.Item name="aliases" label="别名（可选）">
          <Select mode="tags" placeholder="回车添加，如：澜儿" open={false} suffixIcon={null} />
        </Form.Item>
        <Form.Item
          name="role"
          label="定位"
          rules={[{ required: true, message: '请选择人物定位' }]}
        >
          <Select<CharacterRole>
            placeholder="主角 / 反派 / 配角 / 龙套"
            options={(Object.keys(ROLE_LABEL) as CharacterRole[]).map((role) => ({
              value: role,
              label: ROLE_LABEL[role],
            }))}
          />
        </Form.Item>
        <div style={{ display: 'flex', gap: 16 }}>
          <Form.Item name="age" label="年龄（可选）" style={{ flex: 1 }}>
            <InputNumber min={0} max={999} style={{ width: '100%' }} placeholder="如：22" />
          </Form.Item>
          <Form.Item name="gender" label="性别（可选）" style={{ flex: 1 }}>
            <Select<CharacterGender>
              allowClear
              placeholder="未知"
              options={(Object.keys(GENDER_LABEL) as CharacterGender[]).map((g) => ({
                value: g,
                label: GENDER_LABEL[g],
              }))}
            />
          </Form.Item>
        </div>
        <Form.Item
          name="identity"
          label="身份"
          rules={[{ required: true, message: '请输入身份/职业' }]}
        >
          <Input placeholder="如：青云门外门弟子" />
        </Form.Item>
        <Form.Item
          name="personality"
          label="性格特征"
          rules={[
            {
              validator: (_, value: string[] | undefined) =>
                value && value.length > 0
                  ? Promise.resolve()
                  : Promise.reject(new Error('请至少填写一项性格特征')),
            },
          ]}
        >
          <Select mode="tags" placeholder="回车添加，如：坚韧、机敏" open={false} suffixIcon={null} />
        </Form.Item>
        <Form.Item
          name="expression"
          label="神态描写"
          rules={[{ required: true, message: '请输入神态描写' }]}
        >
          <Input.TextArea rows={2} placeholder="标志性表情与体态，如：遇敌时瞳孔微缩" />
        </Form.Item>
        <Form.Item name="appearance" label="外貌描写（可选）">
          <Input.TextArea rows={2} placeholder="容貌、服饰、体型等" />
        </Form.Item>
        <Form.Item name="background" label="背景故事（可选）">
          <Input.TextArea rows={3} placeholder="出身、经历、秘密——有助于在星图中把握人物动机" />
        </Form.Item>
        <Form.Item name="tags" label="标签（可选）">
          <Select mode="tags" placeholder="回车添加，如：剑修、青云门" open={false} suffixIcon={null} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
