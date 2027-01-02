export type PianoNote = 'C3' | 'D3' | 'E3' | 'G3' | 'A3' | 'C4' | 'D4' | 'E4' | 'G4' | 'A4' | 'B4' | 'D5';
export type SamplePath = `piano/${PianoNote}.mp3` | `sfx/${string}.${'mp3' | 'wav' | 'ogg'}`;

function canPlayVorbis(): boolean {
  try {
    // Without a media element, let decodeAudioData decide.
    if (typeof document === 'undefined') return true;
    const support = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"');
    return support === 'probably' || support === 'maybe';
  } catch {
    return true;
  }
}

/** Every Ogg SFX entry ships with a compact MP3 sibling for browsers without Vorbis. */
function playbackPath(path: SamplePath, supportsOgg: boolean): SamplePath {
  if (supportsOgg || !path.endsWith('.ogg')) return path;
  return `${path.slice(0, -4)}.mp3` as SamplePath;
}

interface Request {
  path: SamplePath;
  resolve: (buffer: AudioBuffer | null) => void;
}

/** One bank per AudioContext. Cache pending requests and successful decodes only. */
export class SampleBank {
  readonly supportsOgg = canPlayVorbis();
  private readonly cache = new Map<SamplePath, Promise<AudioBuffer | null>>();
  private readonly queue: Request[] = [];
  private readonly controller = new AbortController();
  private active = 0;

  constructor(private readonly ctx: AudioContext) {}

  preload(paths: readonly SamplePath[]): void {
    for (const path of paths) void this.load(path, false);
  }

  load(path: SamplePath, urgent = true): Promise<AudioBuffer | null> {
    if (this.controller.signal.aborted) {
      return Promise.resolve(null);
    }

    const cached = this.cache.get(path);
    if (cached) {
      if (urgent) {
        const index = this.queue.findIndex(request => request.path === path);
        if (index > 0) this.queue.unshift(...this.queue.splice(index, 1));
      }
      return cached;
    }

    const result = new Promise<AudioBuffer | null>(resolve => {
      const request = { path, resolve };
      if (urgent) this.queue.unshift(request);
      else this.queue.push(request);
    });
    this.cache.set(path, result);
    this.pump();
    return result;
  }

  private pump(): void {
    while (this.active < 3 && this.queue.length) {
      const request = this.queue.shift()!;
      this.active++;
      void this.decode(request.path).then(buffer => {
        if(!buffer) this.cache.delete(request.path);
        request.resolve(buffer);
        this.active--;
        this.pump();
      });
    }
  }

  private async decode(path: SamplePath): Promise<AudioBuffer | null> {
    const primary=playbackPath(path,this.supportsOgg);
    const buffer=await this.tryDecode(primary);
    if(buffer || this.controller.signal.aborted || !primary.endsWith('.ogg')) return buffer;
    return this.tryDecode(playbackPath(path,false));
  }

  private async tryDecode(path:SamplePath) {
    const { signal } = this.controller;
    if(signal.aborted || this.ctx.state==='closed') return null;
    try {
      const response = await fetch(`./audio/${path}`, { signal });
      if (!response.ok) return null;
      const bytes = await response.arrayBuffer();
      if (signal.aborted) return null;
      const buffer = await this.ctx.decodeAudioData(bytes);
      return signal.aborted ? null : buffer;
    } catch {
      // A failed codec or transient network error must not poison the cache.
      return null;
    }
  }

  dispose(): void {
    this.controller.abort();
    for (const request of this.queue) request.resolve(null);
    this.queue.length = 0;
    this.cache.clear();
  }
}
