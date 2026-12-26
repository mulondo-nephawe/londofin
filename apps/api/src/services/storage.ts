// ============================================================
// storage.ts — MinIO S3-compatible object storage
// ============================================================
import { Client } from 'minio';

export const storage = new Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: Number(process.env.MINIO_PORT) || 9000,
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || 'loanmaster',
  secretKey: process.env.MINIO_SECRET_KEY || 'loanmaster_storage_2025',
});

const BUCKETS = ['contracts', 'bank-statements', 'biometrics', 'branding'];

export async function ensureBuckets(): Promise<void> {
  for (const bucket of BUCKETS) {
    const exists = await storage.bucketExists(bucket);
    if (!exists) {
      await storage.makeBucket(bucket, 'us-east-1');
    }
    
    // Always ensure branding bucket is publicly readable
    if (bucket === 'branding') {
      const policy = {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: '*',
            Action: ['s3:GetObject'],
            Resource: ['arn:aws:s3:::branding/*'],
          },
        ],
      };
      await storage.setBucketPolicy('branding', JSON.stringify(policy));
    }
  }
}
