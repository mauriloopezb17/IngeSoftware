import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';

import { api } from '../../mocks/api.js';
import { server } from '../../mocks/server.js';
import { clienteHttp } from '../../services/clienteHttp.js';
import { queryClient } from '../../services/queryClient.js';
import AdminApp from '../AdminApp.jsx';
import { reiniciarMocksAdmin } from '../mocks/handlers.js';
import { CONTRASENA_DESARROLLO } from '../mocks/usuarios.js';

function montar(entrada = '/admin/documentacion-api') {
  return render(
    <MemoryRouter initialEntries={[entrada]}>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
      </Routes>
    </MemoryRouter>,
  );
}

const iniciarSesion = (correo) =>
  clienteHttp.post('/auth/login', { correo, contrasena: CONTRASENA_DESARROLLO });

describe('DocumentacionApi en el panel', () => {
  beforeEach(() => {
    queryClient.clear();
    reiniciarMocksAdmin();
  });

  afterEach(() => {
    queryClient.clear();
    reiniciarMocksAdmin();
    vi.restoreAllMocks();
  });

  it('solo el Administrador ve la sección en el menú; el Párroco recibe Sin permiso por URL', async () => {
    await iniciarSesion('parroco@parroquia.test');
    const parroco = montar('/admin/documentacion-api');

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    const menuParroco = screen.getByRole('navigation', { name: 'Menú principal' });
    expect(within(menuParroco).queryByRole('link', { name: 'Documentación de la API' })).not.toBeInTheDocument();
    parroco.unmount();
    queryClient.clear();

    await iniciarSesion('admin@parroquia.test');
    montar('/admin/documentacion-api');
    expect(await screen.findByRole('heading', { name: 'API Parroquia Señor de la Exaltación' })).toBeInTheDocument();
    const menuAdmin = screen.getByRole('navigation', { name: 'Menú principal' });
    expect(within(menuAdmin).getByRole('link', { name: 'Documentación de la API' })).toBeInTheDocument();
  });

  it('muestra encabezado, descarga, grupos del índice, búsqueda y filtro por método', async () => {
    await iniciarSesion('admin@parroquia.test');
    montar('/admin/documentacion-api');
    const usuario = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'API Parroquia Señor de la Exaltación' })).toBeInTheDocument();
    expect(screen.getByText('v1.0.0')).toBeInTheDocument();

    const descarga = screen.getByRole('link', { name: 'Descargar swagger.yaml' });
    expect(descarga).toHaveAttribute('href', expect.stringContaining('/admin/documentacion/swagger.yaml'));
    expect(descarga).toHaveAttribute('download', 'swagger.yaml');

    // Buscar por operationId
    const buscador = screen.getByLabelText('Buscar endpoint');
    await usuario.type(buscador, 'exportarUsuariosCsv');
    expect(screen.getAllByText('/admin/usuarios/exportar').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('/auth/login')).not.toBeInTheDocument();

    // Limpiar búsqueda y filtrar por método DELETE
    await usuario.clear(buscador);
    await usuario.click(screen.getByRole('button', { name: 'DELETE' }));
    expect(screen.getAllByText('/admin/multimedia/{id}').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('/auth/login')).not.toBeInTheDocument();

    // Búsqueda sin resultados + botón limpiar filtros
    await usuario.type(buscador, 'ruta-inexistente');
    expect(screen.getByText('Sin coincidencias')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getAllByText('/auth/login').length).toBeGreaterThanOrEqual(1);
  });

  it('despliega automáticamente la operación al abrir con #op-<operationId> y muestra esquemas y modelos', async () => {
    await iniciarSesion('admin@parroquia.test');
    montar('/admin/documentacion-api#op-actualizarPublicacion');

    expect(await screen.findByText('ID:')).toBeInTheDocument();
    expect(screen.getByText('actualizarPublicacion')).toBeInTheDocument();
    expect(screen.getByText('noticias.redactar, avisos.gestionar')).toBeInTheDocument();

    // Nota de solo lectura en operaciones que cambian datos (PATCH)
    expect(
      screen.getByText('Para no modificar datos reales, las operaciones que cambian datos no se ejecutan desde aquí.'),
    ).toBeInTheDocument();

    // Sección Modelos desplegable
    const botonModelo = screen.getByRole('button', { name: /PublicacionCompleta/ });
    await userEvent.click(botonModelo);
    expect(screen.getByText(/Combina todos \(allOf\):/)).toBeInTheDocument();
  });

  it('permite copiar un ejemplo con confirmación visible', async () => {
    await iniciarSesion('admin@parroquia.test');
    montar('/admin/documentacion-api#op-iniciarSesion');
    const usuario = userEvent.setup();

    const escribirPortapapeles = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: escribirPortapapeles },
      configurable: true,
    });

    const botonesCopiar = await screen.findAllByRole('button', { name: 'Copiar' });
    await usuario.click(botonesCopiar[0]);

    expect(escribirPortapapeles).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  });

  it('permite probar consultas GET validando parámetros de ruta y mostrando JSON o descarga CSV', async () => {
    server.use(
      http.get(api('/sedes/:sede/publicaciones'), ({ request, params }) => {
        const tipo = new URL(request.url).searchParams.get('tipo');
        return HttpResponse.json(
          {
            datos: [{ id: 1, sede: params.sede, tipo: tipo || 'TODAS' }],
            paginacion: { pagina: 1, porPagina: 10, total: 1, totalPaginas: 1 },
          },
          { headers: { 'X-Cache': 'MISS' } },
        );
      }),
      http.get(api('/admin/usuarios/exportar'), () =>
        new HttpResponse('id,nombre\n1,Admin', {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="usuarios.csv"',
          },
        }),
      ),
    );

    await iniciarSesion('admin@parroquia.test');
    montar('/admin/documentacion-api#op-listarPublicacionesPublicas');
    const usuario = userEvent.setup();

    // Borrar parámetro de ruta obligatorio -> muestra error sin enviar
    const inputSede = await screen.findByLabelText(/^sede \(path\)/i);
    await usuario.clear(inputSede);
    await usuario.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Este parámetro de ruta es obligatorio.')).toBeInTheDocument();

    // Completar ruta y seleccionar enum -> envía y muestra respuesta JSON
    await usuario.type(inputSede, 'senor-de-la-exaltacion');
    await usuario.selectOptions(screen.getByLabelText(/^tipo \(query\)/i), 'AVISO');
    await usuario.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByText(/HTTP 200/)).toBeInTheDocument();
    expect(screen.getByText('Respuesta JSON')).toBeInTheDocument();
    expect(screen.getByText(/"sede": "senor-de-la-exaltacion"/)).toBeInTheDocument();

    // Probar exportación CSV -> muestra botón Descargar
    const enlaceCsv = screen.getAllByRole('link', { name: /\/admin\/usuarios\/exportar/i })[0];
    await usuario.click(enlaceCsv);
    const botonesEnviar = screen.getAllByRole('button', { name: 'Enviar' });
    await usuario.click(botonesEnviar[botonesEnviar.length - 1]);

    expect(await screen.findByRole('button', { name: 'Descargar' })).toBeInTheDocument();
  });

  it('muestra Aviso cuando el endpoint responde 503 o 403', async () => {
    server.use(
      http.get(api('/admin/documentacion'), () =>
        HttpResponse.json(
          { error: { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'Swagger no disponible', detalles: [] } },
          { status: 503 },
        ),
      ),
    );

    await iniciarSesion('admin@parroquia.test');
    montar('/admin/documentacion-api');

    expect(
      await screen.findByText(
        'La documentación de la API no está disponible en este momento.',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
