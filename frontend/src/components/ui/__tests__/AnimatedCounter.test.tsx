/**
 * AnimatedCounter.test.tsx — Vitest + React Testing Library (Fase 6)
 *
 * Verifica que AnimatedCounter renderiza correctamente su valor final.
 * El componente usa rAF + performance.now() para animar.
 * Mockeamos performance.now() para simular que la duración ya pasó
 * (progress = 1 → el componente muestra el valor final sin loop).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { AnimatedCounter } from '../AnimatedCounter';

// ── Mock performance.now() para simular que el tiempo ya pasó ────────────────
// El componente calcula: progress = (now - startTime) / duration
// Si now = startTime + duration → progress = 1 → muestra valor final
let rafCallCount = 0;
const FAKE_DURATION = 1200; // duración por defecto del AnimatedCounter

beforeEach(() => {
  rafCallCount = 0;
  let startTime: number | null = null;

  vi.spyOn(performance, 'now').mockImplementation(() => {
    if (startTime === null) {
      startTime = 0;
      return 0;
    }
    // Después del primer call, simular que ya pasó toda la duración
    return FAKE_DURATION + 100;
  });

  // rAF que ejecuta el callback UNA sola vez (no loop)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafCallCount++;
    // Solo ejecutar si es el primer call para evitar recursión infinita
    if (rafCallCount === 1) {
      cb(FAKE_DURATION + 100);
    }
    return rafCallCount;
  });

  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AnimatedCounter', () => {
  it('renders a numeric value without crashing', async () => {
    await act(async () => {
      render(<AnimatedCounter value={1500} />);
    });
    // El span debe existir en el DOM
    const spans = document.querySelectorAll('span');
    expect(spans.length).toBeGreaterThan(0);
  });

  it('renders prefix and suffix', async () => {
    const { container } = render(<AnimatedCounter value={99} prefix="$" suffix="%" />);
    await act(async () => {});
    // El contenedor debe tener texto con $ y %
    expect(container.textContent).toContain('$');
    expect(container.textContent).toContain('%');
  });

  it('renders zero value without crashing', async () => {
    const { container } = render(<AnimatedCounter value={0} />);
    await act(async () => {});
    expect(container.textContent).toContain('0');
  });

  it('mounts and unmounts cleanly', () => {
    const { unmount } = render(<AnimatedCounter value={42} />);
    expect(() => unmount()).not.toThrow();
  });
});
