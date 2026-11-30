import { Component, AfterViewInit, OnDestroy, PLATFORM_ID, inject, NgZone } from '@angular/core';
import { isPlatformBrowser, CommonModule } from '@angular/common';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Subscription } from 'rxjs';
import { SplashStateService } from '../../../../core/services/splash-state.service';
import { TourService } from '../../../../core/services/tour.service';

gsap.registerPlugin(ScrollTrigger);

// Source is 4432x2493 (16:9 landscape); Cloudinary serves pristine AVIF/WebP per browser.
const HERO_IMAGE_PATH = 'v1796064677/bridge_wallpaper_16x9_a136xl.webp';
// Dense steps so the browser can pick a width close to what it needs instead of jumping to 3840/4432.
const HERO_IMAGE_WIDTHS = [1080, 1440, 1920, 2304, 2560, 2880, 3240, 3840, 4432];

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './hero.html',
  styleUrl: './hero.css',
  host: { ngSkipHydration: 'true' },
})
export class HeroComponent implements AfterViewInit, OnDestroy {
  private platformId = inject(PLATFORM_ID);
  private ngZone = inject(NgZone);
  private splashState = inject(SplashStateService);
  private tourService = inject(TourService);
  private splashSub?: Subscription;

  heroImage(width: number): string {
    return `https://res.cloudinary.com/lrjfhrda/image/upload/f_auto,q_auto:best,w_${width}/${HERO_IMAGE_PATH}`;
  }

  readonly heroSrcset = HERO_IMAGE_WIDTHS.map(w => `${this.heroImage(w)} ${w}w`).join(', ');

  openTour(): void {
    this.tourService.openTour();
  }

  ngAfterViewInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.initHeroPoster();
      this.splashSub = this.splashState.splashComplete$.subscribe(isComplete => {
        if (isComplete) {
          this.animateEntrance();
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.splashSub?.unsubscribe();
  }

  private initHeroPoster(): void {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 768;
    const heroRotation = 0;
    const heroScale = isDesktop ? 1 : 1.14;
    const heroXPercent = isDesktop ? 0 : -4.5;
    const heroTransformOrigin = isDesktop ? 'center center' : '50% 65%';

    // Initialize the hero poster (desktop: 1.0 / mobile: 1.14 + balanced left-shift)
    gsap.set('.hero__poster', {
      scale: heroScale,
      rotation: heroRotation,
      xPercent: heroXPercent,
      x: 0,
      y: 0,
      transformOrigin: heroTransformOrigin,
      force3D: 'auto'
    });
  }

  private animateEntrance(): void {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 768;
    const heroRotation = 0;
    const heroScale = isDesktop ? 1 : 1.14;
    const heroXPercent = isDesktop ? 0 : -4.5;
    const heroScrollScale = isDesktop ? 1.05 : 1.18;
    const heroTransformOrigin = isDesktop ? 'center center' : '50% 65%';

    // Initial states for elements that wait or depend on scroll
    gsap.set(['.hero__title-sub', '.hero__title-suffix'], { opacity: 0, y: 30, scale: 0.98 });
    gsap.set('.hero__actions', { opacity: 0, y: 30, scale: 0.98 });
    gsap.set('.hero__scroll-hint', { opacity: 0 });
    // Note: .hero__poster is already established at initHeroPoster() with zero post-splash shift
    if (isDesktop) {
      gsap.set(['.btn-floating-tour', '.btn-floating-whatsapp'], { autoAlpha: 0, scale: 0.8 });
    }

    // 1. Initial Entrance Timeline
    const tl = gsap.timeline({ delay: 0.2 });
    tl.fromTo('.hero__title-brand',
      { opacity: 0, y: 30, scale: 0.98 },
      { opacity: 1, y: 0, scale: 1, duration: 2.5, ease: 'sine.out' }
    )
    .to('.hero__title-suffix',
      { opacity: 1, y: 0, scale: 1, duration: 2.5, ease: 'sine.out' },
      '<0.1'
    )
    .to('.hero__title-sub',
      { opacity: 1, y: 0, scale: 1, duration: 2.5, ease: 'sine.out' },
      '<0.1'
    );

    if (isDesktop) {
      tl.to(['.btn-floating-tour', '.btn-floating-whatsapp'],
        { autoAlpha: 1, scale: 1, duration: 1.0, ease: 'back.out(1.5)', stagger: 0.1 },
        '-=1.5'
      );
    }

    tl.to('.hero__scroll-hint',
      { opacity: 1, duration: 1.5, ease: 'sine.out' },
      '-=1.0'
    );

    // 2. Scroll-Driven Timeline (Pinning & Scrubbing)
    this.ngZone.runOutsideAngular(() => {
      setTimeout(() => {
        const scrollTl = gsap.timeline({
          scrollTrigger: {
            trigger: '.hero',
            start: 'top top',
            end: '+=100%',
            pin: true,
            scrub: 1,
            onLeave: () => {
              document.querySelector('.btn-floating-tour')?.classList.add('btn-floating-tour--scrolled');
              document.querySelector('.btn-floating-whatsapp')?.classList.add('btn-floating-whatsapp--scrolled');
            },
            onEnterBack: () => {
              document.querySelector('.btn-floating-tour')?.classList.remove('btn-floating-tour--scrolled');
              document.querySelector('.btn-floating-whatsapp')?.classList.remove('btn-floating-whatsapp--scrolled');
            }
          }
        });

        // Gentle immersive camera depth on scroll
        scrollTl.to('.hero__poster', {
          scale: heroScrollScale,
          rotation: heroRotation,
          xPercent: heroXPercent,
          x: 0,
          y: 0,
          transformOrigin: heroTransformOrigin,
          ease: 'none',
          duration: 1
        }, 0)
        
        // Fade out scroll hint when buttons start appearing
        .fromTo('.hero__scroll-hint', 
          { opacity: 1 },
          { opacity: 0, ease: 'none', duration: 0.2 },
          0.2
        )
        
        // Bring buttons up early in the scroll
        .fromTo('.hero__actions', 
          { opacity: 0, y: 30, scale: 0.98 },
          { opacity: 1, y: 0, scale: 1, ease: 'sine.out', duration: 0.4 },
          0.2
        );

        ScrollTrigger.refresh();
      }, 100);
    });
  }

  scrollTo(fragment: string, event?: Event): void {
    if (event) event.preventDefault();
    const el = document.getElementById(fragment);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }
}
