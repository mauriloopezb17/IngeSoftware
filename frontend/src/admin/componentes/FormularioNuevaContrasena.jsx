import { useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

import { ErrorApi } from '../../services/clienteHttp.js';
import { Aviso, Boton, CampoTexto } from '../ui/index.js';

const MINIMO_CONTRASENA = 10;
const MAXIMO_CONTRASENA = 200;

function validarLocal({ contrasenaNueva, confirmacion }) {
  const errores = {};
  if (!contrasenaNueva) {
    errores.contrasenaNueva = 'Escribe una contraseña nueva.';
  } else if (contrasenaNueva.length < MINIMO_CONTRASENA) {
    errores.contrasenaNueva = `Debe tener al menos ${MINIMO_CONTRASENA} caracteres.`;
  } else if (contrasenaNueva.length > MAXIMO_CONTRASENA) {
    errores.contrasenaNueva = `Debe tener como máximo ${MAXIMO_CONTRASENA} caracteres.`;
  }

  if (!confirmacion) {
    errores.confirmacion = 'Vuelve a escribir la contraseña para confirmarla.';
  } else if (confirmacion !== contrasenaNueva) {
    errores.confirmacion = 'Las contraseñas no coinciden.';
  }

  return errores;
}

// Formulario reutilizable para elegir una contraseña nueva (recuperación e invitación en ola 2).
export default function FormularioNuevaContrasena({
  titulo,
  textoBoton = 'Guardar contraseña',
  onEnviar,
  onErrorToken,
}) {
  const [contrasenaNueva, setContrasenaNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [verNueva, setVerNueva] = useState(false);
  const [verConfirmacion, setVerConfirmacion] = useState(false);
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [enviando, setEnviando] = useState(false);

  const refNueva = useRef(null);
  const refConfirmacion = useRef(null);

  function enfocarPrimerError(errs) {
    if (errs.contrasenaNueva) refNueva.current?.focus();
    else if (errs.confirmacion) refConfirmacion.current?.focus();
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (enviando) return;

    const erroresLocales = validarLocal({ contrasenaNueva, confirmacion });
    setErrorGeneral('');
    setErrores(erroresLocales);
    if (Object.keys(erroresLocales).length) {
      enfocarPrimerError(erroresLocales);
      return;
    }

    setEnviando(true);
    try {
      await onEnviar(contrasenaNueva);
    } catch (error) {
      if (error instanceof ErrorApi && error.estado === 400 && error.detalles?.length) {
        const errorToken = error.detalles.find((d) => d.campo === 'token');
        if (errorToken && onErrorToken) {
          onErrorToken(errorToken.mensaje);
          return;
        }
        const delServidor = {};
        for (const { campo, mensaje } of error.detalles) delServidor[campo] ??= mensaje;
        setErrores(delServidor);
        enfocarPrimerError(delServidor);
      } else {
        setErrorGeneral(
          error instanceof ErrorApi ? error.message : 'No se pudo guardar la contraseña.',
        );
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={manejarEnvio} noValidate className="flex flex-col gap-5">
      {titulo && <h2 className="text-lg font-semibold text-ink">{titulo}</h2>}

      {errorGeneral && (
        <Aviso tipo="error">
          <p>{errorGeneral}</p>
        </Aviso>
      )}

      <CampoTexto
        etiqueta="Contraseña nueva"
        type={verNueva ? 'text' : 'password'}
        name="contrasenaNueva"
        autoComplete="new-password"
        ayuda="Mínimo 10 caracteres."
        value={contrasenaNueva}
        onChange={(e) => setContrasenaNueva(e.target.value)}
        error={errores.contrasenaNueva}
        ref={refNueva}
        lado={
          <button
            type="button"
            onClick={() => setVerNueva((v) => !v)}
            aria-label={verNueva ? 'Ocultar contraseña nueva' : 'Mostrar contraseña nueva'}
            aria-pressed={verNueva}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted transition-colors duration-150 ease-salida hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink motion-reduce:transition-none"
          >
            {verNueva ? (
              <EyeOff className="size-5" aria-hidden="true" />
            ) : (
              <Eye className="size-5" aria-hidden="true" />
            )}
          </button>
        }
      />

      <CampoTexto
        etiqueta="Confirmar contraseña"
        type={verConfirmacion ? 'text' : 'password'}
        name="confirmacion"
        autoComplete="new-password"
        value={confirmacion}
        onChange={(e) => setConfirmacion(e.target.value)}
        error={errores.confirmacion}
        ref={refConfirmacion}
        lado={
          <button
            type="button"
            onClick={() => setVerConfirmacion((v) => !v)}
            aria-label={
              verConfirmacion
                ? 'Ocultar confirmación de contraseña'
                : 'Mostrar confirmación de contraseña'
            }
            aria-pressed={verConfirmacion}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted transition-colors duration-150 ease-salida hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink motion-reduce:transition-none"
          >
            {verConfirmacion ? (
              <EyeOff className="size-5" aria-hidden="true" />
            ) : (
              <Eye className="size-5" aria-hidden="true" />
            )}
          </button>
        }
      />

      <Boton type="submit" variante="primario" cargando={enviando} className="w-full">
        {enviando ? 'Guardando…' : textoBoton}
      </Boton>
    </form>
  );
}
