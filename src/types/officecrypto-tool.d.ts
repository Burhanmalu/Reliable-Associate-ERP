declare module "officecrypto-tool" {
  export function isEncrypted(buffer: Buffer | Uint8Array): boolean;
  export function decrypt(
    buffer: Buffer,
    options: { password: string }
  ): Promise<Buffer>;
  export function encrypt(
    buffer: Buffer,
    options: { password: string }
  ): Promise<Buffer>;
}
