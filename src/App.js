import React, { useMemo, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';

const API_BASE = process.env.REACT_APP_API_BASE || "http://localhost:8080";


function App() {
  const [url, setUrl] = useState('');
  const [videoInfo, setVideoInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const [status, setStatus] = useState('');

  const isBusy = loading || descargando;

  const sanitizeFilename = (name) => {
    return (name || 'video')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
  };

  const canSearch = useMemo(() => url.trim().length > 0 && !isBusy, [url, isBusy]);

  const buscarInfo = async () => {
    if (!url.trim()) return alert('Por favor, pega un link de YouTube');

    setLoading(true);
    setStatus('🔎 Buscando video y calidades...');
    setVideoInfo(null);

    try {
      const res = await fetch(`${API_BASE}/api/info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
      });

      const text = await res.text();
      if (!res.ok) throw new Error(text || 'Error consultando /api/info');

      const data = JSON.parse(text);

      if (!data?.formats || !Array.isArray(data.formats)) {
        throw new Error('Respuesta inválida: no viene "formats".');
      }

      // Solo MP4/H264 para evitar descargas que no abren
      const isH264 = (v) => typeof v === 'string' && v.includes('avc1');

      const bestFormatsMap = data.formats.reduce((acc, current) => {
        const hasVideo = current.vcodec !== 'none';
        const hasHeight = !!current.height;
        const isMp4 = current.ext === 'mp4';
        const h264 = isH264(current.vcodec || '');

        if (hasVideo && hasHeight && isMp4 && h264) {
          const h = current.height;
          const existing = acc[h];

          const currentScore = (current.filesize || 0) || (current.tbr || 0);
          const existingScore = existing ? ((existing.filesize || 0) || (existing.tbr || 0)) : -1;

          if (!existing || currentScore > existingScore) {
            acc[h] = current;
          }
        }
        return acc;
      }, {});

      const uniqueFormats = Object.values(bestFormatsMap).sort((a, b) => b.height - a.height);

      setVideoInfo({
        title: data.title,
        thumbnail: data.thumbnail,
        formats: uniqueFormats,
      });

      if (uniqueFormats.length === 0) {
        setStatus('⚠️ Este video no ofrece MP4/H264 (solo VP9/WebM). Prueba otro video.');
      } else {
        setStatus('');
      }
    } catch (e) {
      setStatus(`❌ ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const descargarCalidad = async (formatId) => {
    setDescargando(true);
    setStatus('⏳ Procesando y uniendo audio/video...');

    try {
      const res = await fetch(`${API_BASE}/api/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), formatId }),
      });

      const contentType = res.headers.get('content-type') || '';

      if (!res.ok || contentType.includes('application/json') || contentType.includes('text/')) {
        const errText = await res.text();
        throw new Error(errText || 'Error descargando');
      }

      const dispo = res.headers.get('content-disposition') || '';
      const match = dispo.match(/filename="(.+)"/);
      const serverFilename = match?.[1];

      const safeTitle = sanitizeFilename(videoInfo?.title);
      const fallbackFilename = `${safeTitle}.mp4`;
      const filename = serverFilename ? sanitizeFilename(serverFilename) : fallbackFilename;

      setStatus('📥 Descargando archivo...');

      const blob = await res.blob();
      if (blob.size < 1024) throw new Error('Archivo muy pequeño: probable fallo del servidor');

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);

      setStatus('✅ ¡Listo! Descarga completada.');
    } catch (e) {
      setStatus(`❌ Falló la descarga: ${e.message}`);
    } finally {
      setDescargando(false);
    }
  };

  // -------- UI helpers (SOLO DISEÑO, no cambia lógica) --------

  const getStatusKind = (msg) => {
    const m = (msg || '').toLowerCase();
    if (!msg) return 'none';
    if (m.includes('❌') || m.includes('falló') || m.includes('error')) return 'error';
    if (m.includes('✅') || m.includes('completada')) return 'success';
    if (m.includes('buscando')) return 'search';
    if (m.includes('procesando') || m.includes('uniendo')) return 'process';
    if (m.includes('descargando') || m.includes('recibiendo')) return 'download';
    if (m.includes('⚠️')) return 'warn';
    return 'info';
  };

  const statusKind = getStatusKind(status);
  const showBanner = Boolean(status);

  const ProgressBar = ({ variant }) => {
    const wrap = {
      height: 10,
      borderRadius: 999,
      background: 'rgba(255,255,255,0.10)',
      border: '1px solid rgba(255,255,255,0.10)',
      overflow: 'hidden',
    };

    const gradient =
      variant === 'search'
        ? 'linear-gradient(90deg, rgba(59,130,246,1), rgba(99,102,241,1))'
        : variant === 'download'
        ? 'linear-gradient(90deg, rgba(34,197,94,1), rgba(59,130,246,1))'
        : 'linear-gradient(90deg, rgba(239,68,68,1), rgba(245,158,11,1))';

    const bar = {
      height: '100%',
      width: '42%',
      borderRadius: 999,
      background: gradient,
      animation: 'slide 1.15s ease-in-out infinite',
    };

    return (
      <div style={wrap} aria-label="progress">
        <div style={bar} />
      </div>
    );
  };

  const DownloadLogo = () => (
    <div style={styles.logo} aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3v10"
          stroke="rgba(11,16,32,0.95)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M8.5 10.5L12 13.9l3.5-3.4"
          stroke="rgba(11,16,32,0.95)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M5 17.5c2.3 2.2 11.7 2.2 14 0"
          stroke="rgba(11,16,32,0.95)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );

  const styles = {
    page: {
      minHeight: '100vh',
      padding: '28px 16px',
      fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      background:
        'radial-gradient(1200px 800px at 20% 10%, rgba(99,102,241,0.25), transparent 60%),' +
        'radial-gradient(1000px 700px at 90% 10%, rgba(236,72,153,0.20), transparent 55%),' +
        'linear-gradient(180deg, #0b1020 0%, #080a12 100%)',
      color: '#e5e7eb',
      display: 'flex',
      justifyContent: 'center',
    },
    container: { width: '100%', maxWidth: 980 },

    header: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 18,
    },
    brand: { display: 'flex', alignItems: 'center', gap: 12 },
    logo: {
      width: 44,
      height: 44,
      borderRadius: 14,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(135deg, rgba(239,68,68,1), rgba(99,102,241,1))',
      boxShadow: '0 12px 30px rgba(0,0,0,.35)',
      border: '1px solid rgba(255,255,255,0.12)',
    },

    titleWrap: { lineHeight: 1.1 },
    h1: { margin: 0, fontSize: 22, fontWeight: 900, letterSpacing: -0.3 },
    sub: { margin: '6px 0 0', fontSize: 13, color: '#9ca3af' },

    card: {
      background: 'rgba(17, 24, 39, 0.72)',
      border: '1px solid rgba(255,255,255,0.10)',
      borderRadius: 18,
      boxShadow: '0 18px 55px rgba(0,0,0,.45)',
      overflow: 'hidden',
      backdropFilter: 'blur(10px)',
    },
    cardBody: { padding: 18 },

    inputRow: {
      display: 'grid',
      gridTemplateColumns: '1fr auto',
      gap: 10,
      alignItems: 'center',
    },
    input: {
      width: '100%',
      padding: '12px 12px',
      borderRadius: 12,
      border: '1px solid rgba(255,255,255,0.12)',
      outline: 'none',
      background: 'rgba(0,0,0,0.30)',
      color: '#e5e7eb',
      fontSize: 14,
    },
    primaryBtn: {
      padding: '12px 14px',
      borderRadius: 12,
      border: '1px solid rgba(255,255,255,0.12)',
      fontWeight: 800,
      cursor: isBusy ? 'not-allowed' : 'pointer',
      opacity: isBusy ? 0.6 : 1,
      transition: 'transform .08s ease, opacity .2s ease',
      userSelect: 'none',
      whiteSpace: 'nowrap',
      background: 'linear-gradient(135deg, rgba(99,102,241,1), rgba(236,72,153,1))',
      color: '#0b1020',
    },

    banner: {
      marginTop: 12,
      padding: 12,
      borderRadius: 14,
      border: '1px solid rgba(255,255,255,0.10)',
      background: 'rgba(0,0,0,0.25)',
      display: 'grid',
      gap: 10,
    },
    bannerRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    bannerText: (kind) => ({
      fontSize: 13,
      fontWeight: 700,
      color:
        kind === 'error'
          ? '#fecaca'
          : kind === 'success'
          ? '#bbf7d0'
          : kind === 'warn'
          ? '#fde68a'
          : '#e5e7eb',
      opacity: 0.95,
      wordBreak: 'break-word',
    }),
    badge: {
      fontSize: 12,
      padding: '4px 10px',
      borderRadius: 999,
      background: isBusy ? 'rgba(251,191,36,0.16)' : 'rgba(34,197,94,0.14)',
      border: `1px solid ${isBusy ? 'rgba(251,191,36,0.30)' : 'rgba(34,197,94,0.28)'}`,
      color: isBusy ? '#fbbf24' : '#22c55e',
      fontWeight: 800,
    },

    videoGrid: {
      display: 'grid',
      gridTemplateColumns: '340px 1fr',
      gap: 16,
      padding: 18,
      borderTop: '1px solid rgba(255,255,255,0.08)',
    },
    thumb: {
      width: '100%',
      borderRadius: 16,
      border: '1px solid rgba(255,255,255,0.10)',
      boxShadow: '0 14px 40px rgba(0,0,0,.45)',
    },
    meta: { display: 'flex', flexDirection: 'column', gap: 10 },
    videoTitle: { margin: 0, fontSize: 16, fontWeight: 900, letterSpacing: -0.2 },
    hint: { margin: 0, fontSize: 13, color: '#9ca3af' },

    chips: { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 },
    chipBtn: (isHi) => ({
      padding: '10px 12px',
      borderRadius: 14,
      border: '1px solid rgba(255,255,255,0.12)',
      background: isHi
        ? 'linear-gradient(135deg, rgba(239,68,68,1), rgba(245,158,11,0.95))'
        : 'linear-gradient(135deg, rgba(59,130,246,1), rgba(99,102,241,1))',
      color: '#0b1020',
      fontWeight: 900,
      cursor: descargando ? 'not-allowed' : 'pointer',
      opacity: descargando ? 0.65 : 1,
      transition: 'transform .08s ease, opacity .2s ease',
    }),

    // responsive
    media: `
      @media (max-width: 860px){
        .yt-grid { grid-template-columns: 1fr !important; }
      }
    `,
    // animation
    keyframes: `
      @keyframes slide {
        0% { transform: translateX(-10%); }
        50% { transform: translateX(150%); }
        100% { transform: translateX(-10%); }
      }
    `,
  };

  const shouldShowProgress =
    statusKind === 'search' || statusKind === 'process' || statusKind === 'download';

  const progressVariant =
    statusKind === 'search' ? 'search' : statusKind === 'download' ? 'download' : 'process';

  return (
    <div style={styles.page}>
      <Analytics />
      <style>{styles.media + styles.keyframes}</style>

      <div style={styles.container}>
        <div style={styles.header}>
          <div style={styles.brand}>
            <DownloadLogo />
            <div style={styles.titleWrap}>
              <h1 style={styles.h1}>YTxDownloader Multi-Quality</h1>
              <p style={styles.sub}>Descarga MP4 por resolución — rápido y limpio</p>
            </div>
          </div>

          <span style={styles.badge}>{isBusy ? 'Trabajando…' : 'Listo ✅'}</span>
        </div>

        <div style={styles.card}>
          <div style={styles.cardBody}>
            <div style={styles.inputRow}>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Pega aquí el link de YouTube…"
                disabled={descargando}
                style={styles.input}
              />
              <button onClick={buscarInfo} disabled={!canSearch} style={styles.primaryBtn}>
                {loading ? 'Buscando…' : 'Buscar'}
              </button>
            </div>

            {showBanner && (
              <div style={styles.banner}>
                <div style={styles.bannerRow}>
                  <span style={styles.bannerText(statusKind)}>{status}</span>
                  <span style={{ fontSize: 12, color: '#9ca3af' }}>
                    {descargando ? 'No cierres la página' : ''}
                  </span>
                </div>

                {shouldShowProgress && <ProgressBar variant={progressVariant} />}
              </div>
            )}
          </div>

          {videoInfo && (
            <div className="yt-grid" style={styles.videoGrid}>
              <div>
                <img src={videoInfo.thumbnail} alt="Preview" style={styles.thumb} />
              </div>

              <div style={styles.meta}>
                <h3 style={styles.videoTitle}>{videoInfo.title}</h3>
                <p style={styles.hint}>
                  Selecciona una calidad. (Mostrando solo formatos MP4/H264 para evitar archivos que no abren)
                </p>

                <div style={styles.chips}>
                  {videoInfo.formats.map((f) => (
                    <button
                      key={f.format_id}
                      onClick={() => descargarCalidad(f.format_id)}
                      disabled={descargando}
                      style={styles.chipBtn(f.height >= 720)}
                      title={`format_id: ${f.format_id} | vcodec: ${f.vcodec}`}
                    >
                      {descargando ? 'Procesando…' : `${f.height}p`}
                      <span style={{ fontWeight: 800, marginLeft: 6, opacity: 0.9 }}>
                        · {f.ext.toUpperCase()}
                      </span>
                    </button>
                  ))}
                </div>

                {videoInfo.formats.length === 0 && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: 12,
                      borderRadius: 12,
                      background: 'rgba(239,68,68,0.12)',
                      border: '1px solid rgba(239,68,68,0.25)',
                    }}
                  >
                    ⚠️ No se encontraron calidades MP4/H264 para este video.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer eliminado como pediste */}
      </div>
    </div>
  );
}

export default App;
