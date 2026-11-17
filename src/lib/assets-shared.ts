// The shared asset library's rules (browser and server). Written up for people on the library page.
//
// Storage: every asset goes to the cloud bucket (R2) under assets/, originals are kept as uploaded except images, which
// the browser compresses before upload (rules below). Each image also gets a 480 px JPEG thumbnail. Videos are kept
// as uploaded; when a video is used inside a lesson it is uploaded through the lesson's video slot, where Mux (or the
// local HLS stand-in in development) encodes it into adaptive streams with signed playback.

export const ASSET_KINDS = ["image", "diagram", "video", "document"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export const ASSET_KIND_LABEL: Record<AssetKind, string> = { image: "Image", diagram: "Diagram", video: "Video", document: "Document" };

export const ASSET_MAX_MB: Record<AssetKind, number> = { image: 25, diagram: 10, video: 4000, document: 50 };

/** Images larger than this on their long edge are scaled down in the browser before upload. */
export const IMAGE_MAX_EDGE = 2560;
/** Images over this size (after scaling) are re-encoded as WebP at IMAGE_QUALITY. */
export const IMAGE_RECOMPRESS_BYTES = 1.5 * 1024 * 1024;
export const IMAGE_QUALITY = 0.85;
export const THUMB_EDGE = 480;

export const ASSET_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.svg,.mp4,.mov,.m4v,.webm,.pdf";

/** What kind an uploaded file is, from its name (the server checks the bytes too). */
export function assetKindOf(name: string): AssetKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image";
  if (ext === "svg") return "diagram";
  if (["mp4", "mov", "m4v", "webm"].includes(ext)) return "video";
  if (ext === "pdf") return "document";
  return null;
}

export function assetMime(name: string) {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const m: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf" };
  return m[ext] ?? "application/octet-stream";
}

export const COMPRESSION_RULES = [
  `Photos and screenshots: scaled down in your browser to at most ${IMAGE_MAX_EDGE} px on the long edge; anything still over ${IMAGE_RECOMPRESS_BYTES / 1024 / 1024} MB is re-encoded as WebP at ${Math.round(IMAGE_QUALITY * 100)}% quality. GIFs are kept as they are. Up to ${ASSET_MAX_MB.image} MB.`,
  `Diagrams: SVG kept exactly as drawn (served as an image, never run as a page). Up to ${ASSET_MAX_MB.diagram} MB.`,
  `Video: upload the highest-quality master you have (MP4 H.264/AAC preferred, 1080p or 4K, up to ${ASSET_MAX_MB.video / 1000} GB). The original is kept untouched. When it goes into a lesson, Mux encodes adaptive streams (up to 1080p) with signed playback, so teachers on slow school networks still get smooth video.`,
  `Documents: PDF up to ${ASSET_MAX_MB.document} MB, kept as uploaded.`,
  `Every image gets a ${THUMB_EDGE} px thumbnail for lists. Assets used by a kit or lesson can't be deleted until they are unlinked.`,
];
