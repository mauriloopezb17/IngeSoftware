import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';

import { api } from '../../mocks/api.js';
import { server } from '../../mocks/server.js';
import { renderConRouterYQuery } from '../../test/utilidadesQuery.jsx';
import PiePagina from './PiePagina.jsx';

describe('PiePagina — enlace a Nuestra historia', () => {
  it('muestra el enlace a Nuestra historia cuando la página historia existe en el menú', async () => {
    server.use(
      http.get(api('/sedes/:sede/paginas'), () =>
        HttpResponse.json({
          datos: [
            { id: 1, slug: 'nosotros', titulo: 'Quiénes somos', ordenMenu: 1 },
            { id: 2, slug: 'historia', titulo: 'Nuestra historia', ordenMenu: 2 },
          ],
        }),
      ),
    );

    renderConRouterYQuery(<PiePagina />);

    const enlace = await screen.findByRole('link', { name: 'Nuestra historia' });
    expect(enlace).toHaveAttribute('href', '/paginas/historia');
  });

  it('oculta el enlace a Nuestra historia cuando la página no está en el menú', async () => {
    server.use(
      http.get(api('/sedes/:sede/paginas'), () =>
        HttpResponse.json({
          datos: [{ id: 1, slug: 'nosotros', titulo: 'Quiénes somos', ordenMenu: 1 }],
        }),
      ),
    );

    renderConRouterYQuery(<PiePagina />);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Quiénes somos' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Nuestra historia' })).not.toBeInTheDocument();
  });

  it('oculta el enlace a Nuestra historia cuando falla la consulta del menú', async () => {
    server.use(
      http.get(api('/sedes/:sede/paginas'), () =>
        HttpResponse.json(
          { error: { codigo: 'ERROR_INTERNO', mensaje: 'Error', detalles: [] } },
          { status: 500 },
        ),
      ),
    );

    renderConRouterYQuery(<PiePagina />);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Quiénes somos' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Nuestra historia' })).not.toBeInTheDocument();
  });
});
