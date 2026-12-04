import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import MarkdownBasico from './MarkdownBasico.jsx';

describe('MarkdownBasico', () => {
  it('renderiza párrafos, listas, negritas, código en línea y tablas simples', () => {
    const md = [
      'Texto con **negrita** y `codigo`.',
      '',
      '- Primer punto',
      '- Segundo punto',
      '',
      '| Código | Detalle |',
      '| --- | --- |',
      '| `400` | Validación |',
    ].join('\n');

    render(<MarkdownBasico contenido={md} />);

    expect(screen.getByText('negrita').tagName).toBe('STRONG');
    expect(screen.getByText('codigo').tagName).toBe('CODE');
    expect(screen.getByText('Primer punto')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Validación')).toBeInTheDocument();
  });

  it('une las líneas con sangría al elemento de la lista y deja fuera el párrafo que sigue', () => {
    const md = [
      '- Fechas con zona horaria',
      '  (`America/La_Paz`), en ISO 8601.',
      '- Segundo punto',
      'Párrafo aparte.',
    ].join('\n');
    render(<MarkdownBasico contenido={md} />);

    const elementos = screen.getAllByRole('listitem');
    expect(elementos.map((el) => el.textContent)).toEqual([
      'Fechas con zona horaria (America/La_Paz), en ISO 8601.',
      'Segundo punto',
    ]);
    expect(screen.getByText('Párrafo aparte.').closest('li')).toBeNull();
  });

  it('acepta solo enlaces http(s) con rel="noopener noreferrer" y bloquea esquemas inseguros', () => {
    const md = 'Visita [el sitio](https://ejemplo.org) o [peligro](javascript:alert(1)).';
    render(<MarkdownBasico contenido={md} />);

    const enlace = screen.getByRole('link', { name: 'el sitio' });
    expect(enlace).toHaveAttribute('href', 'https://ejemplo.org');
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.queryByRole('link', { name: 'peligro' })).not.toBeInTheDocument();
    expect(screen.getByText('peligro')).toBeInTheDocument();
  });

  it('no inyecta HTML literal', () => {
    const { container } = render(<MarkdownBasico contenido={'<script>alert(1)</script> <img src=x onerror=alert(1)>'} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});
