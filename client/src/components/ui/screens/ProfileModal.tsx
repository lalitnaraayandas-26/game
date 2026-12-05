import React, { useEffect, useState } from 'react';
import { apiClient, type ApiTelemetrySession } from '../../../network/ApiClient';
import { useAuthStore } from '../../../state/authStore';
import { formatRaceTime, playClick } from '../common/UiPrimitives';

export const ProfileModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    token,
    user,
    profile,
    guestCredits,
    authError,
    busy,
    login,
    register,
    logout,
    clearError,
  } = useAuthStore();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sessions, setSessions] = useState<ApiTelemetrySession[]>([]);

  useEffect(() => {
    let active = true;
    apiClient
      .getTelemetrySessions(token, 6)
      .then((res) => {
        if (active) setSessions(res.sessions);
      })
      .catch(() => {
        // ignore when offline
      });
    return () => {
      active = false;
    };
  }, [token, profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    playClick();
    if (tab === 'login') {
      await login(email.trim() || username.trim(), password);
    } else {
      await register(username.trim(), email.trim(), password);
    }
  };

  return (
    <div
      data-testid="modal-profile"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 40,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(6, 9, 17, 0.85)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <div
        className="apex-panel apex-scroll"
        style={{
          width: '100%',
          maxWidth: 640,
          maxHeight: '88vh',
          borderRadius: 18,
          padding: 26,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
              Pilot Career & Cloud Save
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 900 }}>
              {user ? user.username : 'Guest Pilot'}
            </h2>
          </div>
          <button
            type="button"
            data-testid="btn-profile-close"
            className="apex-btn apex-btn-ghost"
            style={{ padding: '7px 14px', fontSize: 12 }}
            onClick={() => {
              playClick();
              onClose();
            }}
          >
            Close
          </button>
        </div>

        {/* Career Summary */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          <div className="apex-card" style={{ padding: 12, borderRadius: 10 }}>
            <div style={{ fontSize: 10, color: '#94a3b8', textTransform: 'uppercase' }}>Credits</div>
            <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900, color: '#eab308' }}>
              {(profile ? profile.credits : guestCredits).toLocaleString()} CR
            </div>
          </div>
          <div className="apex-card" style={{ padding: 12, borderRadius: 10 }}>
            <div style={{ fontSize: 10, color: '#94a3b8', textTransform: 'uppercase' }}>Level</div>
            <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900, color: '#38bdf8' }}>
              {profile ? profile.level : 1}
            </div>
          </div>
          <div className="apex-card" style={{ padding: 12, borderRadius: 10 }}>
            <div style={{ fontSize: 10, color: '#94a3b8', textTransform: 'uppercase' }}>Races / Wins</div>
            <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900 }}>
              {profile ? `${profile.totalRaces} / ${profile.totalWins}` : '0 / 0'}
            </div>
          </div>
          <div className="apex-card" style={{ padding: 12, borderRadius: 10 }}>
            <div style={{ fontSize: 10, color: '#94a3b8', textTransform: 'uppercase' }}>Drift Total</div>
            <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900, color: '#e879f9' }}>
              {(profile ? profile.totalDriftPoints : 0).toLocaleString()}
            </div>
          </div>
        </div>

        {user ? (
          <div className="apex-card" style={{ padding: 14, borderRadius: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{user.email}</div>
              <div style={{ fontSize: 11, color: '#10b981' }}>Synced to SQLite Career Backend</div>
            </div>
            <button
              type="button"
              data-testid="btn-logout"
              className="apex-btn apex-btn-secondary"
              style={{ padding: '7px 14px', fontSize: 12 }}
              onClick={() => {
                playClick();
                logout();
              }}
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="apex-card" style={{ padding: 16, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                data-testid="tab-login"
                className={tab === 'login' ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                style={{ flex: 1, padding: '7px 10px', fontSize: 12 }}
                onClick={() => {
                  clearError();
                  setTab('login');
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                data-testid="tab-register"
                className={tab === 'register' ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                style={{ flex: 1, padding: '7px 10px', fontSize: 12 }}
                onClick={() => {
                  clearError();
                  setTab('register');
                }}
              >
                Create Account
              </button>
            </div>

            {tab === 'register' && (
              <input
                data-testid="input-auth-username"
                type="text"
                required
                minLength={3}
                placeholder="Pilot Handle (3-24 chars)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: '#090e1a',
                  color: '#f8fafc',
                }}
              />
            )}

            <input
              data-testid="input-auth-email"
              type={tab === 'register' ? 'email' : 'text'}
              required
              placeholder={tab === 'register' ? 'Email address' : 'Email or Pilot Handle'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid rgba(148,163,184,0.25)',
                background: '#090e1a',
                color: '#f8fafc',
              }}
            />

            <input
              data-testid="input-auth-password"
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid rgba(148,163,184,0.25)',
                background: '#090e1a',
                color: '#f8fafc',
              }}
            />

            {authError && (
              <div data-testid="auth-error-msg" style={{ fontSize: 12, color: '#f43f5e', fontWeight: 700 }}>
                {authError}
              </div>
            )}

            <button
              type="submit"
              data-testid="btn-auth-submit"
              disabled={busy}
              className="apex-btn apex-btn-primary"
              style={{ padding: '10px 16px', fontSize: 13 }}
            >
              {busy ? 'Connecting...' : tab === 'login' ? 'Sign In & Sync' : 'Register & Save Career'}
            </button>
          </form>
        )}

        {/* Recent Telemetry Sessions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
            Recent Telemetry Sessions
          </div>
          {sessions.length === 0 ? (
            <div style={{ fontSize: 12, color: '#64748b' }}>
              Complete a race or drift session to log server telemetry.
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="apex-card"
                style={{
                  padding: '9px 12px',
                  borderRadius: 9,
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                }}
              >
                <span>
                  <strong>{s.trackId}</strong> · {s.vehicleClass.toUpperCase()} ({s.mode})
                </span>
                <span className="tabular-nums" style={{ color: '#38bdf8' }}>
                  {Math.round(s.topSpeedKmh)} km/h peak · {formatRaceTime(s.durationMs)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
