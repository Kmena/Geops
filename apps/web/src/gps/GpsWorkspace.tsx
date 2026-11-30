import './gps.css';
import { GpsLiveWorkspace } from './GpsLiveWorkspace.js';

export type GpsSection = 'policies' | 'devices' | 'sessions' | 'executive';

const sectionCopy: Record<GpsSection, { title: string; description: string }> = {
  policies: {
    title: 'Políticas GPS',
    description: 'Consulta y administra las políticas disponibles en el servidor.',
  },
  devices: {
    title: 'Dispositivos GPS',
    description: 'Consulta ubicaciones y estado de los dispositivos autorizados.',
  },
  sessions: {
    title: 'Sesiones GPS',
    description: 'Revisa sesiones programadas y efectivas por dispositivo.',
  },
  executive: {
    title: 'Resumen ejecutivo',
    description: 'Estado de preparación técnica del entorno actual.',
  },
};

export function GpsWorkspace({ section }: { section: GpsSection }) {
  const { title, description } = sectionCopy[section];

  return (
    <div className="gps-workspace">
      <div className="gps-intro">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>
      <GpsLiveWorkspace section={section} />
    </div>
  );
}
