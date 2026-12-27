export type VideoCodec = 'h264' | 'av1';
export type VideoQuality = 2 | 4;
export function timecode(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
}
