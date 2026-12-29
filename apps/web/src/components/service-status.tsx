import { CaretDownIcon } from '@phosphor-icons/react/ssr';
import { readHealth, type ServiceState } from '@/lib/health';
import { RefreshStatus } from './refresh-status';

const labels: Record<ServiceState, string> = {
  available: 'Connected',
  'not-ready': 'Not ready',
  unavailable: 'Unavailable',
};

export async function ServiceStatus() {
  const [api, database] = await Promise.all([
    readHealth('live'),
    readHealth('ready'),
  ]);
  return (
    <details id="service-status" className="service-status container">
      <summary>
        Service status <CaretDownIcon size={16} aria-hidden="true" />
      </summary>
      <div className="service-status-content">
        <div>
          <h2>Civiq service</h2>
          <p>
            Reporting, tracking and staff tools depend on a healthy database
            connection.
          </p>
        </div>
        <div className="status-results" role="status" aria-live="polite">
          <dl>
            <div>
              <dt>API</dt>
              <dd data-state={api}>{labels[api]}</dd>
            </div>
            <div>
              <dt>Database readiness</dt>
              <dd data-state={database}>{labels[database]}</dd>
            </div>
          </dl>
          <RefreshStatus />
          {database !== 'available' && (
            <p className="status-help">
              The database is not ready. Reports cannot be saved yet.
            </p>
          )}
        </div>
      </div>
    </details>
  );
}
