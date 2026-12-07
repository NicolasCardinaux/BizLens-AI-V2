/**
 * Button.test.tsx — Vitest + React Testing Library (Fase 6)
 *
 * Verifica que el componente Button:
 * 1. Renderiza el texto de los children
 * 2. Llama onClick cuando se hace click
 * 3. No llama onClick cuando está disabled
 * 4. Muestra spinner cuando loading=true
 * 5. Aplica fullWidth correctamente
 * 6. Acepta variantes sin crashear
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from '../Button';

describe('Button', () => {
  it('renders children text', () => {
    render(<Button>Guardar</Button>);
    expect(screen.getByText('Guardar')).toBeInTheDocument();
  });

  it('calls onClick when clicked', () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick}>Click me</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onClick when disabled', () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick} disabled>Disabled</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('does NOT call onClick when loading', () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick} loading>Loading</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('renders a spinner when loading', () => {
    render(<Button loading>Cargando</Button>);
    // Lucide renders an svg with the loader class
    const btn = screen.getByRole('button');
    expect(btn.querySelector('svg')).toBeInTheDocument();
  });

  it('renders all variants without crashing', () => {
    const variants = ['primary', 'secondary', 'danger', 'ghost', 'shimmer'] as const;
    variants.forEach(variant => {
      const { unmount } = render(<Button variant={variant}>Test</Button>);
      expect(screen.getByRole('button')).toBeInTheDocument();
      unmount();
    });
  });

  it('applies fullWidth class when fullWidth=true', () => {
    render(<Button fullWidth>Full</Button>);
    expect(screen.getByRole('button').className).toContain('w-full');
  });
});
