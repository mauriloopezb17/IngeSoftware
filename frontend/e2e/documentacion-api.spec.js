import { expect, test } from '@playwright/test';
import { abrirContextoConRol } from './helpers/sesion.js';

test.describe('Documentación de la API (Swagger)', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('el Administrador ve todos los grupos y prueba un GET público y uno del panel; el Párroco no tiene acceso', async ({
    browser,
  }) => {
    const admin = await abrirContextoConRol(browser, 'admin');
    const respuestasFallidas = [];
    admin.page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('/api/')) {
        respuestasFallidas.push(`${res.status()} ${res.url()}`);
      }
    });

    try {
      await admin.page.goto('/admin/inicio');
      const menuAdmin = admin.page.getByRole('navigation', { name: 'Menú principal' });
      await expect(
        menuAdmin.getByRole('link', { name: 'Documentación de la API' }),
      ).toBeVisible();

      await menuAdmin.getByRole('link', { name: 'Documentación de la API' }).click();
      await expect(admin.page).toHaveURL(/\/admin\/documentacion-api$/);

      await expect(
        admin.page.getByRole('heading', { level: 1, name: 'API del Portal y Panel Parroquial' }),
      ).toBeVisible();

      const indice = admin.page.getByRole('navigation', { name: 'Índice de endpoints' });
      for (const grupo of ['Portal público', 'Sesión y cuenta', 'Documentación']) {
        await expect(indice.getByText(grupo, { exact: true }).first()).toBeVisible();
      }

      // 1. Buscar y probar un GET público (/categorias)
      const buscador = admin.page.getByLabel('Buscar endpoint');
      await buscador.fill('/categorias');
      const botonPublico = admin.page
        .getByRole('button', { name: /GET\s+\/categorias\b/i })
        .first();
      await botonPublico.click();

      const detallePublico = botonPublico.locator('xpath=ancestor::article[1]');
      await detallePublico.getByRole('button', { name: 'Enviar' }).click();
      await expect(detallePublico.getByText(/HTTP 200/)).toBeVisible();
      await expect(detallePublico.getByText('Respuesta JSON')).toBeVisible();

      // 2. Buscar y probar un GET del panel (/admin/documentacion)
      await buscador.fill('/admin/documentacion');
      const botonPanel = admin.page
        .getByRole('button', { name: /GET\s+\/admin\/documentacion\b/i })
        .first();
      await botonPanel.click();

      const detallePanel = botonPanel.locator('xpath=ancestor::article[1]');
      await detallePanel.getByRole('button', { name: 'Enviar' }).click();
      await expect(detallePanel.getByText(/HTTP 200/)).toBeVisible();
      await expect(detallePanel.getByText('Respuesta JSON')).toBeVisible();

      expect(respuestasFallidas).toEqual([]);
    } finally {
      await admin.context.close();
    }

    const parroco = await abrirContextoConRol(browser, 'parroco');
    try {
      await parroco.page.goto('/admin/inicio');
      const menuParroco = parroco.page.getByRole('navigation', { name: 'Menú principal' });
      await expect(
        menuParroco.getByRole('link', { name: 'Documentación de la API' }),
      ).toBeHidden();

      await parroco.page.goto('/admin/documentacion-api');
      await expect(
        parroco.page.getByRole('heading', { level: 1, name: 'Sin permiso' }),
      ).toBeVisible();
    } finally {
      await parroco.context.close();
    }
  });
});
