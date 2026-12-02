import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Loader2 } from 'lucide-react';

import logoBlanco from '../../assets/parroquia/logos/logo-horizontal-blanco.svg';
import logoColor from '../../assets/parroquia/logos/logo-horizontal-color.svg';
import FormularioNuevaContrasena from '../componentes/FormularioNuevaContrasena.jsx';
import { restablecerContrasenaApi, validarTokenRecuperacionApi } from '../sesion/api.js';
import { Aviso } from '../ui/index.js';
import EmblemaParroquia from './EmblemaParroquia.jsx';

function extraerTokenDelHash() {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return '';
  return new URLSearchParams(hash).get('token')?.trim() ?? '';
}

export default function RestablecerContrasena() {
  // Se lee el token una sola vez al montar y se borra de la URL de inmediato.
  const [token] = useState(() => extraerTokenDelHash());
  const [estado, setEstado] = useState(token ? 'validando' : 'invalido');
  const [mensajeInvalido, setMensajeInvalido] = useState(
    'El enlace no es válido o ya venció. Pide uno nuevo.',
  );

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelado = false;

    validarTokenRecuperacionApi({ token })
      .then(({ valido }) => {
        if (!cancelado) setEstado(valido ? 'listo' : 'invalido');
      })
      .catch(() => {
        if (!cancelado) {
          setMensajeInvalido('No se pudo comprobar el enlace. Inténtalo de nuevo.');
          setEstado('invalido');
        }
      });

    return () => {
      cancelado = true;
    };
  }, [token]);

  async function guardarNuevaContrasena(contrasenaNueva) {
    await restablecerContrasenaApi({ token, contrasenaNueva });
    setEstado('completado');
  }

  return (
    <main className="grid min-h-screen bg-panel font-body text-ink lg:grid-cols-2">
      <meta name="referrer" content="no-referrer" />
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink px-12 py-14 text-white lg:flex">
        <EmblemaParroquia
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -bottom-16 h-[32rem] w-auto text-gold/[0.09]"
        />
        <div className="relative z-10">
          <img
            src={logoBlanco}
            alt="Parroquia Señor de la Exaltación"
            width={239}
            height={134}
            className="h-14 w-auto"
          />
        </div>
        <div className="relative z-10 max-w-md">
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            Misioneros Pasionistas · Obrajes, La Paz
          </p>
          <p className="mt-4 font-display text-4xl font-semibold leading-tight text-white">
            Elige una contraseña nueva.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-muted-on-dark">
            Al guardar, cerraremos cualquier sesión abierta en otros dispositivos para proteger tu cuenta.
          </p>
        </div>
        <p className="relative z-10 text-xs text-muted-on-dark">
          Acceso restringido al equipo pastoral y administrativo autorizado.
        </p>
      </aside>

      <div className="relative flex items-center justify-center overflow-hidden px-4 py-10 sm:px-8">
        <EmblemaParroquia
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-[28rem] w-auto -translate-x-1/2 -translate-y-1/2 text-ink/[0.06] lg:hidden"
        />
        <div className="relative z-10 w-full max-w-md rounded-lg border border-sand bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-5 lg:hidden">
            <img
              src={logoColor}
              alt="Parroquia Señor de la Exaltación"
              width={239}
              height={134}
              className="h-11 w-auto"
            />
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">
            Parroquia Señor de la Exaltación
          </p>
          <h1 className="mt-1.5 font-body text-2xl font-semibold tracking-tight text-ink">
            Restablecer contraseña
          </h1>

          {estado === 'validando' && (
            <p role="status" className="mt-8 flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Comprobando el enlace…
            </p>
          )}

          {estado === 'invalido' && (
            <div className="mt-6 flex flex-col gap-5">
              <Aviso tipo="error">
                <p>{mensajeInvalido}</p>
              </Aviso>
              <Link
                to="/admin/recuperar-contrasena"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 ease-salida hover:bg-gold-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Pedir un enlace nuevo
              </Link>
              <div className="flex justify-center">
                <Link
                  to="/admin/login"
                  className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline decoration-sand underline-offset-4 transition-colors duration-150 ease-salida hover:decoration-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Volver a iniciar sesión
                </Link>
              </div>
            </div>
          )}

          {estado === 'listo' && (
            <div className="mt-6">
              <p className="mb-6 text-sm text-muted">
                Escribe una contraseña nueva para tu cuenta del panel de gestión.
              </p>
              <FormularioNuevaContrasena
                textoBoton="Guardar contraseña"
                onEnviar={guardarNuevaContrasena}
                onErrorToken={(mensaje) => {
                  setMensajeInvalido(mensaje);
                  setEstado('invalido');
                }}
              />
            </div>
          )}

          {estado === 'completado' && (
            <div className="mt-6 flex flex-col gap-5">
              <Aviso tipo="exito">
                <p>Tu contraseña se cambió. Ya puedes iniciar sesión.</p>
              </Aviso>
              <Link
                to="/admin/login"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 ease-salida hover:bg-gold-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Iniciar sesión
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
