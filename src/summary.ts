import OpenAI from 'openai';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { collectNews, type NewsItem } from './news.js';
import { exportForWeChat } from './wechat.js';
import { publishToWeChatOfficial } from './wechat-official.js';

const providerApiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY;
const providerBaseUrl = process.env.OPENAI_BASE_URL || 'https://api.deepseek.com/v1';
const providerModel = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash';

const client = providerApiKey
  ? new OpenAI({
      apiKey: providerApiKey,
      baseURL: providerBaseUrl,
    })
  : null;

function buildNewsText(items: NewsItem[]): string {
  return items
    .slice(0, 30)
    .map((item, index) => `${index + 1}. ${item.title}（${item.source}）${item.link ? `\n   链接: ${item.link}` : ''}`)
    .join('\n');
}

function getDateStr(): string {
  const now = new Date();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${weekdays[now.getDay()]}`;
}

function fallbackSummary(items: NewsItem[]): string {
  const top = items.slice(0, 5);
  return [
    '# 今日资本市场日报',
    '',
    `**日期：${getDateStr()}**`,
    '',
    '---',
    '',
    '## 今日最重要5条新闻',
    ...top.map((item, index) => `${index + 1}. ${item.title}（${item.source}）`),
    '',
    '## A股影响分析',
    '短期关注科技、AI 与政策预期对指数的传导。若外部流动性和盈利预期向好，A 股可关注科技和消费链条的修复机会。',
    '',
    '## 恒生科技影响分析',
    '恒生科技板块在AI主题和海外流动性节奏下仍具弹性，但需警惕估值分化和高频情绪波动。',
    '',
    '## AI行业影响分析',
    'AI 产业链仍然是本轮主题主线，模型迭代、应用落地和算力供给将继续牵引关注。',
    '',
    '## 明日重点关注',
    '关注美联储和美股情绪、AI 产业链财报、政策面消息及外资流入节奏。',
    '',
    '说明：当前未配置有效的 DeepSeek/OpenAI API Key，因此本次为基础版摘要；部署后可自动切换为高质量 AI 生成版本。',
  ].join('\n');
}

export async function generateDigest(): Promise<string> {
  const items = await collectNews();

  if (items.length === 0) {
    return '暂无有效新闻数据。';
  }

  if (!client || !providerApiKey) {
    const digest = fallbackSummary(items);
    const outputDir = path.resolve(process.cwd(), 'outputs');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(path.join(outputDir, 'daily-digest.txt'), digest, 'utf8');
    await exportForWeChat(digest);
    await publishToWeChatOfficial(digest);
    return digest;
  }

  const todayStr = getDateStr();
  const prompt = `你是一位资深基金经理。请阅读以下资讯并输出一份今日资本市场日报（${todayStr}），控制在1500字以内。\n\n资讯列表：\n${buildNewsText(items)}\n\n输出格式：\n# 今日资本市场日报\n\n**日期：${todayStr}**\n\n---\n\n## 今日最重要5条新闻\n\n## A股影响分析\n\n## 恒生科技影响分析\n\n## AI行业影响分析\n\n## 明日重点关注\n\n请重点分析可能影响A股、恒生科技和AI行业的风险与机会，并给出下一步关注重点。`;

  try {
    const completion = await client.chat.completions.create({
      model: providerModel,
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content: '你是一位资深基金经理和财经分析师，请用简洁、专业、可执行的中文撰写市场日报。',
        },
        { role: 'user', content: prompt },
      ],
    });

    const digest = completion.choices[0]?.message?.content || fallbackSummary(items);

    const outputDir = path.resolve(process.cwd(), 'outputs');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(path.join(outputDir, 'daily-digest.txt'), digest, 'utf8');
    await exportForWeChat(digest);
    await publishToWeChatOfficial(digest);

    return digest;
  } catch (error) {
    console.warn('OpenAI generation failed, using fallback digest:', error instanceof Error ? error.message : String(error));
    const digest = fallbackSummary(items);
    const outputDir = path.resolve(process.cwd(), 'outputs');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(path.join(outputDir, 'daily-digest.txt'), digest, 'utf8');
    await exportForWeChat(digest);
    await publishToWeChatOfficial(digest);
    return digest;
  }
}
