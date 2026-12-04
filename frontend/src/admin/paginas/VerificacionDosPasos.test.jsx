import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api } from '../../mocks/api.js';
import { server } from '../../mocks/server.js';
import { crearQueryClient } from '../../services/queryClient.js';
import AvisoSesion from '../componentes/AvisoSesion.jsx';
import MiCuenta from '../cuenta/MiCuenta.jsx';
import { reiniciarMocksAdmin } from '../mocks/handlers.js';
import { guardarSesionMock } from '../mocks/sesionMock.js';
import { CONTRASENA_DESARROLLO, crearSesion, usuariosSeed } from '../mocks/usuarios.js';
import { CLAVE_SESION_VENCIDA } from '../sesion/api.js';
import { SesionProvider } from '../sesion/SesionProvider.jsx';
import { ProveedorToasts } from '../ui/index.js';
import InicioSesion from './InicioSesion.jsx';

function renderConRuta(rutaInicial, queryClient = crearQueryClient()) {
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <SesionProvider>
          <ProveedorToasts>
            <MemoryRouter initialEntries={[rutaInicial]}>
              <Routes>
                <Route path="/admin/login" element={<InicioSesion />} />
                <Route path="/admin/inicio" element={<p>Panel inicio</p>} />
                <Route
                  path="/admin/mi-cuenta"
                  element={
                    <>
                      <MiCuenta />
                      <AvisoSesion />
                    </>
                  }
                />
              </Routes>
            </MemoryRouter>
          </ProveedorToasts>
        </SesionProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('verificación en dos pasos en el panel', () => {
  beforeEach(() => {
    reiniciarMocksAdmin();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('permite activar y desactivar la verificación en Mi cuenta, y oculta desactivar si es exigida', async () => {
    const user = userEvent.setup();
    const usuario = usuariosSeed[2]; // Secretaría
    guardarSesionMock(crearSesion(usuario));

    const { unmount } = renderConRuta('/admin/mi-cuenta');

    const insigniaDesactivada = await screen.findByText('Desactivada');
    expect(insigniaDesactivada).toBeVisible();
    expect(insigniaDesactivada).toHaveClass('bg-sand/70');
    await user.click(screen.getByRole('button', { name: 'Activar' }));

    expect(await screen.findByText(/Te enviamos un código de 6 dígitos a/)).toBeVisible();
    const inputCodigo = screen.getByLabelText('Código de verificación');
    expect(inputCodigo).toHaveAttribute('inputmode', 'numeric');
    expect(inputCodigo).toHaveAttribute('autocomplete', 'one-time-code');

    await user.click(inputCodigo);
    await user.paste('123 456');
    expect(inputCodigo).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: 'Confirmar activación' }));

    const insigniaActiva = await screen.findByText('Activa');
    expect(insigniaActiva).toBeVisible();
    expect(insigniaActiva).toHaveClass('bg-success-soft');

    // Desactivar pidiendo contraseña.
    await user.click(screen.getByRole('button', { name: 'Desactivar' }));
    await user.type(screen.getByLabelText('Contraseña actual', { selector: 'input[name="contrasenaDesactivar"]' }), CONTRASENA_DESARROLLO);
    await user.click(screen.getByRole('button', { name: 'Confirmar desactivación' }));

    expect(await screen.findByText('Desactivada')).toBeVisible();
    unmount();

    // Cuando es exigida por el administrador, no hay botón de desactivar.
    guardarSesionMock(
      crearSesion({ ...usuario, dosPasos: { activa: true, exigida: true } }),
    );
    renderConRuta('/admin/mi-cuenta');
    const insigniaExigida = await screen.findByText('Exigida por el administrador');
    expect(insigniaExigida).toBeVisible();
    expect(insigniaExigida).toHaveClass('bg-success-soft');
    expect(screen.queryByRole('button', { name: 'Desactivar' })).toBeNull();
  });

  it('pide el código en InicioSesion (202 -> verificar -> inicio) y permite volver', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json(
          {
            datos: {
              requiereCodigo: true,
              correoParcial: 'se•••@parroquia.test',
              expiraEn: '2026-12-04T10:10:00-04:00',
            },
          },
          { status: 202 },
        ),
      ),
      http.post(api('/auth/login/verificar'), async ({ request }) => {
        const { codigo } = await request.json();
        if (codigo !== '123456') {
          return HttpResponse.json(
            {
              error: {
                codigo: 'VALIDACION',
                mensaje: 'Los datos enviados no son válidos.',
                detalles: [{ campo: 'codigo', mensaje: 'El código no es correcto.' }],
              },
            },
            { status: 400 },
          );
        }
        const sesion = crearSesion(usuariosSeed[2]);
        guardarSesionMock(sesion);
        return HttpResponse.json({ datos: sesion });
      }),
      http.post(api('/auth/login/reenviar-codigo'), () => new HttpResponse(null, { status: 204 })),
    );

    renderConRuta('/admin/login');
    await user.type(await screen.findByLabelText('Correo electrónico'), 'secretaria@parroquia.test');
    await user.type(screen.getByLabelText('Contraseña', { exact: true }), CONTRASENA_DESARROLLO);
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByText('se•••@parroquia.test')).toBeVisible();

    // Código incorrecto muestra el error.
    await user.type(screen.getByLabelText('Código de verificación'), '000000');
    await user.click(screen.getByRole('button', { name: 'Verificar código' }));
    expect(await screen.findByText('El código no es correcto.')).toBeVisible();

    // Reenviar código activa cuenta regresiva.
    await user.click(screen.getByRole('button', { name: 'Reenviar código' }));
    expect(await screen.findByRole('button', { name: /Reenviar código \(\d+ s\)/ })).toBeDisabled();

    // Código correcto pegado con espacios y guiones entra al panel.
    const campoCodigoLogin = screen.getByLabelText('Código de verificación');
    await user.clear(campoCodigoLogin);
    await user.click(campoCodigoLogin);
    await user.paste('123-456');
    expect(campoCodigoLogin).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: 'Verificar código' }));

    expect(await screen.findByText('Panel inicio')).toBeVisible();
  });

  it('AvisoSesion pide el código en la misma pantalla al renovar una sesión con dos pasos', async () => {
    const user = userEvent.setup();
    const sesion = crearSesion({
      ...usuariosSeed[2],
      dosPasos: { activa: true, exigida: false },
    });
    guardarSesionMock(sesion);

    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json(
          {
            datos: {
              requiereCodigo: true,
              correoParcial: 'se•••@parroquia.test',
              expiraEn: '2026-12-04T10:10:00-04:00',
            },
          },
          { status: 202 },
        ),
      ),
      http.post(api('/auth/login/verificar'), () => {
        const renovada = crearSesion({
          ...usuariosSeed[2],
          dosPasos: { activa: true, exigida: false },
        });
        guardarSesionMock(renovada);
        return HttpResponse.json({ datos: renovada });
      }),
    );

    const queryClient = crearQueryClient();
    queryClient.setQueryData(CLAVE_SESION_VENCIDA, true);
    renderConRuta('/admin/mi-cuenta', queryClient);

    expect(await screen.findByText('Tu sesión venció.')).toBeVisible();
    await user.type(
      screen.getByLabelText(`Contraseña de ${usuariosSeed[2].correo}`),
      CONTRASENA_DESARROLLO,
    );
    await user.click(screen.getByRole('button', { name: 'Volver a entrar' }));

    // Pide el código sin salir de la pantalla.
    expect(await screen.findByText('se•••@parroquia.test')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();

    const campoCodigoAviso = screen.getByLabelText('Código de verificación');
    await user.click(campoCodigoAviso);
    await user.paste('123 456');
    expect(campoCodigoAviso).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: 'Verificar código' }));

    expect(await screen.findByText(/Sesión renovada\./)).toBeVisible();
  });
});
