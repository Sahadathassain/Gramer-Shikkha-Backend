const MB = 1024 * 1024;
const at = (buffer, offset, text) => buffer.toString("latin1", offset, offset + text.length) === text;

/** Detects the type from the file's own bytes; names and headers are not trusted. */
export function detectType(b) {
  if (b.length < 12) return null;
  if (at(b, 0, "%PDF-")) return { kind: "pdf", mime: "application/pdf" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "image", mime: "image/jpeg" };
  if (at(b, 0, "\x89PNG\r\n\x1a\n")) return { kind: "image", mime: "image/png" };
  if (at(b, 0, "RIFF") && at(b, 8, "WEBP")) return { kind: "image", mime: "image/webp" };
  if (at(b, 0, "RIFF") && at(b, 8, "WAVE")) return { kind: "audio", mime: "audio/wav" };
  if (at(b, 0, "ID3") || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return { kind: "audio", mime: "audio/mpeg" };
  if (at(b, 0, "OggS")) return { kind: "audio", mime: "audio/ogg" };
  if (at(b, 4, "ftyp")) {
    return at(b, 8, "M4A") ? { kind: "audio", mime: "audio/mp4" } : { kind: "video", mime: "video/mp4" };
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { kind: "video", mime: "video/webm" };
  return null;
}

export const LIMITS = {
  lesson: { pdf: 20 * MB, audio: 15 * MB, video: 50 * MB, image: 3 * MB },
  question: { pdf: 5 * MB, audio: 4 * MB, image: 3 * MB },
};
/** Larger files arrive in parts of this size: some hosts refuse request bodies over 4.5 MB. */
export const PART = 2 * MB;
export const MAX_UPLOAD = { lesson: 50 * MB, question: 5 * MB };
