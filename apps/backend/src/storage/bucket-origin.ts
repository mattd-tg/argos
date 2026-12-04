import config from "@/config";

/**
 * Origin a browser reaches `bucket` at, following the `s3.endpoint` and
 * `s3.forcePathStyle` settings an S3-compatible store needs.
 */
export function getS3BucketOrigin(bucket: string, region: string): string {
  const url = new URL(
    config.get("s3.endpoint") || `https://s3.${region}.amazonaws.com`,
  );
  if (config.get("s3.forcePathStyle")) {
    return url.origin;
  }
  return `${url.protocol}//${bucket}.${url.host}`;
}
