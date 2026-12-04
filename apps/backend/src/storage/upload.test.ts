import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import config from "@/config";

import { createS3Client } from "./s3";
import { uploadFromFilePath } from "./upload";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

describe("#uploadFromFilePath", () => {
  let s3: S3Client;

  beforeEach(() => {
    s3 = createS3Client();
  });

  afterEach(() => {
    s3.destroy();
  });

  it("should upload a file to S3", async () => {
    const inputPath = join(__dirname, "__fixtures__", "screenshot_test.jpg");
    const data = await uploadFromFilePath({
      s3,
      inputPath,
      Bucket: config.get("s3.screenshotsBucket"),
    });

    expect(data.Key).not.toBe(undefined);
  });
});
