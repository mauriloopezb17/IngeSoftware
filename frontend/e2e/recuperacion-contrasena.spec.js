// Flujo E2E completo de recuperación de contraseña por correo (OBS-4).
import { expect, test } from '@playwright/test';
import { esperarCorreo, extraerEnlace } from './helpers/correos.js';
import { abrirContextoConRol, CONTRASENA_DEV } from './helpers/sesion.js';

test.beforeEach(() => {
  test.setTimeout(90_000);
});

test('recuperación de contraseña por correo con enlace de un solo uso', async ({ browser, page }) => {
  const sufijo = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const correoPrueba = `e2e-recup-${sufijo}@parroquia.test`;
  const contrasenaNueva = `NuevaClave-${sufijo}!`;

  // El Administrador crea un usuario de prueba único (nunca se modifican los usuarios del seed).
  const admin = await abrirContextoConRol(browser, 'admin');
  let usuarioId = null;
  try {
    const creacion = await admin.context.request.post('/api/admin/usuarios', {
      data: {
        nombreCompleto: `Prueba Recuperación ${sufijo} (de ejemplo)`,
        correo: correoPrueba,
        rol: 'SECRETARIA',
        sedeId: 1,
        contrasena: CONTRASENA_DEV,
      },
    });
    expect(creacion.status()).toBe(201);
    const cuerpo = await creacion.json();
    usuarioId = cuerpo.datos.id;

    // 1. Desde /admin/login va a "¿Olvidaste tu contraseña?" y pide el enlace.
    await page.goto('/admin/login');
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
    await expect(page).toHaveURL(/\/admin\/recuperar-contrasena/);

    await page.getByLabel('Correo electrónico').fill(correoPrueba);
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByText(/Si el correo está registrado/)).toBeVisible();

    // 2. Lee el correo generado en disco y abre el enlace.
    const correo = await esperarCorreo({ para: correoPrueba, asunto: 'Restablecer contraseña' });
    const enlace = extraerEnlace(correo);

    await page.goto(enlace);
    // El token se borra de la URL de inmediato.
    await expect(page).not.toHaveURL(/#token=/);

    await page.getByLabel('Contraseña nueva', { exact: true }).fill(contrasenaNueva);
    await page.getByLabel('Confirmar contraseña', { exact: true }).fill(contrasenaNueva);
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();

    await expect(page.getByText('Tu contraseña se cambió. Ya puedes iniciar sesión.')).toBeVisible();

    // 3. Inicia sesión con la contraseña nueva.
    await page.getByRole('link', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.getByLabel('Correo electrónico').fill(correoPrueba);
    await page.getByLabel('Contraseña', { exact: true }).fill(contrasenaNueva);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/admin\/inicio/);

    // 4. La segunda vez el mismo enlace ya no sirve.
    await page.goto(enlace);
    await expect(page.getByText(/no es válido o ya venció/i)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pedir un enlace nuevo' })).toBeVisible();
  } finally {
    if (usuarioId) {
      await admin.context.request.patch(`/api/admin/usuarios/${usuarioId}`, {
        data: { activo: false },
      });
    }
    await admin.context.close();
  }
});
