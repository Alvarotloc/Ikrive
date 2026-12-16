import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './button';

describe('Button', () => {
  it('outlines the accent variant with an inset ring that takes no layout space', () => {
    render(<Button variant="accent">Crear token</Button>);
    const button = screen.getByRole('button', { name: 'Crear token' });

    expect(button).toHaveClass('inset-ring', 'inset-ring-accent-strong');
    // A border would make it 2px taller and wider than the default variant next to it.
    expect(button.className).not.toMatch(/(^|\s)border(\s|$)/);
  });

  it('keeps the other variants without the ring', () => {
    render(<Button>Guardar</Button>);

    expect(screen.getByRole('button', { name: 'Guardar' })).not.toHaveClass('inset-ring');
  });
});
