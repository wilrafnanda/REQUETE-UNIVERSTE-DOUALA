import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors.ts';

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface StorageProvider {
  saveFile(params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }): Promise<{ storedPath: string; sizeBytes: number }>;
  readFile(storedPath: string): Promise<Buffer>;
  deleteFile(storedPath: string): Promise<void>;
}

export class LocalDiskStorage implements StorageProvider {
  private readonly baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = path.resolve(
      baseDir ?? process.env['UPLOAD_DIR'] ?? './uploads',
    );
  }

  private resolveSafePath(relativePath: string): string {
    const cleanRel = relativePath.replace(/^[/\\]+/, '');
    const resolved = path.resolve(this.baseDir, cleanRel);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new AppError(400, 'INVALID_FILE_PATH', 'Chemin de fichier invalide.');
    }
    return resolved;
  }

  async saveFile(params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }): Promise<{ storedPath: string; sizeBytes: number }> {
    if (!ALLOWED_MIME_TYPES.has(params.mimeType)) {
      throw new AppError(
        400,
        'UNSUPPORTED_FILE_TYPE',
        'Format de fichier non autorisé. Formats acceptés : PDF, JPG, PNG.',
      );
    }
    if (params.buffer.length > MAX_FILE_SIZE_BYTES) {
      throw new AppError(
        400,
        'FILE_TOO_LARGE',
        'La taille du fichier dépasse la limite maximale de 5 Mo.',
      );
    }

    await fs.mkdir(this.baseDir, { recursive: true });
    const ext = path.extname(params.originalName).toLowerCase() || '.bin';
    const safeExt = ['.pdf', '.jpg', '.jpeg', '.png'].includes(ext) ? ext : '.bin';
    const fileName = `${Date.now()}-${crypto.randomUUID()}${safeExt}`;
    const fullPath = this.resolveSafePath(fileName);
    await fs.writeFile(fullPath, params.buffer);

    return {
      storedPath: fileName,
      sizeBytes: params.buffer.length,
    };
  }

  async readFile(storedPath: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storedPath);
    return fs.readFile(fullPath);
  }

  async deleteFile(storedPath: string): Promise<void> {
    const fullPath = this.resolveSafePath(storedPath);
    await fs.rm(fullPath, { force: true });
  }
}

export const storageService: StorageProvider = new LocalDiskStorage();
