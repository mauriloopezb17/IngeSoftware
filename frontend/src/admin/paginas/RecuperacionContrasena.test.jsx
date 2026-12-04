import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api } from '../../mocks/api.js';
import { server } from '../../mocks/server.js';
import { crearQueryClient } from '../../services/queryClient.js';
import { reiniciarMocksAdmin } from '../mocks/handlers.js';
import { SesionProvider } from '../sesion/SesionProvider.jsx';
import { ProveedorToasts } from '../ui/index.js';
import InicioSesion from './InicioSesion.jsx';
import RecuperarContrasena from './RecuperarContrasena.jsx';
import RestablecerContrasena from './RestablecerContrasena.jsx';

function renderConRuta(rutaInicial) {
  const queryClient = crearQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <SesionProvider>
        <ProveedorToasts>
          <MemoryRouter initialEntries={[rutaInicial]}>
            <Routes>
              <Route path="/admin/login" element={<InicioSesion />} />
              <Route path="/admin/recuperar-contrasena" element={<RecuperarContrasena />} />
              <Route path="/admin/restablecer-contrasena" element={<RestablecerContrasena />} />
            </Routes>
          </MemoryRouter>
        </ProveedorToasts>
      </SesionProvider>
    </QueryClientProvider>,
  );
}

describe('recuperación de contraseña en el panel', () => {
  beforeEach(() => {
    reiniciarMocksAdmin();
    window.location.hash = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  it('muestra el enlace "¿Olvidaste tu contraseña?" en InicioSesion', async () => {
    renderConRuta('/admin/login');
    const enlace = await screen.findByRole('link', { name: '¿Olvidaste tu contraseña?' });
    expect(enlace).toHaveAttribute('href', '/admin/recuperar-contrasena');
  });

  it('permite solicitar la recuperación y muestra el mensaje genérico con enlace de vuelta', async () => {
    const user = userEvent.setup();
    renderConRuta('/admin/recuperar-contrasena');

    await user.type(screen.getByLabelText('Correo electrónico'), 'secretaria@parroquia.test');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }));

    expect(await screen.findByText(/Si el correo está registrado/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Volver a iniciar sesión' })).toHaveAttribute(
      'href',
      '/admin/login',
    );
  });

  it('muestra mensajes claros para 503 y 429 en RecuperarContrasena', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/recuperar-contrasena'), () =>
        HttpResponse.json(
          { error: { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'Sin correo', detalles: [] } },
          { status: 503 },
        ),
      ),
    );

    renderConRuta('/admin/recuperar-contrasena');
    await user.type(screen.getByLabelText('Correo electrónico'), 'secretaria@parroquia.test');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }));

    expect(
      await screen.findByText(/El envío de correos no está configurado\. Pide al administrador/),
    ).toBeVisible();

    server.use(
      http.post(api('/auth/recuperar-contrasena'), () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'DEMASIADAS_SOLICITUDES',
              mensaje: 'Demasiados intentos fallidos. Vuelve a intentarlo en 15 minutos.',
              detalles: [],
            },
          },
          { status: 429, headers: { 'Retry-After': '900' } },
        ),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }));
    expect(
      await screen.findByText('Demasiados intentos fallidos. Vuelve a intentarlo en 15 minutos.'),
    ).toBeVisible();
  });

  it('lee el token del hash, lo borra de la URL, valida las contraseñas y completa el cambio', async () => {
    const user = userEvent.setup();
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    window.location.hash = '#token=token-valido-demo';

    renderConRuta('/admin/restablecer-contrasena');

    await waitFor(() => {
      expect(replaceSpy).toHaveBeenCalled();
    });

    const campoNueva = await screen.findByLabelText('Contraseña nueva');
    const campoConfirmacion = screen.getByLabelText('Confirmar contraseña');
    expect(screen.getByText('Mínimo 10 caracteres.')).toBeVisible();

    // Prueba validación local: contraseñas distintas.
    await user.type(campoNueva, 'ContrasenaValida123');
    await user.type(campoConfirmacion, 'OtraContrasena123');
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeVisible();

    // Prueba mostrar/ocultar y envío exitoso.
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña nueva' }));
    expect(campoNueva).toHaveAttribute('type', 'text');

    await user.clear(campoConfirmacion);
    await user.type(campoConfirmacion, 'ContrasenaValida123');
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    expect(
      await screen.findByText('Tu contraseña se cambió. Ya puedes iniciar sesión.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/admin/login',
    );
  });

  it('muestra aviso y botón "Pedir un enlace nuevo" cuando el token venció o no existe', async () => {
    window.location.hash = '#token=token-vencido';
    renderConRuta('/admin/restablecer-contrasena');

    expect(await screen.findByText(/El enlace no es válido o ya venció/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toHaveAttribute(
      'href',
      '/admin/recuperar-contrasena',
    );
  });
});
