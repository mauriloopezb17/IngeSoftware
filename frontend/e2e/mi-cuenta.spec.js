import { expect, test } from '@playwright/test';

import { desactivarUsuarioAdmin } from './helpers/limpieza.js';
import { CONTRASENA_DEV, USUARIOS_POR_ROL } from './helpers/sesion.js';

test.describe('Mi cuenta', () => {
  test('un usuario creado por API edita su teléfono y cambia su contraseña', async ({
    browser,
    page,
  }) => {
    const sufijo = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const correoPrueba = `e2e-cuenta-${sufijo}@parroquia.test`;
    const claveInicial = 'ClaveInicialE2E-2026!';
    const claveNueva = 'ClaveNuevaE2E-2026!';

    // El Administrador crea un usuario de prueba con prefijo único (nunca modifica usuarios del seed).
    const adminCtx = await browser.newContext();
    let usuarioCreadoId;
    try {
      const loginAdmin = await adminCtx.request.post('/api/auth/login', {
        data: { correo: USUARIOS_POR_ROL.admin, contrasena: CONTRASENA_DEV },
      });
      expect(loginAdmin.ok()).toBe(true);

      const sedesRes = await adminCtx.request.get('/api/sedes');
      const sedesJson = await sedesRes.json();
      const sedePrincipalId = sedesJson.datos[0].id;

      const crearRes = await adminCtx.request.post('/api/admin/usuarios', {
        data: {
          nombreCompleto: `Prueba Cuenta ${sufijo}`,
          correo: correoPrueba,
          cargo: 'Secretaria de prueba',
          rol: 'SECRETARIA',
          sedeId: sedePrincipalId,
          contrasena: claveInicial,
          activo: true,
        },
      });
      expect(crearRes.status()).toBe(201);
      usuarioCreadoId = (await crearRes.json()).datos.id;
    } finally {
      await adminCtx.close();
    }

    try {
      // Inicia sesión con el usuario nuevo y entra a "Mi cuenta".
      await page.goto('/admin/login');
      await page.getByLabel('Correo electrónico').fill(correoPrueba);
      await page.getByLabel('Contraseña', { exact: true }).fill(claveInicial);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(page).toHaveURL(/\/admin\/inicio/);

      await page.getByRole('link', { name: `Mi cuenta (Prueba Cuenta ${sufijo})` }).click();
      await expect(page).toHaveURL(/\/admin\/mi-cuenta/);
      await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();

      // Edita su teléfono y guarda.
      await page.getByLabel('Teléfono').fill('+591 7123-4567');
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
      await expect(page.getByText('Tus datos se guardaron.')).toBeVisible();
      await expect(page.getByLabel('Teléfono')).toHaveValue('+59171234567');

      // Cambia su contraseña.
      await page.getByLabel('Contraseña actual', { exact: true }).fill(claveInicial);
      await page.getByLabel('Nueva contraseña', { exact: true }).fill(claveNueva);
      await page.getByLabel('Confirmar nueva contraseña', { exact: true }).fill(claveNueva);
      await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
      await expect(page.getByText('Tu contraseña se cambió.')).toBeVisible();

      // Cierra sesión e inicia con la contraseña nueva.
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await expect(page).toHaveURL(/\/admin\/login/);

      await page.getByLabel('Correo electrónico').fill(correoPrueba);
      await page.getByLabel('Contraseña', { exact: true }).fill(claveNueva);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(page).toHaveURL(/\/admin\/inicio/);
    } finally {
      await desactivarUsuarioAdmin(browser, usuarioCreadoId);
    }
  });

  test('el Coordinador abre Mi cuenta sin mensaje de sin permiso', async ({ browser, page }) => {
    const sufijo = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const correoCoord = `e2e-coord-${sufijo}@parroquia.test`;
    const claveCoord = 'ClaveCoordE2E-2026!';
    let coordId;

    const adminCtx = await browser.newContext();
    try {
      const loginAdmin = await adminCtx.request.post('/api/auth/login', {
        data: { correo: USUARIOS_POR_ROL.admin, contrasena: CONTRASENA_DEV },
      });
      expect(loginAdmin.ok()).toBe(true);

      const sedesRes = await adminCtx.request.get('/api/sedes');
      const sede = (await sedesRes.json()).datos[0];
      const gruposRes = await adminCtx.request.get(
        `/api/admin/grupos-pastorales?sede=${sede.slug}&porPagina=1`,
      );
      const grupoId = (await gruposRes.json()).datos[0].id;

      const crearRes = await adminCtx.request.post('/api/admin/usuarios', {
        data: {
          nombreCompleto: `Coordinador Prueba ${sufijo}`,
          correo: correoCoord,
          rol: 'COORDINADOR',
          sedeId: sede.id,
          grupoIds: [grupoId],
          contrasena: claveCoord,
          activo: true,
        },
      });
      expect(crearRes.status()).toBe(201);
      coordId = (await crearRes.json()).datos.id;
    } finally {
      await adminCtx.close();
    }

    try {
      await page.goto('/admin/login');
      await page.getByLabel('Correo electrónico').fill(correoCoord);
      await page.getByLabel('Contraseña', { exact: true }).fill(claveCoord);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(page).toHaveURL(/\/admin\/inicio/);

      await page.getByRole('link', { name: 'Mi cuenta', exact: true }).click();
      await expect(page).toHaveURL(/\/admin\/mi-cuenta/);
      await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
      await expect(page.getByText(/sin permiso/i)).toHaveCount(0);
      await expect(page.getByText('Grupos asignados')).toBeVisible();
    } finally {
      await desactivarUsuarioAdmin(browser, coordId);
    }
  });
});
