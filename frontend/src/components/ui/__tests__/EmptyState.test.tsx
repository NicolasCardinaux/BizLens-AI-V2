/**
 * EmptyState.test.tsx — Vitest + React Testing Library (Fase 6)
 *
 * Verifica que el componente EmptyState:
 * 1. Renderiza el title
 * 2. Renderiza la description cuando se pasa
 * 3. Renderiza la action cuando se pasa
 * 4. Funciona en modo compact
 * 5. Acepta todas las variantes de ilustración sin crashear
 * 6. Renderiza sin animación cuando noAnimation=true
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmptyState } from '../EmptyState';

// framer-motion hace animaciones asíncronas — mock para tests síncronos
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
      <div {...props}>{children}</div>
    ),
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('EmptyState', () => {
  it('renders the title', () => {
    render(<EmptyState title="Sin datos disponibles" />);
    expect(screen.getByText('Sin datos disponibles')).toBeInTheDocument();
  });

  it('renders description when provided', () => {
    render(
      <EmptyState
        title="Sin datos"
        description="Subí tu primer archivo para comenzar."
      />
    );
    expect(screen.getByText('Subí tu primer archivo para comenzar.')).toBeInTheDocument();
  });

  it('does not render description when not provided', () => {
    render(<EmptyState title="Sin datos" />);
    // Should only have the title text in the document, no extra paragraph
    expect(screen.queryByRole('paragraph')).toBeNull();
  });

  it('renders action when provided', () => {
    render(
      <EmptyState
        title="Sin datos"
        action={<button>Subir archivo</button>}
      />
    );
    expect(screen.getByRole('button', { name: 'Subir archivo' })).toBeInTheDocument();
  });

  it('renders in compact mode without crashing', () => {
    render(<EmptyState title="Compacto" compact />);
    expect(screen.getByText('Compacto')).toBeInTheDocument();
  });

  it('renders all illustration variants without crashing', () => {
    const variants = ['no-data', 'no-files', 'no-alerts', 'no-kpis', 'no-results', 'error'] as const;
    variants.forEach(variant => {
      const { unmount } = render(
        <EmptyState title="Test" illustration={variant} />
      );
      expect(screen.getByText('Test')).toBeInTheDocument();
      unmount();
    });
  });

  it('renders with noAnimation prop without crashing', () => {
    render(<EmptyState title="Sin animación" noAnimation />);
    expect(screen.getByText('Sin animación')).toBeInTheDocument();
  });
});
