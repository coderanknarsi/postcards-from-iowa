import { useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  Camera,
  HeartHandshake,
  History,
  Layers,
  LogOut,
  Menu,
  ShieldCheck,
  Ticket,
  Trophy,
  X,
} from 'lucide-react';
import { APP_NAME } from '../brand';
import { AdminAuthGate } from './auth/AdminAuthGate';
import { ActivityPanel } from './panels/ActivityPanel';
import { LevelAuditPanel } from './panels/LevelAuditPanel';
import { LevelHealthPanel } from './panels/LevelHealthPanel';
import { OffersPanel } from './panels/OffersPanel';
import { PhotosPanel } from './panels/PhotosPanel';
import { PrizesPanel } from './panels/PrizesPanel';
import { ReportsPanel } from './panels/ReportsPanel';
import { SeasonalCollectionsPanel } from './panels/SeasonalCollectionsPanel';
import { SponsorsPanel } from './panels/SponsorsPanel';
import { getAdminEnvLabel } from './supabaseAdmin';

type AdminTab =
  | 'photos'
  | 'seasonal'
  | 'levels'
  | 'level-health'
  | 'prizes'
  | 'sponsors'
  | 'offers'
  | 'reports'
  | 'activity';

const NAV_ITEMS: Array<{ id: AdminTab; label: string; sub: string; icon: typeof Camera }> = [
  { id: 'photos', label: 'Photos & Daily', sub: 'Crop, playtest & schedule', icon: Camera },
  { id: 'seasonal', label: 'Seasonal Collections', sub: 'Yearly albums, boards & archive', icon: Calendar },
  { id: 'levels', label: 'Level Art Audit', sub: 'Compare real photos vs. puzzle boards', icon: Layers },
  { id: 'level-health', label: 'Level Quality & Health', sub: 'Static levels:verify audit & PostHog links', icon: Activity },
  { id: 'prizes', label: 'Prizes & Standings', sub: 'Audits, periods & shipping', icon: Trophy },
  { id: 'sponsors', label: 'Sponsors & Flights', sub: 'Agreements & placements', icon: HeartHandshake },
  { id: 'offers', label: 'Neighbor Perks', sub: 'Single-use Iowa codes', icon: Ticket },
  { id: 'reports', label: 'Sponsor Reports', sub: 'CSV & 1-page PDF proof', icon: BarChart3 },
  { id: 'activity', label: 'Activity Log', sub: 'Append-only audit trail', icon: History },
];

export function AdminApp() {
  const [activeTab, setActiveTab] = useState<AdminTab>('photos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const envLabel = getAdminEnvLabel();

  const notify = (msg: string) => {
    setToast(msg);
  };

  return (
    <AdminAuthGate>
      {({ email, isSandbox, signOut }) => (
        <div className="adm-shell">
          <header className="adm-topbar no-print">
            <div className="adm-topbar-left">
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm adm-mobile-nav-btn"
                aria-label="Toggle navigation"
                onClick={() => setMobileMenuOpen((v) => !v)}
              >
                {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
              </button>
              <div className="adm-brand">
                <span className="adm-brand-badge">IA</span>
                <div>
                  <strong>{APP_NAME}</strong>
                  <small>Private Operations Console</small>
                </div>
              </div>
              <span className={`adm-env-pill env-${envLabel.toLowerCase()}`}>
                {isSandbox ? 'LOCAL SANDBOX' : envLabel.toUpperCase()}
              </span>
            </div>

            <div className="adm-topbar-right">
              <span className="adm-mfa-pill" title="Verified Owner + TOTP Authenticator Assurance Level 2">
                <ShieldCheck size={14} /> {isSandbox ? 'Dev Sandbox' : 'MFA aal2'}
              </span>
              <span className="adm-user-email">{email}</span>
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => void signOut()}>
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </header>

          {toast && (
            <div className="adm-toast no-print" role="status">
              <span>{toast}</span>
              <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}>
                <X size={15} />
              </button>
            </div>
          )}

          <div className="adm-body">
            <aside className={`adm-sidebar no-print ${mobileMenuOpen ? 'is-open' : ''}`}>
              <nav aria-label="Admin sections">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`adm-nav-item ${active ? 'on' : ''}`}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                    >
                      <Icon size={17} />
                      <span>
                        <b>{item.label}</b>
                        <small>{item.sub}</small>
                      </span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            <main className="adm-main">
              <div className="adm-main-head no-print">
                <div>
                  <h1>{NAV_ITEMS.find((i) => i.id === activeTab)?.label}</h1>
                  <p>{NAV_ITEMS.find((i) => i.id === activeTab)?.sub}</p>
                </div>
              </div>

              {activeTab === 'photos' && <PhotosPanel onToast={notify} />}
              {activeTab === 'seasonal' && <SeasonalCollectionsPanel onToast={notify} />}
              {activeTab === 'levels' && <LevelAuditPanel onToast={notify} />}
              {activeTab === 'level-health' && <LevelHealthPanel onToast={notify} />}
              {activeTab === 'prizes' && <PrizesPanel onToast={notify} />}
              {activeTab === 'sponsors' && <SponsorsPanel onToast={notify} />}
              {activeTab === 'offers' && <OffersPanel onToast={notify} />}
              {activeTab === 'reports' && <ReportsPanel onToast={notify} />}
              {activeTab === 'activity' && <ActivityPanel onToast={notify} />}
            </main>
          </div>
        </div>
      )}
    </AdminAuthGate>
  );
}
