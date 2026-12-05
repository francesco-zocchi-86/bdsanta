# Guida Audio Qwen TTS — `public/audio/`

Questa cartella ospita i file audio preregistrati (generati esternamente con **Qwen TTS** o altro sintetizzatore vocale) per la console **ANDREACALM™ AI**.

L’applicazione funziona completamente anche **senza nessun file MP3** grazie al fallback automatico su sintesi vocale browser; l’aggiunta dei file in questa directory attiva istantaneamente la riproduzione ad alta qualità e il caching offline PWA.

---

## 1. Struttura e Naming Convention

```text
public/audio/
├── calm/
│   ├── l1-01.mp3 ... l1-30.mp3   (30 frasi Livello 1 — Headroom Nominale)
│   ├── l2-01.mp3 ... l2-30.mp3   (30 frasi Livello 2 — Early Saturation)
│   ├── l3-01.mp3 ... l3-30.mp3   (30 frasi Livello 3 — Compressione Attiva)
│   ├── l4-01.mp3 ... l4-30.mp3   (30 frasi Livello 4 — Pre-Clipping)
│   └── l5-01.mp3 ... l5-30.mp3   (30 frasi Livello 5 — Hard Limiter)
└── zen/
    ├── morning-firmware-init.mp3
    ├── management-meeting-prep.mp3
    ├── acceptance-alternative-opinions.mp3
    ├── ego-garbage-collection.mp3
    ├── emergency-cooling.mp3
    ├── post-meeting-recovery.mp3
    ├── smart-working-zen.mp3
    └── incremental-inner-peace.mp3
```

### Tabella completa dei file supportati

| Modulo / Sezione | Pattern / Path esatto | Quantità | Origine testi per Qwen TTS |
| --- | --- | ---: | --- |
| **Emergency Calm — L1** | `public/audio/calm/l1-01.mp3` … `l1-30.mp3` | 30 | `src/data/calmPhrases.json` (`id`: `l1-01`…`l1-30`, campo `text`) |
| **Emergency Calm — L2** | `public/audio/calm/l2-01.mp3` … `l2-30.mp3` | 30 | `src/data/calmPhrases.json` (`id`: `l2-01`…`l2-30`, campo `text`) |
| **Emergency Calm — L3** | `public/audio/calm/l3-01.mp3` … `l3-30.mp3` | 30 | `src/data/calmPhrases.json` (`id`: `l3-01`…`l3-30`, campo `text`) |
| **Emergency Calm — L4** | `public/audio/calm/l4-01.mp3` … `l4-30.mp3` | 30 | `src/data/calmPhrases.json` (`id`: `l4-01`…`l4-30`, campo `text`) |
| **Emergency Calm — L5** | `public/audio/calm/l5-01.mp3` … `l5-30.mp3` | 30 | `src/data/calmPhrases.json` (`id`: `l5-01`…`l5-30`, campo `text`) |
| **Daily Zen — Morning** | `public/audio/zen/morning-firmware-init.mp3` | 1 | `src/data/zenSessions.json` (`morning-firmware-init`, `steps[].text`) |
| **Daily Zen — Meeting Prep** | `public/audio/zen/management-meeting-prep.mp3` | 1 | `src/data/zenSessions.json` (`management-meeting-prep`, `steps[].text`) |
| **Daily Zen — Acceptance** | `public/audio/zen/acceptance-alternative-opinions.mp3` | 1 | `src/data/zenSessions.json` (`acceptance-alternative-opinions`, `steps[].text`) |
| **Daily Zen — Ego GC** | `public/audio/zen/ego-garbage-collection.mp3` | 1 | `src/data/zenSessions.json` (`ego-garbage-collection`, `steps[].text`) |
| **Daily Zen — Cooling** | `public/audio/zen/emergency-cooling.mp3` | 1 | `src/data/zenSessions.json` (`emergency-cooling`, `steps[].text`) |
| **Daily Zen — Recovery** | `public/audio/zen/post-meeting-recovery.mp3` | 1 | `src/data/zenSessions.json` (`post-meeting-recovery`, `steps[].text`) |
| **Daily Zen — Smart Working** | `public/audio/zen/smart-working-zen.mp3` | 1 | `src/data/zenSessions.json` (`smart-working-zen`, `steps[].text`) |
| **Daily Zen — Incremental** | `public/audio/zen/incremental-inner-peace.mp3` | 1 | `src/data/zenSessions.json` (`incremental-inner-peace`, `steps[].text`) |

