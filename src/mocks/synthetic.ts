/**
 * 压力测试数据生成器：按人物规模合成自洽的"朝堂权谋"关系网，
 * 用于验证三维星图的大图性能（300 / 1000 人物档位）。
 * 生成采用优先连接（新人物倾向与已有枢纽建立关系），度数分布接近真实小说。
 */
import type { Character, CharacterRole } from '../types/character';
import type { Relationship, RelationshipDirection, RelationshipType } from '../types/relationship';
import { createId } from '../utils/id';

/** 姓氏池。 */
const SURNAMES = [
  '沈', '顾', '苏', '夜', '林', '叶', '玄', '唐', '莫', '秦',
  '陆', '谢', '萧', '裴', '崔', '卫', '霍', '燕', '闻', '祝',
  '温', '白', '江', '洛', '祁', '岑', '柳', '桓', '孟', '阮',
];

/** 名字池。 */
const GIVEN_NAMES = [
  '青澜', '长风', '晚晴', '无邪', '啸远', '红叶', '明子', '小衣', '清河', '惊鸿',
  '照雪', '知白', '扶摇', '听雨', '归尘', '折柳', '抱朴', '疏影', '闻笛', '鹤眠',
  '观澜', '见山', '枕剑', '拂衣', '枕流', '漱石', '渡桥', '横舟', '踏歌', '衔霜',
  '含光', '承影', '湛卢', '惊蛰', '白露', '霜降', '惊弦', '沉璧', '孤鸿', '落雁',
];

/** 身份池。 */
const IDENTITIES = [
  '枢密院参知', '六扇门捕头', '镇北侯世子', '翰林院修撰', '江湖药铺掌柜',
  '太史局星官', '边关斥候校尉', '商会少东家', '钦天监监正', '镖局总镖头',
  '太医署医令', '国子监生员', '漕运司押纲', '乐坊琴师', '锦衣卫千户',
];

/** 性格池。 */
const PERSONALITIES = ['谨慎', '果决', '多疑', '豪爽', '沉默寡言', '圆滑', '刚正', '狡黠', '重情', '孤傲'];

/** 神态池。 */
const EXPRESSIONS = [
  '眉峰微蹙时指尖会无意识敲击案几',
  '笑意不达眼底，惯于垂帘看人',
  '言语滴水不漏，目光却在丈量对方价值',
  '紧绷时下颌线绷得像拉满的弓弦',
  '惯于背手踱步，思虑时目光落在虚空某点',
  '闻惊讯时瞳孔骤缩，转瞬恢复如常',
];

/** 定位分布：10% 主角 / 15% 反派 / 35% 配角 / 40% 龙套。 */
const ROLE_WEIGHTS: Array<[CharacterRole, number]> = [
  ['protagonist', 0.1],
  ['antagonist', 0.15],
  ['supporting', 0.35],
  ['minor', 0.4],
];

/** 关系类型池（带出现权重）。 */
const TYPE_POOL: RelationshipType[] = [
  'family', 'friend', 'friend', 'lover', 'rival', 'rival', 'mentor', 'subordinate', 'subordinate', 'custom',
];

/** 关系短标签（按类型）。 */
const LABELS_BY_TYPE: Record<RelationshipType, string[]> = {
  family: ['叔侄', '兄妹', '姻亲', '表亲'],
  friend: ['同袍', '故交', '盟友', '同窗'],
  lover: ['暗生情愫', '青梅竹马', '联姻'],
  rival: ['政敌', '夺嫡之争', '旧怨', '倾轧'],
  mentor: ['座师', '举荐之恩', '授业'],
  subordinate: ['幕僚', '麾下', '依附', '结党'],
  custom: ['共谋', '互为眼线', '恩义两难', '利益交换'],
};

/** 方向分布：双向 50% / 单向 30% / 无向 20%。 */
function pickDirection(rand: () => number): RelationshipDirection {
  const roll = rand();
  if (roll < 0.5) {
    return 'two-way';
  }
  if (roll < 0.8) {
    return 'one-way';
  }
  return 'none';
}

/** 按权重挑一个角色定位。 */
function pickRole(rand: () => number): CharacterRole {
  const roll = rand();
  let acc = 0;
  for (const [role, weight] of ROLE_WEIGHTS) {
    acc += weight;
    if (roll < acc) {
      return role;
    }
  }
  return 'minor';
}

/**
 * 生成合成关系网。
 * @param count 人物数量（≥2）。
 * @returns 自洽的人物与关系列表（关系端点全部有效、无自环）。
 */
export function generateSyntheticData(
  count: number,
): { characters: Character[]; relationships: Relationship[] } {
  const n = Math.max(2, Math.min(count, 5000));
  // 确定性伪随机（mulberry32）：同一规模多次生成结果一致，便于回归对比。
  let seed = 20261206;
  const rand = (): number => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const now = new Date().toISOString();
  const usedNames = new Set<string>();
  const characters: Character[] = [];
  const relationships: Relationship[] = [];

  for (let i = 0; i < n; i += 1) {
    let name = '';
    let attempt = 0;
    do {
      name = `${SURNAMES[Math.floor(rand() * SURNAMES.length)]}${
        GIVEN_NAMES[Math.floor(rand() * GIVEN_NAMES.length)]
      }`;
      attempt += 1;
    } while (usedNames.has(name) && attempt < 40);
    usedNames.add(name);

    const personalities = new Set<string>();
    while (personalities.size < 2) {
      personalities.add(PERSONALITIES[Math.floor(rand() * PERSONALITIES.length)]);
    }

    characters.push({
      id: createId('char'),
      name: attempt >= 40 ? `${name}·${i + 1}` : name,
      role: pickRole(rand),
      identity: IDENTITIES[Math.floor(rand() * IDENTITIES.length)],
      personality: [...personalities],
      expression: EXPRESSIONS[Math.floor(rand() * EXPRESSIONS.length)],
      tags: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  // 优先连接：每个人物与 1~3 个更早的人物建立关系（保证连通 + 枢纽效应）。
  for (let i = 1; i < n; i += 1) {
    const edges = 1 + Math.floor(rand() * Math.min(3, i));
    const targets = new Set<number>();
    // 30% 概率优先连接到前 10 个人物（制造枢纽）。
    if (i > 8 && rand() < 0.3) {
      targets.add(Math.floor(rand() * 10));
    }
    let guard = 0;
    while (targets.size < edges && guard < 20) {
      targets.add(Math.floor(rand() * i));
      guard += 1;
    }
    for (const target of targets) {
      const type = TYPE_POOL[Math.floor(rand() * TYPE_POOL.length)];
      const labels = LABELS_BY_TYPE[type];
      relationships.push({
        id: createId('rel'),
        sourceId: characters[i].id,
        targetId: characters[target].id,
        type,
        label: labels[Math.floor(rand() * labels.length)],
        strength: 1 + Math.floor(rand() * 10),
        direction: pickDirection(rand),
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return { characters, relationships };
}
