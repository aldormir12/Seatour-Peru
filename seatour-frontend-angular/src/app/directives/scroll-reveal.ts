import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input, NgZone, numberAttribute, PLATFORM_ID } from '@angular/core';

/** Opt-in, one-shot enhancement. Content is visible until observation is available. */
@Directive({ selector: '[appScrollReveal]', standalone: true })
export class ScrollReveal {
  readonly scrollRevealIndex = input(0, { transform: numberAttribute });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    afterNextRender(() => this.zone.runOutsideAngular(() => this.observe()));
  }

  private observe(): void {
    const element = this.element;
    if (this.destroyRef.destroyed || typeof IntersectionObserver === 'undefined'
      || typeof window.matchMedia !== 'function'
      || element.closest('[data-entrada-seccion], .cliente-contenido-entrada, .cliente-seccion')) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Leave the initial viewport (and restored scroll positions) to EntradaSeccion.
    // In particular, never hide the first available actions or newly loaded visible cards.
    if (motion.matches || element.getBoundingClientRect().top < window.innerHeight) return;

    let observer: IntersectionObserver | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      observer?.disconnect();
      clearTimeout(timeout);
      element.classList.remove('seatour-reveal-pending', 'seatour-reveal-entering');
      element.style.removeProperty('--seatour-reveal-delay');
      motion.removeEventListener('change', onMotion);
      element.removeEventListener('focusin', finish);
      element.removeEventListener('pointerdown', finish);
      element.removeEventListener('animationend', onEnd);
    };
    const onMotion = () => { if (motion.matches) finish(); };
    const onEnd = (event: AnimationEvent) => {
      if (event.target === element && event.animationName === 'seatour-scroll-reveal') finish();
    };

    try {
      observer = new IntersectionObserver(entries => {
        if (finished || !entries.some(entry => entry.isIntersecting)) return;
        observer?.disconnect();
        if (motion.matches || element.contains(document.activeElement)) { finish(); return; }
        const index = Number.isFinite(this.scrollRevealIndex()) ? this.scrollRevealIndex() : 0;
        const delay = Math.min(210, Math.max(0, index) * 70);
        element.style.setProperty('--seatour-reveal-delay', `${delay}ms`);
        element.classList.remove('seatour-reveal-pending');
        element.classList.add('seatour-reveal-entering');
        // CSS may be unavailable or overridden; animation completion never gates content.
        if (!getComputedStyle(element).animationName.split(',').map(name => name.trim()).includes('seatour-scroll-reveal')) {
          finish(); return;
        }
        timeout = setTimeout(finish, 450 + delay + 80);
      }, { threshold: 0, rootMargin: '0px 0px 24px 0px' });
      motion.addEventListener('change', onMotion);
      element.addEventListener('focusin', finish);
      element.addEventListener('pointerdown', finish);
      element.addEventListener('animationend', onEnd);
      observer.observe(element);
      element.classList.add('seatour-reveal-pending');
    } catch {
      finish();
    }
    this.destroyRef.onDestroy(finish);
  }
}
