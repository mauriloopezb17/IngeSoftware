import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';

import logoBlanco from '../../assets/parroquia/logos/logo-horizontal-blanco.svg';
import logoColor from '../../assets/parroquia/logos/logo-horizontal-color.svg';
import FormularioNuevaContrasena from '../componentes/FormularioNuevaContrasena.jsx';
import { activarCuentaApi, validarInvitacionApi } from '../cuenta/api.js';
import { CLAVE_SESION, CLAVE_SESION_VENCIDA } from '../sesion/api.js';
import { Aviso } from '../ui/index.js';
import EmblemaParroquia from './EmblemaParroquia.jsx';

function extraerTokenDelHash() {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return '';
  return new URLSearchParams(hash).get('token')?.trim() ?? '';
}

export default function ActivarCuenta() {
  const queryClient = useQueryClient();
  const navegar = useNavigate();

  // Se lee el token una sola vez al montar y se borra de la URL de inmediato.
  const [token] = useState(() => extraerTokenDelHash());
  const [estado, setEstado] = useState(token ? 'validando' : 'invalido');
  const [mensajeInvalido, setMensajeInvalido] = useState(
    'El enlace de invitación no es válido o ya venció. Pide al administrador que te envíe uno nuevo.',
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

    validarInvitacionApi({ token })
      .then(({ valido }) => {
        if (!cancelado) setEstado(valido ? 'listo' : 'invalido');
      })
      .catch(() => {
        if (!cancelado) {
          setMensajeInvalido('No se pudo comprobar el enlace de invitación. Inténtalo de nuevo.');
          setEstado('invalido');
        }
      });

    return () => {
      cancelado = true;
    };
  }, [token]);

  async function activarCuenta(contrasenaNueva) {
    const usuario = await activarCuentaApi({ token, contrasenaNueva });
    queryClient.setQueryData(CLAVE_SESION_VENCIDA, false);
    queryClient.setQueryData(CLAVE_SESION, usuario);
    navegar('/admin/inicio', { replace: true });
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
            Bienvenido al panel parroquial.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-muted-on-dark">
            Elige tu contraseña personal para activar tu cuenta y comenzar a trabajar en el panel.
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
            Activar cuenta
          </h1>

          {estado === 'validando' && (
            <div role="status" className="mt-6 flex items-center gap-3 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Comprobando enlace de invitación…</span>
            </div>
          )}

          {estado === 'invalido' && (
            <div className="mt-6 space-y-5">
              <Aviso tipo="error" titulo="Enlace no disponible">
                <p>{mensajeInvalido}</p>
              </Aviso>
              <Link
                to="/admin/login"
                className="inline-flex min-h-11 items-center rounded-sm bg-gold px-4 py-2 text-sm font-semibold text-ink transition-colors duration-150 ease-salida hover:bg-gold-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Ir a iniciar sesión
              </Link>
            </div>
          )}

          {estado === 'listo' && (
            <div className="mt-6">
              <FormularioNuevaContrasena
                titulo="Bienvenido/a, elige tu contraseña"
                textoBoton="Activar cuenta"
                onEnviar={activarCuenta}
                onErrorToken={(mensaje) => {
                  setMensajeInvalido(mensaje);
                  setEstado('invalido');
                }}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
