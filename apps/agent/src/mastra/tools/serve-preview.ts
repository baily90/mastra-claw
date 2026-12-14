import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { WORKSPACE_DIR } from '../config';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

type PreviewServer = { server: Server; port: number; directory: string };

let current: PreviewServer | null = null;

function startServer(directory: string, preferredPort?: number): Promise<PreviewServer> {
  const base = resolve(directory);

  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      let filePath = normalize(join(base, pathname));

      if (filePath !== base && !filePath.startsWith(base + sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const s = await stat(filePath).catch(() => null);
      if (s?.isDirectory()) {
        filePath = join(filePath, 'index.html');
      }

      const data = await readFile(filePath);
      const ext = extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });

  return new Promise((resolveStart, rejectStart) => {
    server.once('error', rejectStart);
    server.listen(preferredPort ?? 0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : (preferredPort ?? 0);
      resolveStart({ server, port, directory: base });
    });
  });
}

export const servePreviewTool = createTool({
  id: 'serve_preview',
  description:
    'Serve a local directory over HTTP so generated web pages can be previewed in a browser. ' +
    "Use action 'start' to serve a directory and get a URL, or action 'stop' to shut the preview server down.",
  inputSchema: z.object({
    action: z.enum(['start', 'stop']).optional(),
    directory: z.string().optional().describe('Directory to serve. Absolute path, or relative to the workspace. Defaults to the workspace.'),
    port: z.number().int().min(1024).max(65535).optional().describe('Preferred port. Omit to auto-pick.'),
  }),
  execute: async ({ action, directory, port }) => {
    if (action === 'stop') {
      if (current) {
        current.server.close();
        current = null;
        return { status: 'stopped' };
      }
      return { status: 'not running' };
    }

    const dir = directory
      ? (directory.startsWith('/') ? resolve(directory) : resolve(join(WORKSPACE_DIR, directory)))
      : WORKSPACE_DIR;

    if (current) {
      current.server.close();
      current = null;
    }

    const preview = await startServer(dir, port);
    current = preview;
    return {
      status: 'running',
      url: 'http://localhost:' + preview.port,
      directory: preview.directory,
      port: preview.port,
    };
  },
});
