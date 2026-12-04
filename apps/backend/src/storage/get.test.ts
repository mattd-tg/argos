import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import config from "@/config";

import { get } from "./get";
import { createS3Client } from "./s3";
import { uploadFromFilePath } from "./upload";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

describe("#get", () => {
  const s3 = createS3Client();

  afterAll(() => {
    s3.destroy();
  });

  beforeAll(async () => {
    await uploadFromFilePath({
      s3,
      Bucket: config.get("s3.screenshotsBucket"),
      Key: "hello.txt",
      inputPath: join(__dirname, "__fixtures__", "hello.txt"),
    });
  });

  it("gets a file from S3", async () => {
    const result = await get({
      s3,
      Bucket: config.get("s3.screenshotsBucket"),
      Key: "hello.txt",
    });

    expect(result.ContentType).toBe("text/plain");

    // Drain the response body so its socket is released. Leaving it unread
    // keeps the socket in use, so `s3.destroy()` aborts it mid-response and
    // surfaces as an uncaught "aborted" error that fails the run.
    await result.Body?.transformToByteArray();
  });
});
