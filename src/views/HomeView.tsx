import { Activity, ArrowRight, Gamepad2, Sparkles, Wind } from 'lucide-react';
import type { AppRoute } from '../types';
import { BrandLogo } from '../components/BrandLogo';

export interface HomeViewProps {
  onNavigate: (route: AppRoute) => void;
}

const WAVE_BARS = [14, 24, 18, 38, 28, 52, 34, 64, 46, 56, 30, 44, 22, 32, 16];

export function HomeView({ onNavigate }: HomeViewProps) {
  const baseUrl = import.meta.env.BASE_URL;

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* Hero Card — ANDREA DSP™ Welcome */}
      <section
        className="panel"
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: '20px 16px 18px',
          background:
            'radial-gradient(circle at 50% -10%, rgba(0, 230, 255, 0.14), transparent 55%), radial-gradient(circle at 85% 10%, rgba(212, 175, 55, 0.14), transparent 45%), #172434',
          border: '1px solid rgba(212, 175, 55, 0.34)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 10,
          }}
        >
          <BrandLogo size={58} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span
              className="mono"
              style={{
                fontSize: '0.68rem',
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#D4AF37',
                fontWeight: 700,
              }}
            >
              Digital Serenity Processor · BdSanta 2026
            </span>
            <h2
              style={{
                margin: 0,
                fontSize: '1.42rem',
                fontWeight: 700,
                color: '#E2E8F0',
                letterSpacing: '-0.01em',
              }}
            >
              Bentornato, Andrea
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: '0.88rem',
                color: '#94A3B8',
              }}
            >
              Pronto a processare il segnale? Un passo alla volta, un decibel alla volta.
            </p>
          </div>

          {/* Discreet illuminated waveform signature */}
          <div
            aria-hidden="true"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              height: 44,
              margin: '4px 0',
              width: '100%',
            }}
          >
            {WAVE_BARS.map((h, i) => (
              <span
                key={i}
                style={{
                  width: 3,
                  height: Math.round(h * 0.62),
                  borderRadius: 999,
                  background:
                    i === 7
                      ? 'linear-gradient(180deg, #E2E8F0, #00E6FF)'
                      : i % 3 === 0
                        ? 'linear-gradient(180deg, #D4AF37, rgba(212, 175, 55, 0.25))'
                        : 'linear-gradient(180deg, #00E6FF, rgba(0, 230, 255, 0.2))',
                  boxShadow:
                    i >= 5 && i <= 9 ? '0 0 10px rgba(0, 230, 255, 0.45)' : 'none',
                  opacity: 0.88,
                }}
              />
            ))}
          </div>

          {/* Primary CTA Pill */}
          <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 360 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate({ view: 'vu' })}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <Activity size={17} aria-hidden="true" />
              <span>Avvia VU Meter</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate({ view: 'zen', session: 'emergency-cooling' })}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <Wind size={17} aria-hidden="true" />
              <span>Cooling 90s</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3 Core Modules */}
      <section className="stack" style={{ gap: 10 }} aria-label="Moduli principali">
        <button
          type="button"
          className="panel"
          onClick={() => onNavigate({ view: 'vu' })}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 15px',
            textAlign: 'left',
            cursor: 'pointer',
            width: '100%',
            border: '1px solid rgba(0, 230, 255, 0.28)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(0, 230, 255, 0.12)',
                border: '1px solid rgba(0, 230, 255, 0.35)',
                color: '#00E6FF',
                flexShrink: 0,
              }}
            >
              <Activity size={20} aria-hidden="true" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: '#E2E8F0', fontSize: '0.98rem' }}>VU Meter</strong>
                <span className="badge cat-signal">Signal Processing</span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>
                Vocal Unstability Meter live con 45 interventi vocali italiani.
              </p>
            </div>
          </div>
          <ArrowRight size={18} color="#00E6FF" style={{ flexShrink: 0 }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="panel"
          onClick={() => onNavigate({ view: 'zen' })}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 15px',
            textAlign: 'left',
            cursor: 'pointer',
            width: '100%',
            border: '1px solid rgba(16, 185, 129, 0.3)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#10B981',
                flexShrink: 0,
              }}
            >
              <Wind size={20} aria-hidden="true" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: '#E2E8F0', fontSize: '0.98rem' }}>Zen</strong>
                <span className="badge cat-recovery">Recovery Protocol</span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>
                5 modalità guidate con loto organico, 45 frasi e musica ambient.
              </p>
            </div>
          </div>
          <ArrowRight size={18} color="#10B981" style={{ flexShrink: 0 }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="panel"
          onClick={() => onNavigate({ view: 'reset' })}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 15px',
            textAlign: 'left',
            cursor: 'pointer',
            width: '100%',
            border: '1px solid rgba(167, 139, 250, 0.3)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(167, 139, 250, 0.12)',
                border: '1px solid rgba(167, 139, 250, 0.35)',
                color: '#A78BFA',
                flexShrink: 0,
              }}
            >
              <Gamepad2 size={20} aria-hidden="true" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: '#E2E8F0', fontSize: '0.98rem' }}>Brain Reset</strong>
                <span className="badge cat-system">System Control</span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>
                11 giochi interattivi DSP, FPGA, Embedded, Codice, AI e Sci-Fi.
              </p>
            </div>
          </div>
          <ArrowRight size={18} color="#A78BFA" style={{ flexShrink: 0 }} aria-hidden="true" />
        </button>
      </section>

      {/* Legendary Flagship Shortcut */}
      <button
        type="button"
        className="panel"
        onClick={() => onNavigate({ view: 'reset', game: 'gargantua' })}
        style={{
          padding: 0,
          overflow: 'hidden',
          textAlign: 'left',
          cursor: 'pointer',
          width: '100%',
          border: '1px solid rgba(212, 175, 55, 0.45)',
          background: '#172434',
        }}
      >
        <div
          style={{
            position: 'relative',
            height: 112,
            width: '100%',
            background: 'linear-gradient(135deg, #0B1220, #2C3E50)',
          }}
        >
          <img
            src={`${baseUrl}assets/games/gargantua.jpg`}
            alt="Gargantua: No Time for Hollywood"
            loading="lazy"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
              opacity: 0.84,
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(11,18,32,0.12) 0%, rgba(11,18,32,0.88) 100%)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 14,
              right: 14,
              bottom: 12,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div>
              <span className="badge cat-legendary" style={{ marginBottom: 4, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Sparkles size={11} aria-hidden="true" />
                <span>LEGENDARY · IN EVIDENZA</span>
              </span>
              <div style={{ color: '#E2E8F0', fontWeight: 700, fontSize: '0.96rem' }}>
                Gargantua: No Time for Hollywood
              </div>
            </div>
            <ArrowRight size={18} color="#D4AF37" style={{ flexShrink: 0 }} aria-hidden="true" />
          </div>
        </div>
      </button>

      <p
        className="mono"
        style={{
          margin: '2px 0 6px',
          textAlign: 'center',
          fontSize: '0.7rem',
          color: '#64748B',
        }}
      >
        100% locale · Zero server · Offline PWA · ANDREA DSP™ BdSanta 2026
      </p>
    </div>
  );
}
