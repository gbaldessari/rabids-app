export const VIDEO_FORMATS = ["mp4", "mkv", "webm"] as const;
export const AUDIO_FORMATS = ["m4a", "mp3", "opus", "flac"] as const;
export const AUDIO_OUT = ["m4a", "mp3", "opus", "flac", "wav"] as const;
export const IMAGE_FORMATS = ["jpg", "png", "webp"] as const;

export const VIDEO_EXT = ["mp4", "mkv", "mov", "webm", "avi", "m4v"] as const;
export const MEDIA_EXT = ["mp4", "mkv", "mov", "webm", "avi", "m4v", "ogg", "opus", "mp3", "wav", "m4a", "flac"] as const;
export const CONVERT_EXT = [...MEDIA_EXT, "jpg", "jpeg", "png", "webp", "gif", "bmp"] as const;

export function stamp(seconds: number) {
  const total = Math.max(0, seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = (total - hours * 3600 - minutes * 60).toFixed(2).padStart(5, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export function fileKind(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (["mp4", "mkv", "mov", "webm", "avi", "m4v"].includes(ext)) return "video" as const;
  if (["ogg", "opus", "mp3", "wav", "m4a", "flac"].includes(ext)) return "audio" as const;
  if (["jpg", "jpeg", "png", "webp", "gif", "bmp"].includes(ext)) return "image" as const;
  return null;
}

export function formatsFor(kind: "video" | "audio" | "image") {
  if (kind === "audio") return AUDIO_OUT;
  if (kind === "image") return IMAGE_FORMATS;
  return VIDEO_FORMATS;
}

export function sameFormat(path: string) {
  const kind = fileKind(path) ?? "video";
  const ext = (path.split(".").pop() ?? "").toLowerCase().replace("jpeg", "jpg");
  const list = formatsFor(kind);
  return list.find((item) => item === ext) ?? list[0];
}

export function otherFormat(path: string) {
  const kind = fileKind(path) ?? "video";
  const ext = (path.split(".").pop() ?? "").toLowerCase().replace("jpeg", "jpg");
  const list = formatsFor(kind);
  return list.find((item) => item !== ext) ?? list[0];
}

export function markSeconds(input: string) {
  const text = input.trim();
  if (!text || text.startsWith("-")) return null;
  const parts = text.split(":");
  if (parts.length > 3 || parts.some((part) => part === "")) return null;
  const nums = parts.map(Number);
  if (nums.some((value) => !Number.isFinite(value) || value < 0)) return null;
  for (let index = 0; index < nums.length; index++) {
    const last = index + 1 === nums.length;
    if (!last && !Number.isInteger(nums[index])) return null;
    if (!last && index + 2 === nums.length && nums[index] >= 60) return null;
    if (last && nums.length > 1 && nums[index] >= 60) return null;
  }
  if (nums.length === 1) return nums[0];
  if (nums.length === 2) return nums[0] * 60 + nums[1];
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}
