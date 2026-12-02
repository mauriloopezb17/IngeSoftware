import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';

import logoBlanco from '../../assets/parroquia/logos/logo-horizontal-blanco.svg';
import logoColor from '../../assets/parroquia/logos/logo-horizontal-color.svg';
import { ErrorApi } from '../../services/clienteHttp.js';
import { solicitarRecuperacionApi } from '../sesion/api.js';
import { Aviso, Boton, CampoTexto } from '../ui/index.js';
import EmblemaParroquia from './EmblemaParroquia.jsx';

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validarCorreo(correo) {
  if (!correo) return 'Escribe tu correo.';
  if (correo.length > 120) return 'El correo puede tener hasta 120 caracteres.';
  if (!REGEX_CORREO.test(correo)) {
    return 'Escribe un correo válido, por ejemplo nombre@parroquia.org.';
  }
  return '';
}

export default function RecuperarContrasena() {
  const [correo, setCorreo] = useState('');
  const [errorCorreo, setErrorCorreo] = useState('');
  const [errorGeneral, setErrorGeneral] = useState('');
  const [mensajeEnviado, setMensajeEnviado] = useState('');
  const [enviando, setEnviando] = useState(false);

  const refCorreo = useRef(null);

  async function enviar(evento) {
    evento.preventDefault();
    if (enviando) return;

    const limpio = correo.trim();
    const errorLocal = validarCorreo(limpio);
    setErrorGeneral('');
    setErrorCorreo(errorLocal);
    if (errorLocal) {
      refCorreo.current?.focus();
      return;
    }

    setEnviando(true);
    try {
      const datos = await solicitarRecuperacionApi({ correo: limpio });
      setMensajeEnviado(datos.mensaje);
    } catch (error) {
      if (error instanceof ErrorApi && error.estado === 400 && error.detalles?.length) {
        const detalleCorreo = error.detalles.find((d) => d.campo === 'correo');
        setErrorCorreo(detalleCorreo?.mensaje ?? error.message);
        refCorreo.current?.focus();
      } else if (error instanceof ErrorApi && error.estado === 503) {
        setErrorGeneral(
          'El envío de correos no está configurado. Pide al administrador que restablezca tu contraseña.',
        );
      } else {
        setErrorGeneral(
          error instanceof ErrorApi ? error.message : 'No se pudo enviar la solicitud.',
        );
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-panel font-body text-ink lg:grid-cols-2">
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
            Recupera el acceso a tu cuenta.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-muted-on-dark">
            Te enviaremos un enlace de un solo uso válido por 30 minutos para que elijas una contraseña nueva.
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
            Recuperar contraseña
          </h1>

          {mensajeEnviado ? (
            <div className="mt-6 flex flex-col gap-5">
              <Aviso tipo="exito">
                <p>{mensajeEnviado}</p>
              </Aviso>
              <Link
                to="/admin/login"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 ease-salida hover:bg-gold-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Volver a iniciar sesión
              </Link>
            </div>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted">
                Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.
              </p>

              <form onSubmit={enviar} noValidate className="mt-7 flex flex-col gap-5">
                {errorGeneral && (
                  <Aviso tipo="error">
                    <p>{errorGeneral}</p>
                  </Aviso>
                )}

                <CampoTexto
                  etiqueta="Correo electrónico"
                  type="email"
                  name="correo"
                  autoComplete="email"
                  inputMode="email"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  error={errorCorreo}
                  ref={refCorreo}
                />

                <Boton type="submit" variante="primario" cargando={enviando} className="w-full">
                  {enviando ? 'Enviando…' : 'Enviar enlace'}
                </Boton>

                <div className="flex justify-center">
                  <Link
                    to="/admin/login"
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink underline decoration-sand underline-offset-4 transition-colors duration-150 ease-salida hover:decoration-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Volver a iniciar sesión
                  </Link>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
