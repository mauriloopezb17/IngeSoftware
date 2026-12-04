import { afterEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';

import { reiniciarMocksAdmin } from '../mocks/handlers.js';
import { SesionProvider } from '../sesion/SesionProvider.jsx';
import ActivarCuenta from './ActivarCuenta.jsx';

function montar(hash = '') {
  window.history.replaceState(null, '', `/admin/activar-cuenta${hash}`);
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <SesionProvider>
        <MemoryRouter initialEntries={['/admin/activar-cuenta']}>
          <Routes>
            <Route path="/admin/activar-cuenta" element={<ActivarCuenta />} />
            <Route path="/admin/inicio" element={<p>Panel iniciado</p>} />
            <Route path="/admin/login" element={<p>Inicio de sesión</p>} />
          </Routes>
        </MemoryRouter>
      </SesionProvider>
    </QueryClientProvider>,
  );
}

describe('ActivarCuenta', () => {
  afterEach(() => {
    reiniciarMocksAdmin();
    window.history.replaceState(null, '', '/');
  });

  it('muestra error si no hay token o si es inválido y limpia la URL', async () => {
    montar('#token=token-invalido');
    expect(window.location.hash).toBe('');
    expect(await screen.findByText(/El enlace de invitación no es válido/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a iniciar sesión' })).toBeInTheDocument();
  });

  it('permite elegir contraseña, activa la cuenta y entra al panel directamente', async () => {
    montar('#token=token-invitacion-valido');
    expect(window.location.hash).toBe('');

    expect(
      await screen.findByRole('heading', { name: 'Bienvenido/a, elige tu contraseña' }),
    ).toBeInTheDocument();

    const u = userEvent.setup({ delay: null });
    await u.type(screen.getByLabelText('Contraseña nueva'), 'MiClaveSegura-2026!');
    await u.type(screen.getByLabelText('Confirmar contraseña'), 'MiClaveSegura-2026!');
    await u.click(screen.getByRole('button', { name: 'Activar cuenta' }));

    expect(await screen.findByText('Panel iniciado')).toBeInTheDocument();
  });
});
