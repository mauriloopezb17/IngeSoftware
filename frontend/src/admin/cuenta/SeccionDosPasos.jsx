import { useEffect, useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';

import { extraerErroresApi } from '../contenido/componentes/errores.js';
import {
  CLAVE_SESION,
  activarDosPasosApi,
  confirmarDosPasosApi,
  desactivarDosPasosApi,
} from '../sesion/api.js';
import { useSesion } from '../sesion/SesionContexto.js';
import { Aviso, Boton, CampoTexto, Insignia, useToast } from '../ui/index.js';

export default function SeccionDosPasos() {
  const { usuario } = useSesion();
  const queryClient = useQueryClient();
  const toast = useToast();
  const idTitulo = useId();

  const activa = Boolean(usuario?.dosPasos?.activa);
  const exigida = Boolean(usuario?.dosPasos?.exigida);

  const [pasoActivar, setPasoActivar] = useState(null); // { correoParcial, expiraEn }
  const [codigo, setCodigo] = useState('');
  const [esperaReenvio, setEsperaReenvio] = useState(0);

  const [pidiendoDesactivar, setPidiendoDesactivar] = useState(false);
  const [contrasena, setContrasena] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);

  const [erroresCampo, setErroresCampo] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');

  useEffect(() => {
    if (esperaReenvio <= 0) return undefined;
    const t = setTimeout(() => setEsperaReenvio((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [esperaReenvio]);

  const { mutate: solicitarActivacion, isPending: enviandoCodigo } = useMutation({
    mutationFn: activarDosPasosApi,
    onSuccess: (datos) => {
      setPasoActivar(datos);
      setCodigo('');
      setErroresCampo({});
      setErrorGeneral('');
      setEsperaReenvio(60);
    },
    onError: (err) => {
      const { general } = extraerErroresApi(err);
      setErrorGeneral(general || err.message);
      if (err.estado === 429 && err.reintentarEnSegundos) {
        setEsperaReenvio(err.reintentarEnSegundos);
      }
    },
  });

  const { mutate: confirmarActivacion, isPending: confirmando } = useMutation({
    mutationFn: confirmarDosPasosApi,
    onSuccess: async () => {
      setPasoActivar(null);
      setCodigo('');
      setErroresCampo({});
      setErrorGeneral('');
      await queryClient.invalidateQueries({ queryKey: CLAVE_SESION, exact: true });
      toast.exito('Verificación en dos pasos activada.');
    },
    onError: (err) => {
      const { general, campos } = extraerErroresApi(err);
      setErroresCampo(campos);
      setErrorGeneral(general);
    },
  });

  const { mutate: desactivar, isPending: desactivando } = useMutation({
    mutationFn: desactivarDosPasosApi,
    onSuccess: async () => {
      setPidiendoDesactivar(false);
      setContrasena('');
      setErroresCampo({});
      setErrorGeneral('');
      await queryClient.invalidateQueries({ queryKey: CLAVE_SESION, exact: true });
      toast.exito('Verificación en dos pasos desactivada.');
    },
    onError: (err) => {
      const { general, campos } = extraerErroresApi(err);
      setErroresCampo(campos);
      setErrorGeneral(general);
    },
  });

  function manejarConfirmar(evento) {
    evento.preventDefault();
    const limpio = codigo.replace(/\D/g, '');
    if (!/^\d{6}$/.test(limpio)) {
      setErroresCampo({ codigo: 'Escribe el código de 6 dígitos que enviamos a tu correo.' });
      setErrorGeneral('');
      return;
    }
    setErroresCampo({});
    setErrorGeneral('');
    confirmarActivacion({ codigo: limpio });
  }

  function manejarDesactivar(evento) {
    evento.preventDefault();
    if (!contrasena) {
      setErroresCampo({ contrasena: 'Escribe tu contraseña.' });
      setErrorGeneral('');
      return;
    }
    setErroresCampo({});
    setErrorGeneral('');
    desactivar({ contrasena });
  }

  return (
    <section
      aria-labelledby={idTitulo}
      className="rounded-lg border border-sand bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={idTitulo} className="flex items-center gap-2 text-lg font-semibold text-ink">
            <ShieldCheck className="size-5 text-ink" aria-hidden="true" />
            Verificación en dos pasos
          </h2>
          <p className="mt-1 text-sm text-muted">
            Al iniciar sesión te enviaremos un código de 6 dígitos a tu correo para confirmar que eres tú.
          </p>
        </div>

        <Insignia tono={activa || exigida ? 'verde' : 'neutro'}>
          {exigida ? 'Exigida por el administrador' : activa ? 'Activa' : 'Desactivada'}
        </Insignia>
      </div>

      {errorGeneral && (
        <div className="mt-4">
          <Aviso tipo="error">
            <p>{errorGeneral}</p>
          </Aviso>
        </div>
      )}

      {exigida ? (
        <p className="mt-4 text-sm text-muted">
          El administrador de la parroquia exige la verificación en dos pasos en tu cuenta, por lo que no puede desactivarse desde aquí.
        </p>
      ) : activa ? (
        pidiendoDesactivar ? (
          <form onSubmit={manejarDesactivar} noValidate className="mt-4 flex flex-col gap-4">
            <CampoTexto
              etiqueta="Contraseña actual"
              type={verContrasena ? 'text' : 'password'}
              name="contrasenaDesactivar"
              autoComplete="current-password"
              ayuda="Confirma tu contraseña para desactivar la verificación en dos pasos."
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
              error={erroresCampo.contrasena}
              disabled={desactivando}
              lado={
                <button
                  type="button"
                  onClick={() => setVerContrasena((v) => !v)}
                  aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={verContrasena}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted transition-colors duration-150 ease-salida hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
                >
                  {verContrasena ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              }
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Boton
                type="button"
                variante="secundario"
                disabled={desactivando}
                onClick={() => {
                  setPidiendoDesactivar(false);
                  setContrasena('');
                  setErroresCampo({});
                  setErrorGeneral('');
                }}
              >
                Cancelar
              </Boton>
              <Boton type="submit" variante="primario" cargando={desactivando}>
                {desactivando ? 'Desactivando…' : 'Confirmar desactivación'}
              </Boton>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex justify-end">
            <Boton
              type="button"
              variante="secundario"
              onClick={() => {
                setPidiendoDesactivar(true);
                setErrorGeneral('');
                setErroresCampo({});
              }}
            >
              Desactivar
            </Boton>
          </div>
        )
      ) : pasoActivar ? (
        <form onSubmit={manejarConfirmar} noValidate className="mt-4 flex flex-col gap-4">
          <p className="text-sm text-ink">
            Te enviamos un código de 6 dígitos a{' '}
            <strong className="font-semibold">{pasoActivar.correoParcial}</strong>.
          </p>
          <CampoTexto
            etiqueta="Código de verificación"
            type="text"
            name="codigoActivar"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            ayuda="Es de un solo uso y vence en 10 minutos."
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
            error={erroresCampo.codigo}
            disabled={confirmando}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={enviandoCodigo || esperaReenvio > 0}
              onClick={() => solicitarActivacion()}
              className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline decoration-sand underline-offset-4 transition-colors duration-150 ease-salida hover:decoration-gold disabled:cursor-not-allowed disabled:text-muted disabled:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {esperaReenvio > 0
                ? `Reenviar código (${esperaReenvio} s)`
                : enviandoCodigo
                  ? 'Enviando…'
                  : 'Reenviar código'}
            </button>
            <div className="flex flex-wrap gap-2">
              <Boton
                type="button"
                variante="secundario"
                disabled={confirmando}
                onClick={() => {
                  setPasoActivar(null);
                  setCodigo('');
                  setErroresCampo({});
                  setErrorGeneral('');
                }}
              >
                Cancelar
              </Boton>
              <Boton type="submit" variante="primario" cargando={confirmando}>
                {confirmando ? 'Confirmando…' : 'Confirmar activación'}
              </Boton>
            </div>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex justify-end">
          <Boton
            type="button"
            variante="primario"
            cargando={enviandoCodigo}
            onClick={() => {
              setErrorGeneral('');
              setErroresCampo({});
              solicitarActivacion();
            }}
          >
            {enviandoCodigo ? 'Enviando código…' : 'Activar'}
          </Boton>
        </div>
      )}
    </section>
  );
}
