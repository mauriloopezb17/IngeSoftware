import { expect, test } from '@playwright/test';

import { esperarCorreo, extraerEnlace } from './helpers/correos.js';
import { desactivarUsuarioAdmin } from './helpers/limpieza.js';
import { iniciarSesion } from './helpers/sesion.js';

test.describe('Invitación de usuarios por correo', () => {
  test('el Administrador invita un usuario → abre el enlace del buzón, elige contraseña, entra al panel y pasa a Activa', async ({
    browser,
    page,
  }) => {
    const sufijo = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nombre = `Invitado E2E ${sufijo}`;
    const correo = `e2e-inv-${sufijo}@parroquia.test`;
    const claveElegida = 'ClaveInvitacionE2E-2026!';
    let usuarioCreadoId;

    // 1. El Administrador crea el usuario con invitación por correo.
    await iniciarSesion(page, 'admin');
    await page.goto('/admin/usuarios');
    await expect(page.getByRole('table', { name: 'Usuarios' })).toBeVisible();

    await page.getByRole('button', { name: /Nuevo usuario/ }).click();
    const dialogo = page.getByRole('dialog', { name: 'Nuevo usuario' });
    await dialogo.getByLabel('Nombre completo').fill(nombre);
    await dialogo.getByLabel('Correo electrónico').fill(correo);
    await expect(dialogo.getByLabel(/Enviarle una invitación por correo/)).toBeChecked();

    const [respCrear] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/admin/usuarios') && res.request().method() === 'POST',
      ),
      dialogo.getByRole('button', { name: 'Crear usuario' }).click(),
    ]);
    expect(respCrear.status()).toBe(201);
    usuarioCreadoId = (await respCrear.json()).datos.id;

    try {
      const filaPendiente = page.getByRole('row', { name: new RegExp(correo) });
      await expect(filaPendiente).toBeVisible();
      await expect(filaPendiente.getByText('Invitación pendiente')).toBeVisible();

      // 2. La persona invitada abre el enlace del buzón en un navegador limpio y elige su contraseña.
      const correoRecibido = await esperarCorreo({
        para: correo,
        asunto: 'Invitación al panel',
      });
      const enlace = extraerEnlace(correoRecibido);
      const url = new URL(enlace);

      const invitadoCtx = await browser.newContext();
      const invitadoPage = await invitadoCtx.newPage();
      try {
        await invitadoPage.goto(`${url.pathname}${url.hash}`);
        await expect(
          invitadoPage.getByRole('heading', { name: 'Bienvenido/a, elige tu contraseña' }),
        ).toBeVisible();
        await expect(invitadoPage).toHaveURL(/\/admin\/activar-cuenta$/);

        await invitadoPage.getByLabel('Contraseña nueva', { exact: true }).fill(claveElegida);
        await invitadoPage.getByLabel('Confirmar contraseña', { exact: true }).fill(claveElegida);
        await invitadoPage.getByRole('button', { name: 'Activar cuenta' }).click();

        await expect(invitadoPage).toHaveURL(/\/admin\/inicio/);
      } finally {
        await invitadoCtx.close();
      }

      // 3. El Administrador recarga Usuarios y ve el estado actualizado a activa (sin "Invitación pendiente").
      await page.reload();
      await page.getByLabel('Buscar').fill(correo);
      const fila = page.getByRole('row', { name: new RegExp(correo) });
      await expect(fila).toBeVisible();
      await expect(fila.getByText('Invitación pendiente')).toHaveCount(0);
    } finally {
      await desactivarUsuarioAdmin(browser, usuarioCreadoId);
    }
  });
});
