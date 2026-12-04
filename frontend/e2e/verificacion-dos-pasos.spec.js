// Flujo E2E completo de verificación en dos pasos por correo (OBS-4).
import { expect, test } from '@playwright/test';
import { esperarCorreo, extraerCodigo } from './helpers/correos.js';
import { abrirContextoConRol, CONTRASENA_DEV } from './helpers/sesion.js';

test.beforeEach(() => {
  test.setTimeout(90_000);
});

test('activar verificación en dos pasos en Mi cuenta y volver a entrar con código por correo', async ({
  browser,
  page,
}) => {
  const sufijo = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const correoPrueba = `e2e-2fa-${sufijo}@ejemplo.test`;

  const admin = await abrirContextoConRol(browser, 'admin');
  let usuarioId = null;
  try {
    const creacion = await admin.context.request.post('/api/admin/usuarios', {
      data: {
        nombreCompleto: `Prueba Dos Pasos ${sufijo} (de ejemplo)`,
        correo: correoPrueba,
        rol: 'SECRETARIA',
        sedeId: 1,
        contrasena: CONTRASENA_DEV,
      },
    });
    expect(creacion.status()).toBe(201);
    usuarioId = (await creacion.json()).datos.id;

    // 1. Inicia sesión normal (aún sin 2FA) y va a Mi cuenta.
    await page.goto('/admin/login');
    await page.getByLabel('Correo electrónico').fill(correoPrueba);
    await page.getByLabel('Contraseña', { exact: true }).fill(CONTRASENA_DEV);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/admin\/inicio/);

    await page.goto('/admin/mi-cuenta');
    await expect(page.getByText('Desactivada')).toBeVisible();

    // 2. Activa la verificación en dos pasos con el código del correo.
    await page.getByRole('button', { name: 'Activar' }).click();
    const correoActivar = await esperarCorreo({
      para: correoPrueba,
      asunto: 'Activar verificación en dos pasos',
    });
    const codigoActivar = extraerCodigo(correoActivar);

    await page.getByLabel('Código de verificación').fill(codigoActivar);
    await page.getByRole('button', { name: 'Confirmar activación' }).click();
    await expect(page.getByText('Activa')).toBeVisible();

    // 3. Cierra sesión y vuelve a entrar con código.
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/admin\/login/);

    await page.getByLabel('Correo electrónico').fill(correoPrueba);
    await page.getByLabel('Contraseña', { exact: true }).fill(CONTRASENA_DEV);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await expect(page.getByText(/Te enviamos un código de 6 dígitos/)).toBeVisible();

    const correoLogin = await esperarCorreo({
      para: correoPrueba,
      asunto: 'Código de verificación',
    });
    const codigoLogin = extraerCodigo(correoLogin);
    const equivocado = codigoLogin === '000000' ? '000001' : '000000';

    // Código incorrecto muestra error.
    await page.getByLabel('Código de verificación').fill(equivocado);
    await page.getByRole('button', { name: 'Verificar código' }).click();
    await expect(page.getByText('El código no es correcto.')).toBeVisible();

    // Código correcto entra al panel.
    await page.getByLabel('Código de verificación').fill(codigoLogin);
    await page.getByRole('button', { name: 'Verificar código' }).click();
    await expect(page).toHaveURL(/\/admin\/inicio/);
  } finally {
    if (usuarioId) {
      await admin.context.request.patch(`/api/admin/usuarios/${usuarioId}`, {
        data: { activo: false },
      });
    }
    await admin.context.close();
  }
});
