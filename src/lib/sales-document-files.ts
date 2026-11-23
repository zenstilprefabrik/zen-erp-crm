import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_SALES_DOCUMENT_SIZE = 10 * 1024 * 1024;
const maxFiles = 10;
const mimeByExtension: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  dwg: "application/acad",
};

export type SalesDocumentUpload = { file: File; documentType: string };
export type StoredSalesDocument = {
  documentType: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  size: number;
  fullPath: string;
};

function hasValidSignature(extension: string, bytes: Uint8Array) {
  if (extension === "pdf") return new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
  if (extension === "jpg" || extension === "jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (extension === "png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (extension === "webp") return new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP";
  if (extension === "docx" || extension === "xlsx") return bytes[0] === 80 && bytes[1] === 75 && bytes[2] === 3 && bytes[3] === 4;
  if (extension === "dwg") return new TextDecoder().decode(bytes.subarray(0, 4)).startsWith("AC10");
  return false;
}

export async function storeSalesDocuments(uploads: SalesDocumentUpload[], tenantId: string) {
  if (uploads.length > maxFiles) throw new Error("Tek seferde en fazla 10 dosya yükleyebilirsiniz.");
  const prepared = await Promise.all(uploads.map(async ({ file, documentType }) => {
    const extension = path.extname(file.name).slice(1).toLowerCase();
    if (!mimeByExtension[extension]) throw new Error("PDF, JPG, PNG, WEBP, DOCX, XLSX ve DWG dosyaları yüklenebilir.");
    if (file.size < 1 || file.size > MAX_SALES_DOCUMENT_SIZE) throw new Error("Her dosya 10 MB veya daha küçük olmalıdır.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidSignature(extension, bytes)) throw new Error(`${file.name} dosyasının içeriği uzantısıyla eşleşmiyor.`);
    const storageKey = `${tenantId}/${randomUUID()}.${extension}`;
    return {
      bytes,
      documentType,
      originalName: path.basename(file.name).slice(0, 240),
      storageKey,
      mimeType: mimeByExtension[extension],
      size: file.size,
      fullPath: path.join(process.cwd(), "storage", "sales", storageKey),
    };
  }));

  const written: StoredSalesDocument[] = [];
  try {
    for (const file of prepared) {
      await mkdir(path.dirname(file.fullPath), { recursive: true });
      await writeFile(file.fullPath, file.bytes, { flag: "wx", mode: 0o600 });
      const { bytes: _bytes, ...metadata } = file;
      written.push(metadata);
    }
    return written;
  } catch (error) {
    await removeSalesDocuments(written);
    throw error;
  }
}

export async function removeSalesDocuments(files: Array<Pick<StoredSalesDocument, "fullPath">>) {
  await Promise.all(files.map((file) => unlink(file.fullPath).catch(() => undefined)));
}
