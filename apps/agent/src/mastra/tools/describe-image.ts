import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, rmSync } from 'node:fs';
import { Client } from 'minio';

const minio = new Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: Number(process.env.MINIO_PORT || 9002),
  useSSL: false,
  accessKey: process.env.MINIO_ACCESS_KEY || 'mastra',
  secretKey: process.env.MINIO_SECRET_KEY || 'mastra-secret',
});
const BUCKET = process.env.MINIO_BUCKET || 'mastra-files';

export const describeImageTool = createTool({
  id: 'describe_image',
  description:
    '分析图片内容：输入图片的 object key，返回详细的视觉描述（人物外貌、场景、物体、文字等）。当用户上传图片并要求看图/分析内容时使用。',
  inputSchema: z.object({
    key: z.string().describe('图片的 object key（消息里 KEY: 后面的值）'),
  }),
  execute: async ({ key }) => {
    try {
      // 私有 bucket：用 MinIO SDK 生成 presigned URL（24h）再拉图
      const url = await minio.presignedGetObject(BUCKET, key, 60 * 60);
      const res = await fetch(url);
      if (!res.ok) return { error: '无法下载图片: HTTP ' + res.status };
      let buffer = Buffer.from(await res.arrayBuffer());
      // 缩到 800px 减少视觉模型处理量（macOS sips；Linux 换 sharp）
      try {
        const tmpIn = '/tmp/vis-' + Date.now() + '.img';
        const tmpOut = '/tmp/vis-' + Date.now() + '-s.jpg';
        writeFileSync(tmpIn, buffer);
        execFileSync('sips', ['-Z', '800', '-s', 'format', 'jpeg', tmpIn, '--out', tmpOut], { timeout: 30000 });
        buffer = readFileSync(tmpOut);
        rmSync(tmpIn, { force: true });
        rmSync(tmpOut, { force: true });
      } catch {
        // 缩放失败用原图
      }
      const base64 = buffer.toString('base64');
      const vres = await fetch('https://api.siliconflow.cn/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + (process.env.SILICONFLOW_API_KEY || ''),
        },
        body: JSON.stringify({
          model: 'Qwen/Qwen3-VL-8B-Instruct',
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64 } },
                { type: 'text', text: '请详细描述这张图片：人物外貌（性别、年龄感、发型发色、五官、表情、服饰、姿态）、场景环境、物体，以及图中出现的所有文字。尽量具体。' },
              ],
            },
          ],
          max_tokens: 1500,
        }),
        signal: AbortSignal.timeout(120000),
      });
      const data: any = await vres.json();
      return { description: data?.choices?.[0]?.message?.content || '[无法识别图片]' };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  },
});
