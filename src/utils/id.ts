/**
 * 模块级自增计数器：与时间戳组合，保证同一毫秒内多次调用也不产生重复 ID。
 */
let counter = 0;

/**
 * 生成全局唯一的资源 ID。
 *
 * 格式：`{prefix}-{时间戳(base36)}-{自增序号(base36)}-{随机段(base36)}`，
 * 例如 `char-lx2k9f-3-a8c1de`。
 *
 * @param prefix 业务前缀，约定：人物 `char`、关系 `rel`、AI 建议 `sug`。
 * @returns 全项目唯一的 ID 字符串。
 */
export function createId(prefix: string): string {
  counter += 1;
  const timestamp = Date.now().toString(36);
  const seq = counter.toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${timestamp}-${seq}-${random}`;
}
