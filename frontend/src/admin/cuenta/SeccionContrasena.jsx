import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';

import { extraerErroresApi } from '../contenido/componentes/errores.js';
import { Aviso, Boton, CampoTexto, useToast } from '../ui/index.js';
import { cambiarContrasena } from './api.js';

function BotonMostrar({ visible, onToggle, etiqueta }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? `Ocultar ${etiqueta}` : `Mostrar ${etiqueta}`}
      className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors duration-150 ease-salida hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
    >
      {visible ? (
        <EyeOff className="size-4" aria-hidden="true" />
      ) : (
        <Eye className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}

export default function SeccionContrasena() {
  const toast = useToast();
  const idTitulo = useId();

  const [contrasenaActual, setContrasenaActual] = useState('');
  const [contrasenaNueva, setContrasenaNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [verActual, setVerActual] = useState(false);
  const [verNueva, setVerNueva] = useState(false);
  const [verConfirmacion, setVerConfirmacion] = useState(false);
  const [erroresCampo, setErroresCampo] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');

  const { mutate, isPending } = useMutation({
    mutationFn: cambiarContrasena,
    onSuccess: () => {
      setContrasenaActual('');
      setContrasenaNueva('');
      setConfirmacion('');
      setErroresCampo({});
      setErrorGeneral('');
      toast.exito('Tu contraseña se cambió.');
    },
    onError: (err) => {
      const { general, campos } = extraerErroresApi(err);
      setErroresCampo(campos);
      setErrorGeneral(general);
    },
  });

  function enviar(evento) {
    evento.preventDefault();
    const errores = {};
    if (!contrasenaActual) errores.contrasenaActual = 'Escribe tu contraseña actual.';
    if (contrasenaNueva.length < 10) {
      errores.contrasenaNueva = 'La nueva contraseña debe tener al menos 10 caracteres.';
    }
    if (confirmacion !== contrasenaNueva) {
      errores.confirmacion = 'Las contraseñas no coinciden.';
    }
    if (Object.keys(errores).length > 0) {
      setErroresCampo(errores);
      setErrorGeneral('');
      return;
    }

    setErroresCampo({});
    setErrorGeneral('');
    mutate({ contrasenaActual, contrasenaNueva });
  }

  return (
    <section
      aria-labelledby={idTitulo}
      className="rounded-lg border border-sand bg-white p-5 sm:p-6"
    >
      <h2 id={idTitulo} className="text-lg font-semibold text-ink">
        Contraseña
      </h2>
      <p className="mt-1 text-sm text-muted">
        Al cambiarla se cerrará tu sesión en los demás dispositivos.
      </p>

      <form onSubmit={enviar} noValidate className="mt-4 flex flex-col gap-4">
        {errorGeneral && (
          <Aviso tipo="error">
            <p>{errorGeneral}</p>
          </Aviso>
        )}

        <CampoTexto
          etiqueta="Contraseña actual"
          type={verActual ? 'text' : 'password'}
          autoComplete="current-password"
          value={contrasenaActual}
          onChange={(e) => setContrasenaActual(e.target.value)}
          error={erroresCampo.contrasenaActual}
          disabled={isPending}
          lado={
            <BotonMostrar
              visible={verActual}
              onToggle={() => setVerActual((v) => !v)}
              etiqueta="contraseña actual"
            />
          }
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <CampoTexto
            etiqueta="Nueva contraseña"
            type={verNueva ? 'text' : 'password'}
            autoComplete="new-password"
            value={contrasenaNueva}
            onChange={(e) => setContrasenaNueva(e.target.value)}
            ayuda="Mínimo 10 caracteres y distinta de la actual."
            error={erroresCampo.contrasenaNueva}
            disabled={isPending}
            lado={
              <BotonMostrar
                visible={verNueva}
                onToggle={() => setVerNueva((v) => !v)}
                etiqueta="nueva contraseña"
              />
            }
          />

          <CampoTexto
            etiqueta="Confirmar nueva contraseña"
            type={verConfirmacion ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
            error={erroresCampo.confirmacion}
            disabled={isPending}
            lado={
              <BotonMostrar
                visible={verConfirmacion}
                onToggle={() => setVerConfirmacion((v) => !v)}
                etiqueta="confirmación de contraseña"
              />
            }
          />
        </div>

        <div className="flex justify-end">
          <Boton type="submit" variante="primario" cargando={isPending}>
            {isPending ? 'Cambiando…' : 'Cambiar contraseña'}
          </Boton>
        </div>
      </form>
    </section>
  );
}
