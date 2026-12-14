import { Injectable, OnModuleInit } from '@nestjs/common';
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from 'minio';

@Injectable()
export class FilesService implements OnModuleInit {
  private minio: Client;
  // 生成给浏览器用的 URL 时走公网客户端（HTTPS 反代），上传/建桶仍走内网客户端
  private presignClient: Client;
  private bucket: string;

  constructor() {
    const accessKey = process.env.MINIO_ACCESS_KEY || 'mastra';
    const secretKey = process.env.MINIO_SECRET_KEY || 'mastra-secret';
    // 显式指定 region，避免每次签名前去 MinIO 查 bucket 区域
    const region = process.env.MINIO_REGION || 'us-east-1';
    this.minio = new Client({
      endPoint: process.env.MINIO_ENDPOINT || 'localhost',
      port: Number(process.env.MINIO_PORT || 9002),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      region,
      accessKey,
      secretKey,
    });

    // 生产：页面是 HTTPS，presigned URL 也必须是 HTTPS，否则浏览器按混合内容拦截。
    // 配了 MINIO_PUBLIC_ENDPOINT 就单独用它签名（指向 nginx 反代的 MinIO 域名），
    // 不配则沿用内部地址（本地开发）。
    const publicEndpoint = process.env.MINIO_PUBLIC_ENDPOINT;
    const publicUseSSL = process.env.MINIO_PUBLIC_USE_SSL === 'true';
    this.presignClient = publicEndpoint
      ? new Client({
          endPoint: publicEndpoint,
          port: Number(process.env.MINIO_PUBLIC_PORT || (publicUseSSL ? 443 : 80)),
          useSSL: publicUseSSL,
          region,
          accessKey,
          secretKey,
        })
      : this.minio;

    this.bucket = process.env.MINIO_BUCKET || 'mastra-files';
  }

  async onModuleInit() {
    const exists = await this.minio.bucketExists(this.bucket);
    if (!exists) await this.minio.makeBucket(this.bucket);
    // bucket 保持私有（默认），访问用 presigned URL
  }

  async process(file: Express.Multer.File) {
    // busboy 对非 ASCII 文件名按 latin1 解码，转回 utf8 修复中文名乱码
    const originalname = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const buffer = file.buffer;
    let text = '';
    // 图片不在这里分析（视觉慢，交给 agent 的 describe_image 工具异步做），只存图 + 返回 URL
    if (!file.mimetype.startsWith('image/')) {
      text = await this.extractText(originalname, file.mimetype, buffer);
    }
    // 上传到 MinIO（对象存储）
    const objectName = Date.now() + '-' + originalname;
    await this.minio.putObject(this.bucket, objectName, buffer, buffer.length, { 'Content-Type': file.mimetype });
    // 私有 bucket：生成 presigned URL（24 小时有效）
    const url = await this.presign(objectName);
    return {
      key: objectName,
      filename: originalname,
      mimeType: file.mimetype,
      size: file.size,
      url,
      text: text.slice(0, 50000),
    };
  }

  private async presign(objectName: string): Promise<string> {
    return this.presignClient.presignedGetObject(this.bucket, objectName, 60 * 60);
  }

  async getFileUrl(key: string): Promise<string> {
    return this.presign(key);
  }

  private async extractText(filename: string, mimeType: string, buffer: Buffer): Promise<string> {
    try {
      // 文本类文件：直接读
      if (mimeType.startsWith('text/') || /\.(txt|md|json|csv|js|ts|tsx|jsx|py|java|go|rs|html|css|xml|yaml|yml|log|sh|sql)$/i.test(filename)) {
        return buffer.toString('utf-8');
      }
      // PDF
      if (mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')) {
        const { PDFParse } = await import('pdf-parse');
        const parser = new PDFParse({ data: new Uint8Array(buffer) });
        const result = await parser.getText();
        await parser.destroy();
        return result.text || '';
      }
      // Word
      if (mimeType.includes('wordprocessingml') || filename.toLowerCase().endsWith('.docx')) {
        const mammoth = (await import('mammoth')).default;
        const result = await mammoth.extractRawText({ buffer });
        return result.value || '';
      }
      // PPT
      if (mimeType.includes('presentationml') || filename.toLowerCase().endsWith('.pptx')) {
        const AdmZip = (await import('adm-zip')).default;
        const zip = new AdmZip(buffer);
        const entries = zip.getEntries().filter(e => /ppt\/slides\/slide\d+\.xml$/.test(e.entryName));
        return entries
          .map(e => {
            const xml = e.getData().toString('utf-8');
            const parts = xml.match(/<a:t>([^<]*)<\/a:t>/g) || [];
            return parts.map(p => p.replace(/<\/?a:t>/g, '')).join(' ');
          })
          .join('\n');
      }
      // 老版 Word(.doc) / RTF：用 macOS 自带的 textutil 转换（内存直传，临时落盘后即删；Linux 上需换 antiword/LibreOffice）
      if (/\.(doc|rtf)$/i.test(filename)) {
        const tmp = join(tmpdir(), 'mastra-upload-' + Date.now() + extname(filename));
        try {
          writeFileSync(tmp, buffer);
          return execFileSync('textutil', ['-convert', 'txt', '-stdout', tmp], { encoding: 'utf-8', timeout: 15000 });
        } catch {
          return '[textutil 转换失败，请另存为 .docx 或 .txt 后再上传]';
        } finally {
          rmSync(tmp, { force: true });
        }
      }
      return '';
    } catch (err) {
      return '[解析失败] ' + (err instanceof Error ? err.message : String(err));
    }
  }


}
