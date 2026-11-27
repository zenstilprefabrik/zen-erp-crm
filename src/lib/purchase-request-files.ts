import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_PURCHASE_REQUEST_FILE_SIZE = 10 * 1024 * 1024;
export const MAX_PURCHASE_REQUEST_FILES = 5;

const mimeByExtension: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  pdf: "application/pdf",
  dwg: "application/acad",
};

export type PreparedPurchaseRequestFile = {
  bytes: Uint8Array;
  originalName: string;
  storageKey: string;
  mimeType: string;
  size: number;
  fullPath: string;
};

function hasValidSignature(extension: string, bytes: Uint8Array) {
  if (extension === "jpg" || extension === "jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (extension === "pdf") return new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
  if (extension === "dwg") return new TextDecoder().decode(bytes.subarray(0, 4)).startsWith("AC10");
  return false;
}

export async function preparePurchaseRequestFiles(entries: FormDataEntryValue[]) {
  const files = entries.filter((entry): entry is File => entry instanceof File && entry.name.length > 0);
  if (entries.some((entry) => !(entry instanceof File))) throw new Error("Dosya bilgisi geçersiz.");
  if (files.length > MAX_PURCHASE_REQUEST_FILES) throw new Error(`En fazla ${MAX_PURCHASE_REQUEST_FILES} dosya ekleyebilirsiniz.`);

  const prepared: Array<Omit<PreparedPurchaseRequestFile, "storageKey" | "fullPath">> = [];
  for (const file of files) {
    const extension = path.extname(file.name).slice(1).toLowerCase();
    if (!mimeByExtension[extension]) throw new Error("Yalnızca JPG, JPEG, PDF ve DWG dosyaları yüklenebilir.");
    if (file.size < 1 || file.size > MAX_PURCHASE_REQUEST_FILE_SIZE) throw new Error("Her dosya 10 MB veya daha küçük olmalıdır.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidSignature(extension, bytes)) throw new Error(`${file.name} dosyasının içeriği uzantısıyla eşleşmiyor.`);
    prepared.push({ bytes, originalName: path.basename(file.name).slice(0, 240), mimeType: mimeByExtension[extension], size: file.size });
  }
  return prepared;
}

export async function storePurchaseRequestFiles(
  files: Array<Omit<PreparedPurchaseRequestFile, "storageKey" | "fullPath">>,
  tenantId: string,
  requestId: string,
) {
  const stored: PreparedPurchaseRequestFile[] = [];
  try {
    for (const file of files) {
      const extension = path.extname(file.originalName).slice(1).toLowerCase();
      const storageKey = `${tenantId}/${requestId}/${randomUUID()}.${extension}`;
      const fullPath = path.join(process.cwd(), "storage", "purchase-requests", storageKey);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, file.bytes, { flag: "wx", mode: 0o600 });
      stored.push({ ...file, storageKey, fullPath });
    }
    return stored;
  } catch (error) {
    await removePurchaseRequestFiles(stored);
    throw error;
  }
}

export async function removePurchaseRequestFiles(files: Array<Pick<PreparedPurchaseRequestFile, "fullPath">>) {
  await Promise.all(files.map((file) => unlink(file.fullPath).catch(() => undefined)));
}
