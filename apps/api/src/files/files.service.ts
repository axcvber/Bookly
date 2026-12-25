import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';

/** Public files. Cloudflare R2 in production, Supabase Storage locally and in CI. */
@Injectable()
export class FilesService implements OnApplicationShutdown {
  private readonly logger = new Logger(FilesService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicUrl: string;

  constructor(config: ConfigService<Env, true>) {
    const get = (name: keyof Env) => String(config.get(name, { infer: true }));
    this.bucket = get('S3_BUCKET');
    this.publicUrl = get('FILES_URL').replace(/\/$/, '');
    this.client = new S3Client({
      endpoint: get('S3_ENDPOINT'),
      region: get('S3_REGION'),
      // The bucket in the path, because Supabase knows no other way.
      forcePathStyle: true,
      credentials: {
        accessKeyId: get('S3_ACCESS_KEY_ID'),
        secretAccessKey: get('S3_SECRET_ACCESS_KEY'),
      },
      // The web app waits for ten seconds.
      maxAttempts: 2,
      requestHandler: {
        connectionTimeout: 2000,
        requestTimeout: 4000,
        throwOnRequestTimeout: true,
      },
    });
  }

  /** `key` must be new: browsers keep a file forever. */
  async save(key: string, body: Uint8Array, type: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: type,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  /**
   * First the file, then the database, never both at once. Whatever fails, the
   * database never points to a file that does not exist. `commit` stores the key
   * and returns the one it replaces, whose file is then deleted.
   */
  async replace<T extends { unusedKey: string | null }>(
    { key, body, type }: { key: string; body: Uint8Array; type: string },
    commit: () => Promise<T>,
  ): Promise<T> {
    await this.save(key, body, type);
    let result: T;
    try {
      result = await commit();
    } catch (error) {
      await this.remove(key);
      throw error;
    }
    if (result.unusedKey) await this.remove(result.unusedKey);
    return result;
  }

  /** Never fails: a file that stays behind costs a little space and harms nobody. */
  async remove(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown error';
      this.logger.error(`Could not delete the unused file ${key}: ${name}`);
    }
  }

  urlOf(key: string): string;
  urlOf(key: string | null): string | null;
  urlOf(key: string | null): string | null {
    return key && `${this.publicUrl}/${key}`;
  }

  onApplicationShutdown(): void {
    this.client.destroy();
  }
}
