import { Controller, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { FilesService } from './files.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';

@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  upload(@UploadedFile() file: Express.Multer.File) {
    return this.filesService.process(file);
  }

  @Get(':key/url')
  @UseGuards(JwtAuthGuard)
  async getUrl(@Param('key') key: string) {
    return { url: await this.filesService.getFileUrl(key) };
  }
}
