import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { chromium } from 'playwright';
import { PROXY } from '../config';

const MAX_TEXT = 12000;

// 浏览器通道：本地默认用系统 Chrome；容器里设空串改用 Playwright 自带的 Chromium
// （Google Chrome 没有 Linux arm64 版，用 chromium 才能跨架构部署）。
const CHANNEL = process.env.CLAW_BROWSER_CHANNEL ?? 'chrome';

export const renderPageTool = createTool({
  id: 'render_page',
  description:
    'Render a web page in a real headless browser and return its visible text, meta description, and design tokens (background/text/link colors, font). ' +
    'Use this for client-rendered pages (React/Next.js/v0.app) where web_fetch returns an empty shell. ' +
    'The returned text includes design keywords, tags, and descriptions that a plain HTTP fetch cannot see.',
  inputSchema: z.object({
    url: z.string().url().describe('The page URL to render'),
    waitMs: z.number().int().min(0).max(15000).optional().describe('Extra wait in ms after load for late rendering. Default 3000.'),
  }),
  execute: async ({ url, waitMs }) => {
    const browser = await chromium.launch({
      headless: true,
      ...(CHANNEL ? { channel: CHANNEL } : {}),
      ...(PROXY ? { proxy: { server: PROXY } } : {}),
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(waitMs ?? 3000);

      const data = await page.evaluate((maxText) => {
        const meta = (name: string) =>
          document.querySelector('meta[name="' + name + '"]')?.getAttribute('content') ||
          document.querySelector('meta[property="' + name + '"]')?.getAttribute('content') ||
          '';
        const cs = (sel: string) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el) : null;
        };
        const body = cs('body');
        const h1 = cs('h1');
        const a = document.querySelector('a');
        return {
          title: document.title,
          description: meta('description') || meta('og:description'),
          text: (document.body?.innerText || '').slice(0, maxText),
          designTokens: {
            background: body?.backgroundColor || '',
            textColor: body?.color || '',
            fontFamily: body?.fontFamily || '',
            headingColor: h1?.color || '',
            linkColor: a ? getComputedStyle(a).color : '',
          },
        };
      }, MAX_TEXT);

      return {
        url: page.url(),
        title: data.title,
        description: data.description,
        text: data.text,
        designTokens: data.designTokens,
        textLength: data.text.length,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    } finally {
      await browser.close().catch(() => {});
    }
  },
});
