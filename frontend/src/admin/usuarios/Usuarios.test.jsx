import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';

import { api } from '../../mocks/api.js';
import { server } from '../../mocks/server.js';

import { clienteHttp } from '../../services/clienteHttp.js';
import { reiniciarMocksContenido } from '../contenido/mocks/handlers.js';
import { reiniciarMocksAdmin } from '../mocks/handlers.js';
import { CONTRASENA_DESARROLLO } from '../mocks/usuarios.js';
import { SesionProvider } from '../sesion/SesionProvider.jsx';
import { ProveedorToasts } from '../ui/index.js';
import Usuarios from './Usuarios.jsx';

const entrar = (rol = 'admin') =>
  clienteHttp.post('/auth/login', {
    correo: `${rol}@parroquia.test`,
    contrasena: CONTRASENA_DESARROLLO,
  });

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <ProveedorToasts>
        <SesionProvider>
          <MemoryRouter initialEntries={['/admin/usuarios']}>
            <Usuarios />
          </MemoryRouter>
        </SesionProvider>
      </ProveedorToasts>
    </QueryClientProvider>,
  );
}

describe('gestión de usuarios', () => {
  beforeEach(() => {
    reiniciarMocksAdmin();
    reiniciarMocksContenido();
  });

  afterEach(() => {
    reiniciarMocksAdmin();
    reiniciarMocksContenido();
  });

  it('lista los 4 usuarios de desarrollo, filtra por rol y crea un usuario nuevo', async () => {
    await entrar('admin');
    montar();
    const u = userEvent.setup({ delay: null });

    const lista = await screen.findByRole('table', { name: 'Usuarios' });
    expect(within(lista).getByText('admin@parroquia.test')).toBeInTheDocument();
    expect(within(lista).getByText('parroco@parroquia.test')).toBeInTheDocument();
    expect(within(lista).getByText('secretaria@parroquia.test')).toBeInTheDocument();
    expect(within(lista).getByText('marketing@parroquia.test')).toBeInTheDocument();

    // Crear nuevo usuario con validación de contraseña < 10 y correo repetido
    await u.click(screen.getByRole('button', { name: /Nuevo usuario/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo usuario' });
    expect(within(dialogo).getByRole('group', { name: 'Datos de la persona' })).toBeInTheDocument();
    expect(within(dialogo).getByRole('group', { name: 'Acceso al panel' })).toBeInTheDocument();
    expect(
      within(dialogo).getByText(
        'Gestiona avisos, calendario, horarios, proclamas, boletines y páginas.',
      ),
    ).toBeInTheDocument();

    await u.type(within(dialogo).getByLabelText('Nombre completo'), 'María Elena Quispe');
    await u.type(within(dialogo).getByLabelText('Correo electrónico'), 'ADMIN@parroquia.test');
    await u.type(within(dialogo).getByLabelText('Teléfono'), ' +591 7123-4567 ');
    await u.type(within(dialogo).getByLabelText('Cargo'), 'Secretaria de prueba');
    await u.click(within(dialogo).getByLabelText(/Escribir una contraseña inicial/));
    await u.type(within(dialogo).getByLabelText('Contraseña inicial'), 'corta');
    await u.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));
    expect(await within(dialogo).findByText(/al menos 10 caracteres/i)).toBeInTheDocument();

    await u.clear(within(dialogo).getByLabelText('Contraseña inicial'));
    await u.type(within(dialogo).getByLabelText('Contraseña inicial'), 'Temporal-Obrajes-2026');
    await u.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent(/Ya existe un usuario/i);

    await u.clear(within(dialogo).getByLabelText('Correo electrónico'));
    await u.type(
      within(dialogo).getByLabelText('Correo electrónico'),
      'secretaria.obrajes@parroquia.test',
    );
    await u.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('María Elena Quispe')).toBeInTheDocument();
    expect(screen.getAllByText(/Secretaria de prueba/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Tel: \+59171234567/)).toBeInTheDocument();

    // Filtro por rol
    await u.selectOptions(screen.getByLabelText('Rol'), 'MARKETING');
    const listaFiltrada = await screen.findByRole('table', { name: 'Usuarios' });
    expect(within(listaFiltrada).getByText('marketing@parroquia.test')).toBeInTheDocument();
    expect(within(listaFiltrada).queryByText('María Elena Quispe')).not.toBeInTheDocument();
  }, 15000);

  it('edita rol/sede, desactiva, restablece contraseña y bloquea desactivar al último Administrador', async () => {
    await entrar('admin');
    montar();
    const u = userEvent.setup({ delay: null });

    await screen.findByRole('table', { name: 'Usuarios' });

    // No se puede desactivar ni quitar rol al propio / último Administrador
    await u.click(screen.getByRole('button', { name: 'Desactivar a Administrador (desarrollo)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No puedes desactivar tu propia cuenta/i);

    await u.click(screen.getByRole('button', { name: 'Editar a Administrador (desarrollo)' }));
    const dialogoAdmin = await screen.findByRole('dialog', {
      name: 'Editar usuario «Administrador (desarrollo)»',
    });
    await u.selectOptions(within(dialogoAdmin).getByLabelText('Rol'), 'PARROCO');
    await u.click(within(dialogoAdmin).getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(dialogoAdmin).findByRole('alert')).toHaveTextContent(
      /No puedes quitarte el rol de Administrador/i,
    );
    await u.click(within(dialogoAdmin).getByRole('button', { name: 'Cancelar' }));

    // Editar y desactivar/activar otro usuario
    await u.click(screen.getByRole('button', { name: 'Desactivar a Marketing (desarrollo)' }));
    expect(
      await screen.findByText(/Se desactivó la cuenta de «Marketing \(desarrollo\)»/),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Activar a Marketing (desarrollo)' }),
    ).toBeInTheDocument();

    // Restablecer contraseña
    await u.click(
      screen.getByRole('button', { name: 'Restablecer contraseña de Secretaría (desarrollo)' }),
    );
    const dialogoPass = await screen.findByRole('dialog', {
      name: 'Restablecer contraseña de «Secretaría (desarrollo)»',
    });
    await u.type(within(dialogoPass).getByLabelText('Nueva contraseña'), 'NuevaClaveSegura2026!');
    await u.click(within(dialogoPass).getByRole('button', { name: 'Restablecer contraseña' }));
    expect(
      await screen.findByText(/Se restableció la contraseña de «Secretaría \(desarrollo\)»/),
    ).toBeInTheDocument();
  }, 15000);

  it('el endpoint responde 403 si intenta acceder un rol sin usuarios.gestionar ni usuarios.exportar', async () => {
    await entrar('secretaria');
    await expect(clienteHttp.get('/admin/usuarios')).rejects.toMatchObject({
      estado: 403,
      codigo: 'SIN_PERMISO',
    });
  });

  it('el párroco puede consultar usuarios de su sede pero no crear ni modificar', async () => {
    await entrar('parroco');
    const respuesta = await clienteHttp.get('/admin/usuarios');
    expect(respuesta.datos.length).toBeGreaterThan(0);
    await expect(
      clienteHttp.post('/admin/usuarios', {
        nombreCompleto: 'Intento',
        correo: 'intento@parroquia.test',
        rol: 'SECRETARIA',
        sedeId: 1,
        contrasena: 'ClaveSegura2026!',
      }),
    ).rejects.toMatchObject({
      estado: 403,
      codigo: 'SIN_PERMISO',
    });
  });

  it('la lista trae la paginación en la raíz, como la API (convenciones §3)', async () => {
    await entrar('admin');
    const respuesta = await clienteHttp.get('/admin/usuarios', { parametros: { porPagina: 2 } });
    expect(respuesta.paginacion).toEqual({ pagina: 1, porPagina: 2, total: 5, totalPaginas: 3 });
    expect(respuesta).not.toHaveProperty('meta');
  });

  it('permite asignar grupos al crear un Coordinador de grupo', async () => {
    await entrar('admin');
    montar();
    const u = userEvent.setup({ delay: null });

    await screen.findByRole('table', { name: 'Usuarios' });
    await u.click(screen.getByRole('button', { name: /Nuevo usuario/ }));

    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo usuario' });
    await u.type(within(dialogo).getByLabelText('Nombre completo'), 'Lucía Coordinadora');
    await u.type(within(dialogo).getByLabelText('Correo electrónico'), 'lucia@parroquia.test');
    await u.selectOptions(within(dialogo).getByLabelText('Rol'), 'COORDINADOR');

    const grupoCheck = await within(dialogo).findByLabelText('Monaguillos');
    await u.click(grupoCheck);
    await u.click(within(dialogo).getByLabelText(/Escribir una contraseña inicial/));
    await u.type(within(dialogo).getByLabelText('Contraseña inicial'), 'Clave-Segura-2026');
    await u.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('Lucía Coordinadora')).toBeInTheDocument();
  });

  it('muestra la paginación cuando hay más de una página', async () => {
    await entrar('admin');
    const original = (await clienteHttp.get('/admin/usuarios')).datos;
    server.use(
      http.get(api('/admin/usuarios'), ({ request }) => {
        const pagina = Number(new URL(request.url).searchParams.get('pagina') ?? 1);
        return HttpResponse.json({
          datos: pagina === 1 ? original.slice(0, 2) : original.slice(2),
          paginacion: { pagina, porPagina: 2, total: 4, totalPaginas: 2 },
        });
      }),
    );
    montar();
    const u = userEvent.setup({ delay: null });

    const paginacion = await screen.findByRole('navigation', { name: 'Paginación de usuarios' });
    expect(within(paginacion).getByText('Página 1 de 2 · 4 en total')).toBeInTheDocument();
    await u.click(within(paginacion).getByRole('button', { name: /Siguiente/ }));
    expect(await screen.findByText('Página 2 de 2 · 4 en total')).toBeInTheDocument();
  });

  it('crea cuenta con invitación, muestra insignia, filtra por acceso, reenvía invitación y exige dos pasos', async () => {
    await entrar('admin');
    montar();
    const u = userEvent.setup({ delay: null });

    await screen.findByRole('table', { name: 'Usuarios' });
    await u.click(screen.getByRole('button', { name: /Nuevo usuario/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo usuario' });

    await u.type(within(dialogo).getByLabelText('Nombre completo'), 'Invitada Prueba');
    await u.type(within(dialogo).getByLabelText('Correo electrónico'), 'invitada@parroquia.test');
    expect(within(dialogo).getByLabelText(/Enviarle una invitación por correo/)).toBeChecked();
    await u.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('Invitada Prueba')).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: 'Usuarios' })).getByText('Invitación pendiente'),
    ).toBeInTheDocument();

    // Filtrar por estado de acceso
    await u.selectOptions(screen.getByLabelText('Acceso'), 'INVITACION_PENDIENTE');
    const tablaFiltrada = await screen.findByRole('table', { name: 'Usuarios' });
    expect(within(tablaFiltrada).getByText('Invitada Prueba')).toBeInTheDocument();
    expect(within(tablaFiltrada).queryByText('admin@parroquia.test')).not.toBeInTheDocument();

    // Editar: reenviar invitación, enviar enlace y exigir dos pasos
    await u.click(screen.getByRole('button', { name: 'Editar a Invitada Prueba' }));
    const dialogEd = await screen.findByRole('dialog', {
      name: 'Editar usuario «Invitada Prueba»',
    });

    await u.click(within(dialogEd).getByRole('button', { name: 'Reenviar invitación' }));
    await u.click(within(dialogEd).getByRole('button', { name: 'Confirmar envío' }));
    expect(
      await screen.findByText(/Se reenvió la invitación a «invitada@parroquia.test»/),
    ).toBeInTheDocument();

    await u.click(
      within(dialogEd).getByRole('button', {
        name: 'Enviar enlace para restablecer la contraseña',
      }),
    );
    await u.click(within(dialogEd).getByRole('button', { name: 'Confirmar envío' }));
    expect(
      await screen.findByText(
        /Se envió un enlace para restablecer la contraseña a «invitada@parroquia.test»/,
      ),
    ).toBeInTheDocument();

    await u.click(within(dialogEd).getByLabelText('Exigir verificación en dos pasos'));
    await u.click(within(dialogEd).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Verificación en dos pasos')).toBeInTheDocument();
  }, 15000);

  it('deshabilita la invitación por correo cuando correoHabilitado es false', async () => {
    await entrar('admin');
    server.use(
      http.get(api('/admin/usuarios/configuracion'), () =>
        HttpResponse.json({ datos: { correoHabilitado: false } }),
      ),
    );
    montar();
    const u = userEvent.setup({ delay: null });

    await screen.findByRole('table', { name: 'Usuarios' });
    await u.click(screen.getByRole('button', { name: /Nuevo usuario/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Nuevo usuario' });

    const radioInv = await within(dialogo).findByLabelText(/Enviarle una invitación por correo/);
    expect(radioInv).toBeDisabled();
    expect(
      within(dialogo).getByLabelText(/Escribir una contraseña inicial/),
    ).toBeChecked();
  });
});
