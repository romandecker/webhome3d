/** The part of JSZip 2 that the conversion uses. */
declare module "jszip" {
  interface ZipEntry {
    asText(): string;
    asNodeBuffer(): Buffer;
  }
  export default class JSZip {
    constructor(data?: Buffer);
    files: Record<string, ZipEntry>;
    file(name: string): ZipEntry | null;
    file(name: string, data: Buffer | string, options?: { binary: boolean }): this;
    remove(name: string): this;
    generate(options: { type: "nodebuffer"; compression: "DEFLATE" }): Buffer;
  }
}
