import { PutObjectCommand } from "@aws-sdk/client-s3";
import { expect, test } from "vitest";

import config from "@/config";
import { getMediaKey } from "@/media/key";
import { headMediaObject } from "@/media/object";

import { getS3Client } from "./s3";
import { createUniqueFile } from "./testing";
import { hashStoredObject, storeChecksSha256 } from "./unchecked-sha256";

const Bucket = config.get("s3.screenshotsBucket");

async function put(Key: string, bytes: Buffer) {
  await getS3Client().send(
    new PutObjectCommand({
      Bucket,
      Key,
      Body: bytes,
      ContentType: "image/png",
    }),
  );
}

test("hashes stored bytes against the declared SHA-256", async () => {
  const file = createUniqueFile();
  const other = createUniqueFile();
  const Key = `test/unchecked-sha256/${file.hash}`;
  await put(Key, file.bytes);

  const s3 = getS3Client();
  expect(await hashStoredObject({ s3, Bucket, Key, sha256: file.hash })).toBe(
    true,
  );
  expect(await hashStoredObject({ s3, Bucket, Key, sha256: other.hash })).toBe(
    false,
  );
  expect(
    await hashStoredObject({
      s3,
      Bucket,
      Key: `${Key}-missing`,
      sha256: file.hash,
    }),
  ).toBe(false);
});

test("media is verified only when its bytes match its key", async ({
  skip,
}) => {
  skip(storeChecksSha256(), "S3 checks the bytes on upload");
  const file = createUniqueFile();
  const tampered = createUniqueFile();
  const key = getMediaKey({
    projectId: "1",
    hash: file.hash,
    contentType: "image/png",
  });

  await put(key, tampered.bytes);
  expect(await headMediaObject(key)).toMatchObject({ verified: false });

  await put(key, file.bytes);
  expect(await headMediaObject(key)).toMatchObject({ verified: true });
});
