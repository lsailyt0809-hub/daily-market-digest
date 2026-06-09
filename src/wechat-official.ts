/**
 * 微信公众号 API 推送模块
 *
 * 使用微信公众号的"草稿箱"和"发布"能力 API 实现自动推文。
 * 参考文档：https://developers.weixin.qq.com/doc/offiaccount/Draft_Management/Add_draft.html
 *
 * 前置条件：
 * 1. 拥有一个微信公众号（订阅号/服务号均可）
 * 2. 公众号已通过微信认证（个人订阅号需认证后才能使用 API）
 * 3. 在公众号后台「开发-基本配置」中获取 AppID 和 AppSecret
 * 4. 在公众号后台「设置与开发-IP白名单」中添加服务器 IP
 */

const WECHAT_API_BASE = 'https://api.weixin.qq.com/cgi-bin';

// 内存中缓存的 access_token（有效期 7200 秒）
let cachedToken: { token: string; expiresAt: number } | null = null;

interface WeChatCredentials {
  appId: string;
  appSecret: string;
}

function getCredentials(): WeChatCredentials | null {
  const appId = process.env.WECHAT_APP_ID || '';
  const appSecret = process.env.WECHAT_APP_SECRET || '';
  if (!appId || !appSecret) return null;
  return { appId, appSecret };
}

/**
 * 获取 access_token（自动缓存，2小时有效期）
 */
async function getAccessToken(): Promise<string | null> {
  const creds = getCredentials();
  if (!creds) return null;

  // 检查缓存是否有效（提前 5 分钟过期以确保安全）
  if (cachedToken && Date.now() < cachedToken.expiresAt - 5 * 60 * 1000) {
    return cachedToken.token;
  }

  const url = `${WECHAT_API_BASE}/token?grant_type=client_credential&appid=${creds.appId}&secret=${creds.appSecret}`;
  const res = await fetch(url);
  const data = await res.json() as any;

  if (data.errcode) {
    console.error('WeChat access_token failed:', data.errmsg);
    return null;
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return data.access_token;
}

/**
 * 将 Markdown 日报内容转换为微信公众号图文消息的 HTML 格式
 */
function digestToWeChatHtml(digest: string): string {
  const lines = digest.split('\n');
  const htmlParts: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      htmlParts.push('<p style="margin: 0.5em 0;">&nbsp;</p>');
      continue;
    }

    // 一级标题 # 标题
    if (/^#\s+(.+)/.test(trimmed)) {
      const title = trimmed.replace(/^#+\s*/, '');
      htmlParts.push(
        `<p style="font-size: 18px; font-weight: bold; color: #333; margin: 1em 0 0.5em;">${escapeHtml(title)}</p>`
      );
      continue;
    }

    // 二级标题 ## 标题
    if (/^##\s+(.+)/.test(trimmed)) {
      const title = trimmed.replace(/^#+\s*/, '');
      htmlParts.push(
        `<p style="font-size: 16px; font-weight: bold; color: #555; margin: 0.8em 0 0.3em;">${escapeHtml(title)}</p>`
      );
      continue;
    }

    // 分隔线 ---
    if (/^---+\s*$/.test(trimmed)) {
      htmlParts.push('<hr style="border: none; border-top: 1px solid #ddd; margin: 1em 0;" />');
      continue;
    }

    // 分隔线 —— ✦ ——
    if (/^——\s*✦\s*——$/.test(trimmed)) {
      htmlParts.push('<hr style="border: none; border-top: 1px solid #ddd; margin: 1em 0;" />');
      continue;
    }

    // 引用 > 内容
    if (/^>\s*(.*)/.test(trimmed)) {
      const content = trimmed.replace(/^>\s*/, '');
      htmlParts.push(
        `<blockquote style="margin: 0.5em 0; padding: 0.5em 1em; border-left: 3px solid #07c160; background: #f6f6f6; color: #666;">${escapeHtml(content)}</blockquote>`
      );
      continue;
    }

    // 普通段落（处理行内加粗 **text**）
    const processedLine = processInline(trimmed);
    htmlParts.push(`<p style="margin: 0.3em 0; line-height: 1.8;">${processedLine}</p>`);
  }

  // 添加页脚
  const now = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
  htmlParts.push(
    '<hr style="border: none; border-top: 1px solid #ddd; margin: 1.5em 0 0.5em;" />',
    `<p style="color: #999; font-size: 13px;">📝 本文由 AI 自动生成，仅供参考，不构成投资建议。</p>`,
    `<p style="color: #999; font-size: 13px;">发布时间：${escapeHtml(now)}</p>`
  );

  return htmlParts.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function processInline(text: string): string {
  // 处理 **bold** 语法
  return text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/**
 * 获取当天日期的中文字符串，用于文章标题
 */
function getTodayTitle(): string {
  const now = new Date();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${weekdays[now.getDay()]}`;
}

/**
 * 通过微信公众号 API 发布日报
 *
 * 流程:
 * 1. 获取 access_token
 * 2. 创建草稿（将日报内容转为 HTML 格式）
 * 3. 发布草稿
 *
 * @returns 发布成功返回 media_id，失败返回 null
 */
export async function publishToWeChatOfficial(digest: string): Promise<string | null> {
  const token = await getAccessToken();
  if (!token) {
    console.warn('WeChat publish skipped: access_token not available (check WECHAT_APP_ID / WECHAT_APP_SECRET)');
    return null;
  }

  // === 步骤 1: 创建草稿 ===
  const todayStr = getTodayTitle();
  const htmlContent = digestToWeChatHtml(digest);

  // 提取第一行作为标题
  const firstLine = digest.split('\n')[0]?.replace(/^#+\s*/, '') || '今日资本市场日报';
  const title = `${firstLine} | ${todayStr}`.substring(0, 64);

  const draftBody = {
    articles: [
      {
        title,
        content: htmlContent,
        need_open_comment: 1,
        only_fans_can_comment: 0,
      },
    ],
  };

  try {
    // 创建草稿
    const draftRes = await fetch(`${WECHAT_API_BASE}/draft/add?access_token=${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draftBody),
    });
    const draftData = await draftRes.json() as any;

    if (draftData.errcode) {
      console.error('WeChat draft add failed:', draftData.errmsg);
      return null;
    }

    const mediaId = draftData.media_id as string;
    console.log(`WeChat draft created: ${mediaId}`);

    // === 步骤 2: 发布草稿 ===
    const publishRes = await fetch(`${WECHAT_API_BASE}/draft/publish?access_token=${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_id: mediaId }),
    });
    const publishData = await publishRes.json() as any;

    if (publishData.errcode) {
      console.error('WeChat publish failed:', publishData.errmsg);
      return null;
    }

    console.log(`WeChat publish request sent! publish_id: ${publishData.publish_id}`);
    return mediaId;
  } catch (error) {
    console.error('WeChat API error:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

/**
 * 获取发布结果（可选，用于确认发布成功）
 */
export async function getPublishResult(publishId: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;

  try {
    const res = await fetch(`${WECHAT_API_BASE}/draft/get?access_token=${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publish_id: publishId }),
    });
    const data = await res.json() as any;
    console.log('Publish result:', JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('Failed to get publish result:', error);
  }
}
