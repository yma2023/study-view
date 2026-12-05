export const PDF_UPLOAD_PART_SIZE = 8 * 1024 * 1024;
export const PDF_UPLOAD_MAX_PARTS = 10_000;

export type UploadedDocument = {
  id: string; name: string; size: number; createdAt: string; markCount: number;
};

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) {
    throw new Error(data?.error ?? "PDFを保存できませんでした。もう一度選んでください。");
  }
  if (!data) throw new Error("保存結果を確認できませんでした。もう一度選んでください。");
  return data as T;
}

export async function uploadPdf(
  file: File,
  onProgress: (percent: number) => void,
  request: typeof fetch = fetch,
): Promise<UploadedDocument> {
  const { id, uploadId } = await readResponse<{ id: string; uploadId: string }>(await request("/api/documents", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size }),
  }));
  const endpoint = `/api/documents/${id}/upload?uploadId=${encodeURIComponent(uploadId)}`;
  try {
    const parts: { partNumber: number; etag: string }[] = [];
    for (let offset = 0; offset < file.size; offset += PDF_UPLOAD_PART_SIZE) {
      const partNumber = parts.length + 1;
      parts.push(await readResponse(await request(`${endpoint}&partNumber=${partNumber}`, {
        method: "PUT", headers: { "content-type": "application/octet-stream" },
        body: file.slice(offset, offset + PDF_UPLOAD_PART_SIZE),
      })));
      onProgress(Math.min(99, Math.floor(Math.min(offset + PDF_UPLOAD_PART_SIZE, file.size) / file.size * 100)));
    }
    const result = await readResponse<{ document: UploadedDocument }>(await request(endpoint, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: file.name, size: file.size, parts }),
    }));
    onProgress(100);
    return result.document;
  } catch (error) {
    // Release incomplete parts without hiding the original failure.
    await request(endpoint, { method: "DELETE" }).catch(() => {});
    throw error;
  }
}
