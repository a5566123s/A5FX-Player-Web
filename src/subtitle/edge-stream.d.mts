export function withinMovie(time: number, duration?: number): number;
export function continuous(file: File, signal: AbortSignal, onError: (message: string) => void): {
  bind(video: HTMLVideoElement): void;
  local(time: number): number;
  stats: { duration?: number; managed: boolean };
} | null;
