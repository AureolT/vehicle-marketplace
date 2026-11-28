export abstract class FileStorage {
  abstract put(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract signedUrl(key: string, expiresInSeconds: number): Promise<string>;
  abstract delete(key: string): Promise<void>;
}
