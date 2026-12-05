import React, { useEffect, useState } from 'react';
import { RACE_TRACKS, type TrackId } from '@apex-horizon/shared';
import { apiClient, type ApiLeaderboardEntry } from '../../../network/ApiClient';
import { formatRaceTime, playClick } from '../common/UiPrimitives';

const TRACK_OPTIONS: TrackId[] = [
  'apex_circuit',
  'apex_time_trial',
  'coastal_sprint',
  'kurogane_sprint',
  'dockside_drift',
];

export const LeaderboardModal: React.FC<{
  initialTrackId?: TrackId;
  onClose: () => void;
}> = ({ initialTrackId = 'apex_circuit', onClose }) => {
  const [trackId, setTrackId] = useState<TrackId>(initialTrackId);
  const [entries, setEntries] = useState<ApiLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiClient
      .getLeaderboard(trackId)
      .then((res) => {
        if (!active) return;
        setEntries(res.entries);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Leaderboard server offline');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [trackId]);

  const track = RACE_TRACKS[trackId];

  return (
    <div
      data-testid="modal-leaderboard"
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
          maxWidth: 740,
          maxHeight: '88vh',
          borderRadius: 18,
          padding: 26,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
              Server-Validated Global Records
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 900 }}>
              Global Leaderboards
            </h2>
          </div>
          <button
            type="button"
            data-testid="btn-leaderboard-close"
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

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {TRACK_OPTIONS.map((id) => (
            <button
              key={id}
              type="button"
              data-testid={`lb-track-${id}`}
              className={trackId === id ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
              style={{ padding: '7px 12px', fontSize: 12 }}
              onClick={() => {
                playClick();
                setTrackId(id);
              }}
            >
              {RACE_TRACKS[id].name}
            </button>
          ))}
        </div>

        {loading && <div style={{ fontSize: 13, color: '#94a3b8' }}>Loading leaderboard...</div>}
        {error && <div style={{ fontSize: 13, color: '#f43f5e' }}>{error}</div>}

        {!loading && !error && entries.length === 0 && (
          <div className="apex-card" style={{ padding: 18, borderRadius: 12, fontSize: 13, color: '#94a3b8' }}>
            No validated records yet for {track.name}. Complete a session to set the pace!
          </div>
        )}

        {!loading && entries.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {entries.map((e, idx) => (
              <div
                key={e.id}
                className={idx === 0 ? 'apex-card-selected' : 'apex-card'}
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="tabular-nums" style={{ fontWeight: 900, color: idx === 0 ? '#eab308' : '#38bdf8', width: 28 }}>
                    #{idx + 1}
                  </span>
                  <div>
                    <div style={{ fontWeight: 800 }}>{e.username}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      {e.vehicleClass.toUpperCase()} · Peak {Math.round(e.maxSpeedKmh)} km/h
                    </div>
                  </div>
                </div>
                <div className="tabular-nums" style={{ fontWeight: 900, color: track.mode === 'drift' ? '#e879f9' : '#f8fafc' }}>
                  {track.mode === 'drift'
                    ? `${e.driftScore.toLocaleString()} PTS`
                    : formatRaceTime(e.lapTimeMs)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
