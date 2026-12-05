# ANDREACALM™ AI v2.3 — Patience Enhancement Kit (BDSanta 2026)

Console PWA mobile-first progettata per l’ecosistema **BDsound / BDSanta 2026**: **VU Meter vocale in tempo reale**, **sessioni Zen con musica ambient random & varianti vocali**, e **Brain Reset** con **13 mini-giochi interattivi** (1 Flagship Sci-Fi + 12 giochi tecnici rilassanti).

Funziona **100% client-side nel browser**, senza server, senza API key, con supporto **offline-first PWA** e **deep-link QR**.

---

## 1. Struttura a 3 Tab Compatti

L’interfaccia mobile-first (`360px–430px`) è organizzata in 3 tab principali nell’header:

| Tab | Vista (`?view=`) | Descrizione |
| --- | --- | --- |
| **VU Meter** | `vu` *(alias `agc`)* | *Vocal Unstability Meter* con analisi microfono Web Audio API (`src/dsp/agcEngine.ts`, `src/hooks/useMicrophoneAgc.ts`), parametri DSP compatti in accordion, calibrazione noise floor, modalità test `[Test Sim]` e **45 frasi Qwen TTS** su 3 fasce (`warn`, `clip`, `red`) con selezione anti-ripetizione. |
| **Zen** | `zen` | **5 modalità respiratorie** (`morning-boot`, `pre-meeting-buffer`, `emergency-cooling`, `incremental-peace`, `smart-working-reset`), cerchio multi-layer fluido a 60fps, **45 micro-frasi vocali** (3 slot × 3 varianti = 27 combinazioni per sessione) e **musica ambient random Google Flow** con fade-in e ducking automatico. |
| **Brain Reset** | `reset` | **13 mini-giochi** touch-friendly senza timer stressanti: **1 Flagship Sci-Fi** (*Gargantua Physics Lab*) + **12 mini-giochi tecnici** suddivisi in `DSP/Audio`, `HW/FPGA` e `Code/AI`. |

### I 13 Mini-Giochi di Brain Reset (`?view=reset&game=<id>`)

- **Flagship Sci-Fi (`scifi`)**:
  - `gargantua`: **Gargantua Physics Lab** — buco nero relativistico 60fps con disco di accrescimento Doppler, 5 casi *Interstellar*, 3 casi Hard Sci-Fi e Orbital Sandbox.
- **DSP & Audio (`dsp`)**:
  - `phase-lock`: **Phase Lock** (oscilloscopio target vs onda utente + battimenti Web Audio)
  - `asrc-drift`: **ASRC & Clock Drift** (stima deriva `±ppm` e centraggio FIFO al 50%)
  - `notch-hunter`: **Notch Hunter** (FFT live con filtro notch `f` / `Q` anti-feedback)
  - `pole-zero`: **Pole-Zero Zen** (cerchio unitario `|z| = 1` e stabilità IIR BIBO)
  - `beamformer`: **Beamformer Aim** (diagramma polare array 4 microfoni `AF(θ)`)
- **Embedded, FPGA & Elettronica (`hw`)**:
  - `hex-calm`: **Hex Calm** (registro 8-bit LED con operatori bitwise)
  - `rtos-scheduler`: **RTOS Scheduler** (timeline 10ms `AUDIO_DMA`, `DSP_FRAME`, `CAN_BUS`, `UI_LED`)
  - `fpga-timing`: **Timing Closure** (pipeline RTL, `Setup Slack` / `Hold Slack`)
  - `signal-integrity`: **Signal Integrity (RLC)** (step response linea I2S/clock, terminazione `R_s` e `C`)
- **Codice & AI (`code`)**:
  - `deadlock-unwind`: **Deadlock Unwind** (lock ordering, priority inversion e buffer lock-free)
  - `context-denoiser`: **Context Denoiser** (pulizia context window da rumore e scope creep)
  - `llm-tuner`: **LLM Temp & Top-P** (distribuzione token e sweet spot probabilistico)

---

## 2. Architettura Audio: 90 Frasi Qwen TTS + Musica Google Flow

