export abstract class FileStorage {
  abstract put(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract get(key: string): Promise<{ body: Buffer; contentType: string } | null>;
  abstract signedUrl(key: string, expiresInSeconds: number): Promise<string>;
  abstract delete(key: string): Promise<void>;
}
