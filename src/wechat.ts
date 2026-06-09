import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * 将 Markdown 格式的日报转换为更适配微信公众平台的格式。
 * 微信公众平台图文消息对 Markdown 支持有限，需要做以下处理：
 * - `---` 分隔线 → 保留但添加空行（微信编辑器可渲染）
 * - 纯文本化处理，减少不兼容符号
 * - 添加字数说明与编辑提示
 */
function formatForWeChat(digest: string): string {
  const lines = digest.split('\n');
  const charCount = digest.replace(/\s/g, '').length;

  const formatted = lines
    .map((line) => {
      // 加粗符号 **text** 在微信中兼容，保留
      // 分隔线 --- 在微信编辑器中可能不显示，转成空行+分隔符
      if (/^---+\s*$/.test(line)) {
        return '\n—— ✦ ——\n';
      }
      return line;
    })
    .join('\n');

  const footer = [
    '',
    '—— ✦ ——',
    '',
    `> 📝 **编辑提示**`,
    `> 本文共约 ${charCount} 字，由 AI 自动生成，仅供参考，不构成投资建议。`,
    `> 发布时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`,
    '',
    charCount > 18000
      ? '> ⚠️ **注意**：本文已接近微信单图文消息字数上限（约20000字），建议适当精简后再发布。'
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return formatted + '\n' + footer;
}

export async function exportForWeChat(digest: string): Promise<string> {
  const outputDir = path.resolve(process.cwd(), 'outputs');
  mkdirSync(outputDir, { recursive: true });
  const filePath = path.join(outputDir, 'wechat-ready.txt');

  const wechatContent = formatForWeChat(digest);

  writeFileSync(filePath, wechatContent, 'utf8');
  return filePath;
}