- **90 Frasi Qwen TTS** (`src/data/vuPhrases.json` + `src/data/zenSessions.json`):
  - `45` frasi VU Meter in `public/audio/vu/vu-{warn,clip,red}-{01..15}.mp3`
  - `45` micro-frasi Zen in `public/audio/zen/zen-{boot,meet,cool,inc,sw}-{open,mid,end}-{1..3}.mp3`
  - Generabili localmente in batch con [`scripts/generate_qwen_tts.py`](./scripts/generate_qwen_tts.py)
  - Fallback automatico trasparente su `window.speechSynthesis` (`it-IT`) se i file `.mp3` non sono ancora presenti.
- **Musica Ambient Random Google Flow** (`src/data/musicTracks.json`, `src/utils/musicPlayer.ts`):
  - Tracce pronte in `public/audio/music/ambient-01.mp3` … `ambient-08.mp3`.
  - Verifica non bloccante tramite `CacheStorage` + `HEAD` (`content-type: audio/`): se la cartella è vuota, resta silenziosamente disattivata senza errori.
  - Selezione random anti-repeat, auto-next a fine traccia, fade-in dolce fino a `0.34` e **ducking automatico a `0.09`** quando parte qualsiasi voce guida in `src/utils/audioPlayer.ts`.
- **Caching Offline PWA**: Workbox `CacheFirst` (`andreacalm-audio-v1`) in `vite.config.ts` su `/\/audio\/.*\.(mp3|wav|ogg|m4a)$/i` (`maxEntries: 150`).

Per dettagli completi su generazione TTS e musica ambient, consulta [`public/audio/README.md`](./public/audio/README.md).

---

## 3. Avvio locale, Test, Typecheck e Build

Requisiti: **Node.js 20+** e **npm**.

```bash
# 1. Installa le dipendenze
npm install

# 2. Avvia il server di sviluppo Vite
npm run dev

# 3. Esegui la suite di test (Vitest)
npm run test

# 4. Verifica strict TypeScript (tsc --noEmit)
npm run typecheck

# 5. Genera la build di produzione in dist/
npm run build
```

---

## 4. Deploy su GitHub Pages

La pipeline CI/CD in [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) compila e pubblica su GitHub Pages impostando automaticamente `VITE_BASE_PATH=/${{ github.event.repository.name }}/` (con fallback [`public/404.html`](./public/404.html) che preserva query string e deep link).

---

## 5. Deep-Link QR Code (`src/utils/deepLink.ts`)

Tutti i link supportano `?view=vu|zen|reset` (con alias legacy `agc` → `vu`) e i parametri opzionali `&session=` e `&game=`.

| Target / Contesto | Query String QR | Note |
| --- | --- | --- |
| **Home / VU Meter** | `?view=vu` | Apre il Vocal Unstability Meter (default anche senza parametri). |
| **Alias legacy AGC** | `?view=agc` | Mappato automaticamente su `vu`. |
| **Zen — Selezione / Player** | `?view=zen` | Scelta delle 5 modalità respiratorie. |
| **Zen — Morning Boot** | `?view=zen&session=morning-boot` | 2 min · `4-2-6` |
| **Zen — Pre-Meeting Buffer** | `?view=zen&session=pre-meeting-buffer` | 2 min · `4-4-6` |
| **Zen — Emergency Cooling** | `?view=zen&session=emergency-cooling` | 90 sec · `4-2-7` |
| **Zen — Incremental Peace** | `?view=zen&session=incremental-peace` | 3 min · `4-2-6-2` |
| **Zen — Smart Working Reset** | `?view=zen&session=smart-working-reset` | 4 min · `4-4-8` |
| **Brain Reset — Hub 13 Giochi** | `?view=reset` | Griglia completa dei 13 mini-giochi. |
| **Brain Reset — Gargantua Lab** | `?view=reset&game=gargantua` | Flagship Sci-Fi 60fps (*Interstellar* & Hard Sci-Fi). |
| **Brain Reset — ASRC & Clock Drift** | `?view=reset&game=asrc-drift` | Esempio deep-link diretto a un mini-gioco DSP. |
| **Brain Reset — Altri Giochi** | `?view=reset&game=<id>` | Valori validi: `phase-lock`, `notch-hunter`, `pole-zero`, `beamformer`, `hex-calm`, `rtos-scheduler`, `fpga-timing`, `signal-integrity`, `deadlock-unwind`, `context-denoiser`, `llm-tuner`. |
