import { describe, expect, it } from 'vitest';
import {
  contrasenaCambiada,
  escaparHtml,
  recuperarContrasena,
} from '../../src/services/plantillasCorreo.js';

describe('plantillas de correo', () => {
  it('escapa caracteres HTML en los datos de entrada', () => {
    expect(escaparHtml('<script>"alert(\'x\')&"</script>')).toBe(
      '&lt;script&gt;&quot;alert(&#39;x&#39;)&amp;&quot;&lt;/script&gt;',
    );
  });

  it('arma la plantilla recuperarContrasena con botón, enlace, validez y escape', () => {
    const enlace = 'http://localhost:5173/admin/restablecer-contrasena#token=abc123';
    const correo = recuperarContrasena({
      nombreCompleto: 'María <script>alert(1)</script>',
      enlace,
    });

    expect(correo.plantilla).toBe('recuperarContrasena');
    expect(correo.asunto).toContain('Restablecer contraseña');
    expect(correo.html).toContain('María &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(correo.html).not.toContain('<script>');
    expect(correo.html).toContain(`href="${enlace}"`);
    expect(correo.html).toContain('30 minutos');
    expect(correo.html).toContain('Si no lo pediste, ignora este correo');
    expect(correo.texto).toContain(enlace);
    expect(correo.texto).toContain('30 minutos');
    expect(correo.texto).toContain('Si no lo pediste, ignora este correo');
  });

  it('arma la plantilla contrasenaCambiada en hora de Bolivia y con aviso al administrador', () => {
    // 2026-12-02T15:30:00Z son las 11:30 en Bolivia (UTC-4)
    const correo = contrasenaCambiada({
      nombreCompleto: 'Juan "Ejemplo"',
      fecha: new Date('2026-12-02T15:30:00Z'),
    });

    expect(correo.plantilla).toBe('contrasenaCambiada');
    expect(correo.asunto).toContain('Tu contraseña se cambió');
    expect(correo.html).toContain('Juan &quot;Ejemplo&quot;');
    expect(correo.html).toContain('11:30');
    expect(correo.html).toContain('hora de Bolivia');
    expect(correo.html).toContain('avisa al administrador');
    expect(correo.texto).toContain('11:30');
    expect(correo.texto).toContain('avisa al administrador');
  });
});
