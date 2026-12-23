import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";

/**
 * The only module that knows where files live. Replacing GridFS with an
 * S3-compatible bucket means re-implementing these three functions.
 */
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "content" });

export async function saveFile(buffer) {
  const storageKey = randomUUID();
  await new Promise((resolve, reject) => {
    bucket().openUploadStream(storageKey).once("finish", resolve).once("error", reject).end(buffer);
  });
  return { storageKey, bytes: buffer.length, sha256: createHash("sha256").update(buffer).digest("hex") };
}

/** end is exclusive. */
export const openFile = (storageKey, { start, end }) =>
  bucket().openDownloadStreamByName(storageKey, { start, end });

export async function removeFile(storageKey) {
  for await (const doc of bucket().find({ filename: storageKey })) await bucket().delete(doc._id);
}
