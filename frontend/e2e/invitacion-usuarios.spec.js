import { expect, test } from '@playwright/test';

import { esperarCorreo, extraerCodigo, extraerEnlace } from './helpers/correos.js';
import { desactivarUsuarioAdmin } from './helpers/limpieza.js';
import { iniciarSesion } from './helpers/sesion.js';

test.describe('Invitación de usuarios por correo', () => {
  test('el Administrador invita un usuario → abre el enlace del buzón, elige contraseña, entra al panel, pasa a Activa y al exigir dos pasos vuelve a entrar con código', async ({
    browser,
    page,
  }) => {
    test.setTimeout(90_000);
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

        // 3. El Administrador recarga Usuarios, ve el estado activo y exige verificación en dos pasos.
        await page.reload();
        await page.getByLabel('Buscar').fill(correo);
        const fila = page.getByRole('row', { name: new RegExp(correo) });
        await expect(fila).toBeVisible();
        await expect(fila.getByText('Invitación pendiente')).toHaveCount(0);

        await fila.getByRole('button', { name: `Editar a ${nombre}` }).click();
        const dialogoEd = page.getByRole('dialog', { name: `Editar usuario «${nombre}»` });
        await dialogoEd.getByLabel('Exigir verificación en dos pasos').check();
        await dialogoEd.getByRole('button', { name: 'Guardar cambios' }).click();
        await expect(dialogoEd).toBeHidden();
        await expect(fila.getByText('Verificación en dos pasos')).toBeVisible();

        // 4. La persona sale y vuelve a entrar: ahora se le pide el código del correo.
        await invitadoPage.getByRole('button', { name: 'Cerrar sesión' }).click();
        await expect(invitadoPage).toHaveURL(/\/admin\/login/);

        await invitadoPage.getByLabel('Correo electrónico').fill(correo);
        await invitadoPage.getByLabel('Contraseña', { exact: true }).fill(claveElegida);
        await invitadoPage.getByRole('button', { name: 'Iniciar sesión' }).click();
        await expect(invitadoPage.getByText(/Te enviamos un código de 6 dígitos/)).toBeVisible();

        const correoCodigo = await esperarCorreo({
          para: correo,
          asunto: 'Código de verificación',
        });
        const codigo = extraerCodigo(correoCodigo);
        await invitadoPage.getByLabel('Código de verificación').fill(codigo);
        await invitadoPage.getByRole('button', { name: 'Verificar código' }).click();
        await expect(invitadoPage).toHaveURL(/\/admin\/inicio/);
      } finally {
        await invitadoCtx.close();
      }
    } finally {
      await desactivarUsuarioAdmin(browser, usuarioCreadoId);
    }
  });
});
