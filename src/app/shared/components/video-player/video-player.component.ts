import { 
  Component, 
  ElementRef, 
  Input, 
  Output, 
  EventEmitter, 
  ViewChild, 
  AfterViewInit, 
  OnDestroy, 
  PLATFORM_ID, 
  inject, 
  NgZone, 
  booleanAttribute,
  OnChanges,
  SimpleChanges,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { isPlatformBrowser, CommonModule } from '@angular/common';
// hls.js is lazy-loaded on first use to avoid adding ~1MB to the initial JS bundle

@Component({
  selector: 'app-video-player',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- The poster is rendered as an img on top of the video in activities.html, 
         but here we can also apply it natively. -->
    <div class="video-container">
      <video
        #videoElement
        [src]="!hlsUrl && fallbackMp4 ? fallbackMp4 : null"
        [poster]="poster"
        [loop]="loop"
        [muted]="muted"
        playsinline
        webkit-playsinline
        x5-playsinline="true"
        [attr.muted]="muted ? '' : null"
        [attr.playsinline]="playsinline ? '' : null"
        [attr.webkit-playsinline]="playsinline ? '' : null"
        [attr.autoplay]="autoplay ? '' : null"
        [preload]="preload"
        [controls]="controls"
        class="video-player-element"
        [class]="customClass">
      </video>
      @if (isBuffering && !hideSpinner) {
        <div class="video-spinner-overlay">
          <div class="video-spinner"></div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .video-container {
      position: relative;
      width: 100%;
      height: 100%;
    }
    .video-player-element {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .video-spinner-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.15);
      z-index: 10;
      pointer-events: none;
    }
    .video-spinner {
      width: 40px;
      height: 40px;
      border: 3px solid rgba(255, 255, 255, 0.3);
      border-radius: 50%;
      border-top-color: #fff;
      animation: spin 1s ease-in-out infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  `]
})
export class VideoPlayerComponent implements AfterViewInit, OnDestroy, OnChanges {
  @Input() hlsUrl!: string;
  @Input() fallbackMp4!: string;
  @Input() poster: string = '';
  
  @Input({ transform: booleanAttribute }) autoplay: boolean = false;
  @Input({ transform: booleanAttribute }) loop: boolean = true;
  @Input({ transform: booleanAttribute }) muted: boolean = true;
  @Input({ transform: booleanAttribute }) playsinline: boolean = true;
  @Input({ transform: booleanAttribute }) controls: boolean = false;
  @Input({ transform: booleanAttribute }) preferHighQuality: boolean = false;
  @Input({ transform: booleanAttribute }) isHero: boolean = false;
  @Input({ transform: booleanAttribute }) hideSpinner: boolean = false;
  @Input() preload: string = 'none';
  @Input() customClass: string = '';

  @Output() canplay = new EventEmitter<Event>();
  @Output() playing = new EventEmitter<Event>();
  @Output() pauseEvent = new EventEmitter<Event>();

  @ViewChild('videoElement') videoRef!: ElementRef<HTMLVideoElement>;

  isBuffering = false;
  private lastTime = -1;

  private hls: any | null = null;
  private isBrowser: boolean;
  private io?: IntersectionObserver;
  private isInitialized = false;
  private isInitializing = false;

  private ngZone = inject(NgZone);
  private el = inject(ElementRef);
  private cdr = inject(ChangeDetectorRef);

  constructor() {
    this.isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  }

  @Input({ transform: booleanAttribute }) forceInit: boolean = false;

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    
    this.bindEvents();
    
    if (this.autoplay || this.forceInit) {
      this.isInitialized = true;
      this.initPlayer();
    } else {
      this.setupIntersectionObserver();
    }
    this.checkReadyState();
  }

  private bindEvents(): void {
    if (!this.videoRef?.nativeElement) return;
    const video = this.videoRef.nativeElement;

    this.ngZone.runOutsideAngular(() => {
      video.addEventListener('canplay', (e) => {
        this.updateBuffering(false);
        this.canplay.emit(e);
      });
      video.addEventListener('loadeddata', (e) => {
        this.updateBuffering(false);
        this.canplay.emit(e);
        if (this.autoplay && video.paused) {
          const p = video.play();
          if (p) p.catch(() => {});
        }
      });
      video.addEventListener('playing', (e) => {
        this.updateBuffering(false);
        this.playing.emit(e);
      });
      video.addEventListener('pause', (e) => this.pauseEvent.emit(e));
      video.addEventListener('waiting', () => this.updateBuffering(true));
      video.addEventListener('timeupdate', () => {
        if (this.isBuffering) this.updateBuffering(false);
      });
      video.addEventListener('ended', () => {
        if (this.loop) {
          video.currentTime = 0;
          video.play().catch(() => {});
        }
      });
      video.addEventListener('error', (e) => this.onError(e));
    });
  }

  private updateBuffering(buffering: boolean): void {
    if (this.isBuffering !== buffering) {
      this.ngZone.run(() => {
        this.isBuffering = buffering;
        this.cdr.markForCheck();
      });
    }
  }

  private checkReadyState(): void {
    if (this.videoRef?.nativeElement) {
      const video = this.videoRef.nativeElement;
      if (video.readyState >= 2) {
        setTimeout(() => {
          this.isBuffering = false;
          this.canplay.emit(new Event('canplay'));
          if (!video.paused) {
            this.playing.emit(new Event('playing'));
          }
        }, 50);
      }
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.isBrowser) return;
    
    // If hlsUrl or fallbackMp4 changes after initialization, reload the player
    if ((changes['hlsUrl'] && !changes['hlsUrl'].isFirstChange()) || 
        (changes['fallbackMp4'] && !changes['fallbackMp4'].isFirstChange())) {
      if (this.isInitialized || this.autoplay) {
        this.initPlayer();
      }
    }
    
    // Support changing poster dynamically
    if (changes['poster'] && !changes['poster'].isFirstChange()) {
       if (this.videoRef?.nativeElement) {
         this.videoRef.nativeElement.poster = this.poster;
       }
    }
  }

  private setupIntersectionObserver() {
    if (!('IntersectionObserver' in window)) {
      this.initPlayer();
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.io = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && !this.isInitialized) {
            this.initPlayer();
            this.isInitialized = true;
          }
        });
      }, { rootMargin: '200px' });
      this.io.observe(this.el.nativeElement);
    });
  }

  private async initPlayer() {
    if (!this.videoRef || this.isInitializing) return;
    this.isInitializing = true;
    this.isInitialized = true;
    const video = this.videoRef.nativeElement;

    // Mobile Autoplay Compliance: defaultMuted must be set on the DOM node
    if (this.muted) {
      video.defaultMuted = true;
      video.muted = true;
    }

    // Cleanup previous instance if any
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }

    try {
      if (this.hlsUrl) {
        // Dynamically import hls.js only when a video actually needs to play
        const { default: Hls } = await import('hls.js');

        if (Hls.isSupported()) {
          this.hls = new Hls({
            capLevelToPlayerSize: !this.preferHighQuality,
            maxBufferLength: this.isHero ? 60 : 30,
          });

          this.hls.loadSource(this.hlsUrl);
          this.hls.attachMedia(video);

          this.hls.on(Hls.Events.ERROR, (event: any, data: any) => {
            if (data.fatal) {
              switch (data.type) {
                case Hls.ErrorTypes.NETWORK_ERROR:
                  console.warn('HLS Network Error, trying to recover...', data);
                  this.hls?.startLoad();
                  break;
                case Hls.ErrorTypes.MEDIA_ERROR:
                  console.warn('HLS Media Error, trying to recover...', data);
                  this.hls?.recoverMediaError();
                  break;
                default:
                  console.error('HLS Fatal Error, falling back to MP4', data);
                  this.fallbackToMp4(video);
                  break;
              }
            }
          });

          this.hls.on(Hls.Events.MANIFEST_PARSED, (event: any, data: any) => {
            if (this.preferHighQuality && this.hls && data.levels && data.levels.length > 0) {
              // On phones/tablets, never force renditions above 720p: 1080p/1440p streams
              // (up to ~9 Mbps) stall on mobile networks and overload mobile decoders.
              const constrained = window.matchMedia('(max-width: 1024px), (pointer: coarse)').matches;
              const maxHeight = constrained ? 720 : Infinity;
              let bestLevelIndex = -1;
              let maxQuality = -1;
              data.levels.forEach((lvl: any, index: number) => {
                if ((lvl.height || 0) > maxHeight) return;
                const quality = (lvl.height || 0) * 10000000 + (lvl.bitrate || 0);
                if (quality > maxQuality) {
                  maxQuality = quality;
                  bestLevelIndex = index;
                }
              });
              if (bestLevelIndex === -1) bestLevelIndex = 0; // only higher renditions exist: take the lowest

              if (constrained) {
                // Start at the cap but keep adaptive bitrate on, so slow networks can step down.
                this.hls.autoLevelCapping = bestLevelIndex;
                this.hls.startLevel = bestLevelIndex;
              } else {
                this.hls.startLevel = bestLevelIndex;
                this.hls.currentLevel = bestLevelIndex;
                this.hls.loadLevel = bestLevelIndex;
              }
            }
            if (this.autoplay) {
              const p = video.play();
              if (p) p.catch(() => {});
            }
          });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          // Native Safari HLS
          video.src = this.hlsUrl;
          if (this.autoplay) {
            const p = video.play();
            if (p) p.catch(() => {});
          }
        } else {
          this.fallbackToMp4(video);
        }
      } else {
        this.fallbackToMp4(video);
      }
    } finally {
      this.isInitializing = false;
    }
  }

  private fallbackToMp4(video: HTMLVideoElement) {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    const wasPlaying = !video.paused;
    if (this.fallbackMp4 && this.fallbackMp4.trim()) {
      if (this.muted) {
        video.defaultMuted = true;
        video.muted = true;
      }
      const rawUrl = this.fallbackMp4.split('#')[0];
      if (!video.src || !video.src.includes(rawUrl)) {
        video.src = this.fallbackMp4;
        video.load();
      }
      if (this.autoplay || wasPlaying) {
        const p = video.play();
        if (p) p.catch(() => {});
      }
    }
  }

  // Expose play/pause methods so parent components (like activities) can control it seamlessly
  play(): Promise<void> | void {
    if (!this.isInitialized && !this.isInitializing) {
      this.isInitialized = true;
      this.initPlayer();
    }
    if (this.videoRef?.nativeElement) {
      const video = this.videoRef.nativeElement;
      if (this.muted) {
        video.defaultMuted = true;
        video.muted = true;
      }
      const p = video.play();
      if (p) {
        return p.catch(() => {
          // Retry with muted in case browser policy blocked sound
          video.muted = true;
          video.play()?.catch(() => {});
        });
      }
    }
  }

  pause(): void {
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.pause();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.videoRef?.nativeElement) {
      this.videoRef.nativeElement.muted = muted;
    }
  }

  // Removed template-bound event handlers to prevent Zone thrashing
  
  onError(event: Event) {
    // If native playback errors (e.g. Safari HLS fails), try MP4 fallback
    if (this.videoRef?.nativeElement && !this.hls) {
       this.fallbackToMp4(this.videoRef.nativeElement);
    }
  }

  ngOnDestroy(): void {
    this.io?.disconnect();
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }
}
