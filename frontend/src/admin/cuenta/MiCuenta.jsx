import { useRef } from 'react';

import { useSesion } from '../sesion/SesionContexto.js';
import { EncabezadoPantalla } from '../ui/index.js';
import SeccionContrasena from './SeccionContrasena.jsx';
import SeccionDatosPersonales from './SeccionDatosPersonales.jsx';
import SeccionDosPasos from './SeccionDosPasos.jsx';

export default function MiCuenta() {
  const { usuario } = useSesion();
  const tituloRef = useRef(null);

  return (
    <section className="mx-auto max-w-3xl">
      <EncabezadoPantalla
        titulo="Mi cuenta"
        descripcion="Actualiza tus datos de contacto o cambia tu contraseña de acceso."
        headingRef={tituloRef}
      />

      {usuario && (
        <div className="mt-6 flex flex-col gap-6">
          <SeccionDatosPersonales key={usuario.id} />
          <SeccionContrasena />
          <SeccionDosPasos />
        </div>
      )}
    </section>
  );
}
