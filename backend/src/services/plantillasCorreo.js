// Plantillas de correo en HTML (estilos en línea con la marca de la parroquia) y texto plano.
// Todo dato variable se escapa antes de insertarlo en el HTML.

const COLORES = Object.freeze({
  gold: '#ECB51C',
  ink: '#231F1E',
  white: '#FFFFFF',
  cream: '#F7F3EC',
  sand: '#EAE2D6',
  muted: '#6B625D',
});

export function escaparHtml(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatearFechaBolivia(fecha = new Date()) {
  const instante = fecha instanceof Date ? fecha : new Date(fecha);
  return new Intl.DateTimeFormat('es-BO', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(instante);
}

function envolverHtml({ titulo, cuerpoHtml }) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escaparHtml(titulo)}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORES.cream};color:${COLORES.ink};font-family:'Montserrat',Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORES.cream};padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:${COLORES.white};border:1px solid ${COLORES.sand};border-radius:4px;overflow:hidden;">
          <tr>
            <td style="background-color:${COLORES.ink};padding:24px 28px;border-bottom:3px solid ${COLORES.gold};">
              <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${COLORES.gold};font-weight:600;">
                Misioneros Pasionistas · Obrajes, La Paz
              </p>
              <h1 style="margin:6px 0 0 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:24px;line-height:1.2;font-weight:600;color:${COLORES.white};">
                Parroquia Señor de la Exaltación
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;background-color:${COLORES.white};color:${COLORES.ink};font-size:15px;line-height:1.6;">
              ${cuerpoHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:${COLORES.cream};border-top:1px solid ${COLORES.sand};font-size:12px;line-height:1.5;color:${COLORES.muted};">
              Mensaje automático del panel de gestión de la Parroquia Señor de la Exaltación. No respondas a este correo.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function recuperarContrasena({ nombreCompleto, enlace }) {
  const nombreSeguro = escaparHtml(nombreCompleto || 'usuario');
  const enlaceSeguro = escaparHtml(enlace);
  const asunto = 'Restablecer contraseña · Parroquia Señor de la Exaltación';

  const cuerpoHtml = `
    <p style="margin:0 0 16px 0;">Hola, <strong>${nombreSeguro}</strong>:</p>
    <p style="margin:0 0 16px 0;">
      Recibimos una solicitud para elegir una contraseña nueva para tu cuenta del panel de gestión.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
      <tr>
        <td style="background-color:${COLORES.gold};border-radius:3px;">
          <a href="${enlaceSeguro}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:${COLORES.ink};text-decoration:none;">
            Elegir una contraseña nueva
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 12px 0;font-size:14px;color:${COLORES.muted};">
      Este enlace es de un solo uso y es válido durante <strong>30 minutos</strong>.
    </p>
    <p style="margin:0 0 12px 0;font-size:14px;color:${COLORES.muted};">
      Si el botón no funciona, copia y pega este enlace en tu navegador:<br />
      <span style="word-break:break-all;color:${COLORES.ink};">${enlaceSeguro}</span>
    </p>
    <p style="margin:16px 0 0 0;font-size:14px;color:${COLORES.muted};">
      Si no lo pediste, ignora este correo; tu contraseña actual seguirá funcionando.
    </p>`;

  const texto = [
    `Hola, ${nombreCompleto || 'usuario'}:`,
    '',
    'Recibimos una solicitud para elegir una contraseña nueva para tu cuenta del panel de gestión de la Parroquia Señor de la Exaltación.',
    '',
    `Abre este enlace para continuar (válido durante 30 minutos, de un solo uso):`,
    enlace,
    '',
    'Si no lo pediste, ignora este correo; tu contraseña actual seguirá funcionando.',
  ].join('\n');

  return {
    plantilla: 'recuperarContrasena',
    asunto,
    html: envolverHtml({ titulo: asunto, cuerpoHtml }),
    texto,
  };
}

export function contrasenaCambiada({ nombreCompleto, fecha = new Date() }) {
  const nombreSeguro = escaparHtml(nombreCompleto || 'usuario');
  const fechaBolivia = formatearFechaBolivia(fecha);
  const fechaSegura = escaparHtml(fechaBolivia);
  const asunto = 'Tu contraseña se cambió · Parroquia Señor de la Exaltación';

  const cuerpoHtml = `
    <p style="margin:0 0 16px 0;">Hola, <strong>${nombreSeguro}</strong>:</p>
    <p style="margin:0 0 16px 0;">
      Te confirmamos que la contraseña de tu cuenta en el panel de gestión fue cambiada el
      <strong>${fechaSegura}</strong> (hora de Bolivia).
    </p>
    <p style="margin:0 0 16px 0;font-size:14px;color:${COLORES.muted};">
      Por seguridad, todas las sesiones abiertas anteriormente fueron cerradas.
    </p>
    <p style="margin:16px 0 0 0;padding:12px 16px;background-color:${COLORES.cream};border-left:3px solid ${COLORES.gold};font-size:14px;color:${COLORES.ink};">
      Si no fuiste tú, avisa al administrador de la parroquia de inmediato.
    </p>`;

  const texto = [
    `Hola, ${nombreCompleto || 'usuario'}:`,
    '',
    `Te confirmamos que la contraseña de tu cuenta en el panel de gestión de la Parroquia Señor de la Exaltación fue cambiada el ${fechaBolivia} (hora de Bolivia).`,
    '',
    'Por seguridad, todas las sesiones abiertas anteriormente fueron cerradas.',
    'Si no fuiste tú, avisa al administrador de la parroquia de inmediato.',
  ].join('\n');

  return {
    plantilla: 'contrasenaCambiada',
    asunto,
    html: envolverHtml({ titulo: asunto, cuerpoHtml }),
    texto,
  };
}

// >>> Bloque B (ola 2): verificación en dos pasos >>>
export function codigoInicioSesion({ nombreCompleto, codigo }) {
  const nombreSeguro = escaparHtml(nombreCompleto || 'usuario');
  const codigoSeguro = escaparHtml(codigo);
  const asunto = 'Código de verificación · Parroquia Señor de la Exaltación';

  const cuerpoHtml = `
    <p style="margin:0 0 16px 0;">Hola, <strong>${nombreSeguro}</strong>:</p>
    <p style="margin:0 0 16px 0;">
      Usa este código para completar tu inicio de sesión en el panel de gestión:
    </p>
    <div style="margin:24px 0;padding:18px 24px;background-color:${COLORES.cream};border:1px solid ${COLORES.sand};border-radius:4px;text-align:center;">
      <span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:${COLORES.ink};">
        ${codigoSeguro}
      </span>
    </div>
    <p style="margin:0 0 12px 0;font-size:14px;color:${COLORES.muted};">
      Este código es de un solo uso y es válido durante <strong>10 minutos</strong>.
    </p>
    <p style="margin:16px 0 0 0;padding:12px 16px;background-color:${COLORES.cream};border-left:3px solid ${COLORES.gold};font-size:14px;color:${COLORES.ink};">
      Si no fuiste tú, cambia tu contraseña de inmediato.
    </p>`;

  const texto = [
    `Hola, ${nombreCompleto || 'usuario'}:`,
    '',
    'Usa este código para completar tu inicio de sesión en el panel de gestión de la Parroquia Señor de la Exaltación:',
    '',
    `Código: ${codigo}`,
    '',
    'Es de un solo uso y es válido durante 10 minutos.',
    'Si no fuiste tú, cambia tu contraseña de inmediato.',
  ].join('\n');

  return {
    plantilla: 'codigoInicioSesion',
    asunto,
    html: envolverHtml({ titulo: asunto, cuerpoHtml }),
    texto,
  };
}

export function codigoActivarDosPasos({ nombreCompleto, codigo }) {
  const nombreSeguro = escaparHtml(nombreCompleto || 'usuario');
  const codigoSeguro = escaparHtml(codigo);
  const asunto = 'Activar verificación en dos pasos · Parroquia Señor de la Exaltación';

  const cuerpoHtml = `
    <p style="margin:0 0 16px 0;">Hola, <strong>${nombreSeguro}</strong>:</p>
    <p style="margin:0 0 16px 0;">
      Usa este código para confirmar la activación de la verificación en dos pasos en tu cuenta:
    </p>
    <div style="margin:24px 0;padding:18px 24px;background-color:${COLORES.cream};border:1px solid ${COLORES.sand};border-radius:4px;text-align:center;">
      <span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:${COLORES.ink};">
        ${codigoSeguro}
      </span>
    </div>
    <p style="margin:0 0 12px 0;font-size:14px;color:${COLORES.muted};">
      Este código es de un solo uso y es válido durante <strong>10 minutos</strong>.
    </p>
    <p style="margin:16px 0 0 0;padding:12px 16px;background-color:${COLORES.cream};border-left:3px solid ${COLORES.gold};font-size:14px;color:${COLORES.ink};">
      Si no lo pediste, cambia tu contraseña de inmediato.
    </p>`;

  const texto = [
    `Hola, ${nombreCompleto || 'usuario'}:`,
    '',
    'Usa este código para confirmar la activación de la verificación en dos pasos en tu cuenta:',
    '',
    `Código: ${codigo}`,
    '',
    'Es de un solo uso y es válido durante 10 minutos.',
    'Si no lo pediste, cambia tu contraseña de inmediato.',
  ].join('\n');

  return {
    plantilla: 'codigoActivarDosPasos',
    asunto,
    html: envolverHtml({ titulo: asunto, cuerpoHtml }),
    texto,
  };
}

export function avisoDosPasos({ nombreCompleto, activa, fecha = new Date() }) {
  const nombreSeguro = escaparHtml(nombreCompleto || 'usuario');
  const fechaBolivia = formatearFechaBolivia(fecha);
  const fechaSegura = escaparHtml(fechaBolivia);
  const accionTexto = activa ? 'activó' : 'desactivó';
  const asunto = activa
    ? 'Se activó la verificación en dos pasos · Parroquia Señor de la Exaltación'
    : 'Se desactivó la verificación en dos pasos · Parroquia Señor de la Exaltación';

  const cuerpoHtml = `
    <p style="margin:0 0 16px 0;">Hola, <strong>${nombreSeguro}</strong>:</p>
    <p style="margin:0 0 16px 0;">
      Te confirmamos que el <strong>${fechaSegura}</strong> (hora de Bolivia) se ${accionTexto}
      la verificación en dos pasos de tu cuenta en el panel de gestión.
    </p>
    <p style="margin:16px 0 0 0;padding:12px 16px;background-color:${COLORES.cream};border-left:3px solid ${COLORES.gold};font-size:14px;color:${COLORES.ink};">
      Si no fuiste tú, avisa al administrador de la parroquia de inmediato.
    </p>`;

  const texto = [
    `Hola, ${nombreCompleto || 'usuario'}:`,
    '',
    `Te confirmamos que el ${fechaBolivia} (hora de Bolivia) se ${accionTexto} la verificación en dos pasos de tu cuenta en el panel de gestión de la Parroquia Señor de la Exaltación.`,
    '',
    'Si no fuiste tú, avisa al administrador de la parroquia de inmediato.',
  ].join('\n');

  return {
    plantilla: 'avisoDosPasos',
    asunto,
    html: envolverHtml({ titulo: asunto, cuerpoHtml }),
    texto,
  };
}
// <<< Bloque B (ola 2) <<<

// >>> Bloque C (ola 2): invitación de cuenta >>>
export function invitacion({ nombreCompleto, invitadoPor, rolNombre, sedeNombre, enlace }) {
  const nombreSeguro = escaparHtml(nombreCompleto || 'usuario');
  const invitadoPorSeguro = escaparHtml(invitadoPor || 'el administrador');
  const rolSeguro = escaparHtml(rolNombre || 'Usuario');
  const sedeSegura = escaparHtml(sedeNombre || 'Todas las sedes');
  const enlaceSeguro = escaparHtml(enlace);
  const asunto = 'Invitación al panel de gestión · Parroquia Señor de la Exaltación';

  const cuerpoHtml = `
    <p style="margin:0 0 16px 0;">Hola, <strong>${nombreSeguro}</strong>:</p>
    <p style="margin:0 0 16px 0;">
      <strong>${invitadoPorSeguro}</strong> creó tu cuenta para acceder al panel de gestión de la
      Parroquia Señor de la Exaltación.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;width:100%;background-color:${COLORES.cream};border:1px solid ${COLORES.sand};border-radius:4px;">
      <tr>
        <td style="padding:12px 16px;font-size:14px;line-height:1.5;color:${COLORES.ink};">
          <strong>Rol asignado:</strong> ${rolSeguro}<br />
          <strong>Sede:</strong> ${sedeSegura}
        </td>
      </tr>
    </table>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
      <tr>
        <td style="background-color:${COLORES.gold};border-radius:3px;">
          <a href="${enlaceSeguro}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:${COLORES.ink};text-decoration:none;">
            Elegir mi contraseña
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 12px 0;font-size:14px;color:${COLORES.muted};">
      Este enlace es de un solo uso y es válido durante <strong>72 horas</strong>.
    </p>
    <p style="margin:0 0 12px 0;font-size:14px;color:${COLORES.muted};">
      Si el botón no funciona, copia y pega este enlace en tu navegador:<br />
      <span style="word-break:break-all;color:${COLORES.ink};">${enlaceSeguro}</span>
    </p>`;

  const texto = [
    `Hola, ${nombreCompleto || 'usuario'}:`,
    '',
    `${invitadoPor || 'El administrador'} creó tu cuenta para acceder al panel de gestión de la Parroquia Señor de la Exaltación.`,
    `Rol asignado: ${rolNombre || 'Usuario'}`,
    `Sede: ${sedeNombre || 'Todas las sedes'}`,
    '',
    'Abre este enlace para elegir tu contraseña y activar tu cuenta (válido durante 72 horas, de un solo uso):',
    enlace,
  ].join('\n');

  return {
    plantilla: 'invitacion',
    asunto,
    html: envolverHtml({ titulo: asunto, cuerpoHtml }),
    texto,
  };
}
// <<< Bloque C <<<
