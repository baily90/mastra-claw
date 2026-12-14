import { createTool } from '@mastra/core/tools';
import { fetch, ProxyAgent } from 'undici';
import { z } from 'zod';
import { PROXY } from '../config';

const dispatcher = PROXY ? new ProxyAgent({ uri: PROXY }) : undefined;

export const fetchUrlTool = createTool({
  id: 'fetch_url',
  description:
    'Fetch a web page by URL and return its raw content (HTML/text). ' +
    'Routed through the local proxy, so it can reach sites that are DNS-polluted or blocked on a direct connection. ' +
    'Use this for server-rendered pages; use render_page for client-rendered pages.',
  inputSchema: z.object({
    url: z.string().url().describe('The page URL to fetch'),
  }),
  execute: async ({ url }) => {
    try {
      const res = await fetch(url, {
        ...(dispatcher ? { dispatcher } : {}),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        },
      });
      const text = await res.text();
      return {
        status: res.status,
        contentType: res.headers.get('content-type') || '',
        text: text.slice(0, 20000),
        textLength: text.length,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  },
});
