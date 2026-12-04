import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';

import { clienteHttp } from '../../services/clienteHttp.js';
import { queryClient } from '../../services/queryClient.js';
import AdminApp from '../AdminApp.jsx';
import { reiniciarMocksContenido } from '../contenido/mocks/handlers.js';
import { reiniciarMocksAdmin } from '../mocks/handlers.js';
import { CONTRASENA_DESARROLLO } from '../mocks/usuarios.js';
import { SesionProvider } from '../sesion/SesionProvider.jsx';
import { ProveedorToasts } from '../ui/index.js';
import MiCuenta from './MiCuenta.jsx';

const entrar = (rol = 'secretaria') =>
  clienteHttp.post('/auth/login', {
    correo: `${rol}@parroquia.test`,
    contrasena: CONTRASENA_DESARROLLO,
  });

function montarMiCuenta() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <ProveedorToasts>
        <SesionProvider>
          <MemoryRouter initialEntries={['/admin/mi-cuenta']}>
            <MiCuenta />
          </MemoryRouter>
        </SesionProvider>
      </ProveedorToasts>
    </QueryClientProvider>,
  );
}

function montarPanel(rutaInicial = '/admin/inicio') {
  queryClient.clear();
  return render(
    <MemoryRouter initialEntries={[rutaInicial]}>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('página Mi cuenta', () => {
  beforeEach(() => {
    reiniciarMocksAdmin();
    reiniciarMocksContenido();
  });

  afterEach(() => {
    reiniciarMocksAdmin();
    reiniciarMocksContenido();
  });

  it('muestra datos editables y solo lectura, y guarda nombre y teléfono', async () => {
    await entrar('secretaria');
    montarMiCuenta();
    const u = userEvent.setup({ delay: null });

    await screen.findByText('secretaria@parroquia.test');
    const seccionDatos = screen.getByRole('region', { name: 'Tus datos' });
    expect(within(seccionDatos).getByText('secretaria@parroquia.test')).toBeInTheDocument();
    expect(within(seccionDatos).getByText('Secretaria parroquial (de ejemplo)')).toBeInTheDocument();
    expect(within(seccionDatos).getByText('Para cambiar estos datos, pide al administrador.')).toBeInTheDocument();

    const campoNombre = within(seccionDatos).getByLabelText('Nombre completo');
    const campoTel = within(seccionDatos).getByLabelText('Teléfono');
    await u.clear(campoNombre);
    await u.type(campoNombre, 'María Elena Quispe');
    await u.clear(campoTel);
    await u.type(campoTel, '123');
    await u.click(within(seccionDatos).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await within(seccionDatos).findByText(/Escribe un número de 7 a 15 dígitos/i),
    ).toBeInTheDocument();

    await u.clear(campoTel);
    await u.type(campoTel, '+591 7123-4567');
    await u.click(within(seccionDatos).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Tus datos se guardaron.')).toBeInTheDocument();
    expect(campoTel).toHaveValue('+59171234567');
  }, 15000);

  it('cambia la contraseña con validación, mostrar/ocultar y manejo de 429', async () => {
    await entrar('marketing');
    montarMiCuenta();
    const u = userEvent.setup({ delay: null });

    const seccionPass = await screen.findByRole('region', { name: 'Contraseña' });
    const actual = within(seccionPass).getByLabelText('Contraseña actual');
    const nueva = within(seccionPass).getByLabelText('Nueva contraseña');
    const confirmar = within(seccionPass).getByLabelText('Confirmar nueva contraseña');

    // Mostrar/ocultar contraseña nueva
    expect(nueva).toHaveAttribute('type', 'password');
    await u.click(within(seccionPass).getByRole('button', { name: 'Mostrar nueva contraseña' }));
    expect(nueva).toHaveAttribute('type', 'text');

    // Confirmación distinta
    await u.type(actual, CONTRASENA_DESARROLLO);
    await u.type(nueva, 'Clave-Segura-2026!');
    await u.type(confirmar, 'Otra-Clave-2026!');
    await u.click(within(seccionPass).getByRole('button', { name: 'Cambiar contraseña' }));
    expect(within(seccionPass).getByText('Las contraseñas no coinciden.')).toBeInTheDocument();

    // Contraseña actual incorrecta -> 400 del servidor; al 5º fallo -> 429
    await u.clear(actual);
    await u.type(actual, 'Incorrecta123!');
    await u.clear(confirmar);
    await u.type(confirmar, 'Clave-Segura-2026!');
    await u.click(within(seccionPass).getByRole('button', { name: 'Cambiar contraseña' }));
    expect(
      await within(seccionPass).findByText('La contraseña actual es incorrecta.'),
    ).toBeInTheDocument();

    for (let i = 0; i < 4; i++) {
      await u.click(within(seccionPass).getByRole('button', { name: 'Cambiar contraseña' }));
    }
    await u.click(within(seccionPass).getByRole('button', { name: 'Cambiar contraseña' }));
    expect(await within(seccionPass).findByRole('alert')).toHaveTextContent(
      /Demasiados intentos fallidos/i,
    );
  }, 15000);

  it('el cambio de contraseña exitoso limpia los campos y muestra confirmación', async () => {
    await entrar('parroco');
    montarMiCuenta();
    const u = userEvent.setup({ delay: null });

    const seccionPass = await screen.findByRole('region', { name: 'Contraseña' });
    await u.type(within(seccionPass).getByLabelText('Contraseña actual'), CONTRASENA_DESARROLLO);
    await u.type(within(seccionPass).getByLabelText('Nueva contraseña'), 'Clave-Parroco-2026!');
    await u.type(
      within(seccionPass).getByLabelText('Confirmar nueva contraseña'),
      'Clave-Parroco-2026!',
    );
    await u.click(within(seccionPass).getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await screen.findByText('Tu contraseña se cambió.')).toBeInTheDocument();
    expect(within(seccionPass).getByLabelText('Contraseña actual')).toHaveValue('');
  });

  it('el Coordinador abre Mi cuenta desde el menú lateral y ve sus grupos asignados sin "sin permiso"', async () => {
    await entrar('coordinador');
    montarPanel('/admin/inicio');
    const u = userEvent.setup({ delay: null });

    const enlaceMenu = await screen.findByRole('link', { name: 'Mi cuenta' });
    await u.click(enlaceMenu);

    expect(await screen.findByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument();
    expect(screen.queryByText(/sin permiso/i)).not.toBeInTheDocument();
    expect(screen.getByText('Grupos asignados')).toBeInTheDocument();
    expect(screen.getByText('Monaguillos')).toBeInTheDocument();
  });
});
