import config from "@/config";

/**
 * Whether tests reach AWS S3 itself. Emulators and GCS answer a signed POST
 * with 200 instead of 204, or keep no checksums, so tests of what S3 enforces
 * skip elsewhere.
 */
export const onAwsS3 = !config.get("s3.endpoint");
