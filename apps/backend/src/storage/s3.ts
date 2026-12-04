import { S3Client } from "@aws-sdk/client-s3";
import { memoize } from "lodash-es";

import config from "@/config";

export type { S3Client } from "@aws-sdk/client-s3";

/** The S3 client's socket pool: more requests in flight would only queue. */
export const S3_CLIENT_MAX_SOCKETS = 50;

export function createS3Client(region: string = config.get("s3.region")) {
  const endpoint = config.get("s3.endpoint");
  return new S3Client({
    region,
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle: config.get("s3.forcePathStyle"),
    requestHandler: { httpsAgent: { maxSockets: S3_CLIENT_MAX_SOCKETS } },
  });
}

/**
 * Get the S3 client instance.
 */
export const getS3Client: typeof createS3Client = memoize(createS3Client);

/** S3 takes a SHA-256 checksum as the base64 of the raw digest, not as hex. */
export function toS3ChecksumSha256(hexHash: string): string {
  return Buffer.from(hexHash, "hex").toString("base64");
}
