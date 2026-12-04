import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { invariant } from "@argos/util/invariant";
import { GetObjectCommand } from "@aws-sdk/client-s3";

import config from "@/config";

import { nullIfMissing } from "./checkIfExists";
import type { S3Client } from "./s3";

/**
 * Whether the store refuses an upload whose bytes don't match the SHA-256 its
 * signed policy names, and returns that checksum on HEAD. Google Cloud Storage
 * does neither: it rejects a policy with `x-amz-checksum-sha256` outright.
 */
export function storeChecksSha256(): boolean {
  return config.get("s3.checksums") === "sha256";
}

/**
 * Whether the stored object hashes to `sha256` (hex), for stores that keep no
 * checksum. It downloads the whole object.
 *
 * Without the store's check, whoever holds a signed upload can still replace
 * the bytes after this returns, until the policy expires.
 */
export async function hashStoredObject(input: {
  s3: S3Client;
  Bucket: string;
  Key: string;
  sha256: string;
}): Promise<boolean> {
  const { s3, sha256, ...object } = input;
  const result = await nullIfMissing(s3.send(new GetObjectCommand(object)));
  if (!result) {
    return false;
  }
  invariant(
    result.Body instanceof Readable,
    "The Node.js S3 client returned an object body that is not a stream",
  );
  const hash = createHash("sha256");
  for await (const chunk of result.Body) {
    hash.update(chunk);
  }
  return hash.digest("hex") === sha256;
}
