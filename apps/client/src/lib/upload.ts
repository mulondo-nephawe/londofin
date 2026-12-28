import { api } from './api';

export type BorrowerDocType = 'id_document' | 'proof_of_residence' | 'payslip' | 'bank_statement';

export const DOC_TYPE_LABELS: Record<BorrowerDocType, string> = {
  id_document: 'SA Identity Document',
  proof_of_residence: 'Proof of Residence',
  payslip: 'Recent Payslip',
  bank_statement: '3 Months Bank Statements',
};

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const DIRECT_UPLOAD_LIMIT = 2.5 * 1024 * 1024; // 2.5 MB (safe below Vercel 4.5 MB limit)
const CHUNK_RAW_BYTES = 1.6 * 1024 * 1024; // 1.6 MB raw -> ~2.15 MB base64 JSON

async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 1.8 * 1024 * 1024) {
    return file;
  }
  try {
    const imgUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82)
    );
    if (!blob || blob.size >= file.size) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let part = '';
    for (let j = 0; j < slice.length; j++) {
      part += String.fromCharCode(slice[j]);
    }
    binary += part;
  }
  return btoa(binary);
}

/**
 * Enterprise-grade document uploader:
 * - Auto-compresses oversized phone camera photos
 * - Uses direct multipart upload for files <= 2.5 MB
 * - Automatically switches to chunked upload (1.6 MB parts) for large PDFs (2.5 MB - 15 MB)
 *   so Vercel's 4.5 MB serverless body limit never rejects bank statements.
 */
export async function uploadBorrowerDocument(params: {
  file: File;
  docType: BorrowerDocType;
  tenantSlug: string;
  loanId?: string | null;
  onProgress?: (msg: string) => void;
}): Promise<any> {
  const { docType, tenantSlug, loanId, onProgress } = params;
  const token = localStorage.getItem('borrower_token');
  if (!token) {
    throw new Error('Your session expired. Please sign in again.');
  }

  const label = DOC_TYPE_LABELS[docType] || 'Document';
  onProgress?.(`Preparing ${label}...`);
  const preparedFile = await compressImageIfNeeded(params.file);

  if (preparedFile.size > MAX_FILE_BYTES) {
    const sizeMb = (preparedFile.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `${label} is ${sizeMb} MB, which exceeds the 15 MB maximum. Please download the official PDF from your banking app instead of high-resolution photos.`
    );
  }

  // Fast path: direct upload for files <= 2.5 MB
  if (preparedFile.size <= DIRECT_UPLOAD_LIMIT) {
    onProgress?.(`Uploading ${label}...`);
    const formData = new FormData();
    formData.append('file', preparedFile);
    formData.append('docType', docType);
    if (loanId) formData.append('loanId', loanId);

    const res = await api.post('/api/borrower/portal/upload-doc', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        Authorization: `Bearer ${token}`,
        'x-tenant-slug': tenantSlug,
      },
    });
    return res.data;
  }

  // Chunked path for large PDFs (e.g. 3-month bank statements 2.5 MB - 15 MB)
  const fullBuffer = await preparedFile.arrayBuffer();
  const totalChunks = Math.ceil(fullBuffer.byteLength / CHUNK_RAW_BYTES);
  const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  let finalData: any = null;
  for (let i = 0; i < totalChunks; i++) {
    onProgress?.(`Uploading ${label} (part ${i + 1} of ${totalChunks})...`);
    const start = i * CHUNK_RAW_BYTES;
    const end = Math.min(fullBuffer.byteLength, start + CHUNK_RAW_BYTES);
    const slice = fullBuffer.slice(start, end);
    const chunkBase64 = arrayBufferToBase64(slice);

    const res = await api.post(
      '/api/borrower/portal/upload-doc-chunk',
      {
        uploadId,
        chunkIndex: i,
        totalChunks,
        chunkBase64,
        docType,
        loanId: loanId || undefined,
        fileName: preparedFile.name,
        mimeType: preparedFile.type || 'application/pdf',
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-slug': tenantSlug,
        },
      }
    );
    finalData = res.data;
  }

  return finalData;
}
