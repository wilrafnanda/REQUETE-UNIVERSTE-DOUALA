import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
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

function validateUpload(params: { buffer: Buffer; mimeType: string; originalName: string }) {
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
  const ext = path.extname(params.originalName).toLowerCase() || '.bin';
  const safeExt = ['.pdf', '.jpg', '.jpeg', '.png'].includes(ext) ? ext : '.bin';
  return `${Date.now()}-${crypto.randomUUID()}${safeExt}`;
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
    const fileName = validateUpload(params);
    await fs.mkdir(this.baseDir, { recursive: true });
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

export class S3ObjectStorage implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly fallbackDisk = new LocalDiskStorage();

  constructor(config: {
    endpoint: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
  }) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      forcePathStyle: true,
    });
  }

  async saveFile(params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }): Promise<{ storedPath: string; sizeBytes: number }> {
    const fileName = validateUpload(params);
    const key = `attachments/${fileName}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.mimeType,
      }),
    );

    return {
      storedPath: `s3:${key}`,
      sizeBytes: params.buffer.length,
    };
  }

  async readFile(storedPath: string): Promise<Buffer> {
    if (!storedPath.startsWith('s3:')) {
      return this.fallbackDisk.readFile(storedPath);
    }

    const key = storedPath.slice(3);
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );

    if (!res.Body) {
      throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Contenu de pièce jointe introuvable.');
    }

    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteFile(storedPath: string): Promise<void> {
    if (!storedPath.startsWith('s3:')) {
      await this.fallbackDisk.deleteFile(storedPath);
      return;
    }

    const key = storedPath.slice(3);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }
}

export function createStorageProvider(): StorageProvider {
  const endpoint = process.env['AWS_ENDPOINT_URL_S3'];
  const accessKeyId = process.env['AWS_ACCESS_KEY_ID'];
  const secretAccessKey = process.env['AWS_SECRET_ACCESS_KEY'];
  const bucket = process.env['S3_BUCKET'];
  const region = process.env['AWS_REGION'] || 'us-east-1';

  if (endpoint && accessKeyId && secretAccessKey && bucket) {
    return new S3ObjectStorage({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
      bucket,
    });
  }

  return new LocalDiskStorage();
}

export const storageService: StorageProvider = createStorageProvider();