> **Nota su Modalità Assistita (`src/data/meetingPrep.json`)**: le azioni rapide usano i file `calm/l2-26.mp3`, `calm/l2-01.mp3`, `calm/l3-14.mp3`, `calm/l4-25.mp3` e `calm/l5-01.mp3`, quindi vengono coperte automaticamente dal set `public/audio/calm/`.

---

## 2. Specifiche consigliate per l’export da Qwen TTS

- **Formato**: MP3 (`.mp3`), mono, bitrate `96–128 kbps` (ottimo compromesso tra chiarezza vocale e peso del bundle GitHub Pages).
- **Sample rate**: `24 kHz` o `44.1 kHz`.
- **Loudness**: normalizzare intorno a `-16 LUFS` con picchi massimi a `-1.5 dBTP` per evitare salti di volume rispetto ai toni di sistema.
- **Lingua / prosodia**: italiano (`it-IT`), tono caldo, pacato, leggermente lento (stile console studio / mentor tecnico).
- **Deploy progressivo**: puoi aggiungere anche solo un sottoinsieme di file (es. solo le 8 tracce `zen/` o le frasi `l4`/`l5`). Ogni file presente verrà usato subito; quelli assenti useranno il fallback TTS.

---

## 3. Caching Offline PWA (Workbox `CacheFirst`)

La configurazione PWA in `vite.config.ts` registra una regola di runtime caching dedicata ai file audio:

- **Pattern intercettato**: `/\/audio\/.*\.(mp3|wav|ogg)$/i`
- **Strategia**: `CacheFirst` (cache `andreacalm-audio-v1`)
- **Limiti**: massimo `200` file in cache (sufficiente per tutte le 150 frasi Calm + le 8 sessioni Zen) con scadenza `60 giorni` (`60 * 60 * 24 * 60` secondi).

Perché non sono inclusi nel precache iniziale (`globPatterns`)?
Per mantenere leggero il primo caricamento della PWA su mobile: ogni file audio viene scaricato su richiesta alla prima riproduzione e poi servito istantaneamente dalla cache Workbox anche offline.

---

## 4. Fallback automatico su `window.speechSynthesis` (`it-IT`)

Il player (`src/utils/audioPlayer.ts`) risolve il percorso relativo rispettando `import.meta.env.BASE_URL` (fondamentale su GitHub Pages con subpath `/<repo>/`) e segue questo flusso:

1. Esegue una richiesta `fetch(url, { method: 'HEAD' })` e memorizza il risultato in una cache in memoria (`fileExistsCache`).
2. Verifica che la risposta sia `res.ok` **e** che l’header `Content-Type` inizi con `audio/` (in questo modo eventuali fallback HTML `404.html` o `index.html` non vengono mai scambiati per MP3 validi).
3. Se il file audio è valido, lo riproduce tramite `HTMLAudioElement` (`source: 'file'`).
4. Se il file manca, la risposta non è `audio/*` oppure `audio.play()` fallisce (es. autoplay policy o errore di rete offline per file non ancora in cache), attiva automaticamente `window.speechSynthesis` selezionando una voce italiana (`it-IT` o prefisso `it`) con velocità di default `rate: 0.96` (`source: 'tts'`).
5. Se `speechSynthesis` non è disponibile nell’ambiente corrente, termina in modo sicuro senza eccezioni (`source: 'silent'`).
