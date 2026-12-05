# ANDREACALM™ AI — Patience Enhancement Kit (BDSanta 2026)

Console PWA audio-ispirata per gestire **headroom vocale**, **compressione emotiva**, **comunicazione diplomatica** e **decompressione post-meeting**, progettata su misura per l’ecosistema **BDsound / BDSanta 2026**.

Funziona **100% in locale nel browser**, senza server, senza API key e con supporto **offline-first** e **deep-link QR** per scatola, carte fisiche e console.

---

## 1. Moduli implementati (A–G)

| Modulo | Vista (`?view=`) | Descrizione |
| --- | --- | --- |
| **A · Vocal AGC & VU Meter** | `agc` | Analisi microfono in tempo reale via Web Audio API (`src/dsp/agcEngine.ts`, `src/hooks/useMicrophoneAgc.ts`) con smoothing attack/release, hysteresis, peak-hold, calibrazione del noise floor, cooldown anti-spam e modalità `[SIMULAZIONE]` utilizzabile senza microfono. |
| **B · Emergency Calm Console** | `calm` | 150 frasi contestuali suddivise su 5 livelli di escalation (`L1`–`L5` in `src/data/calmPhrases.json`), filtrabili per contesto (`management`, `smart-working`, `code-debate`, `ai-hype`), con selezione anti-ripetizione (`src/utils/antiRepeat.ts`) e riproduzione vocale. |
| **C · Daily Zen Meditations** | `zen` | 8 sessioni guidate (`src/data/zenSessions.json`) con timer respiratorio a 4 fasi (`inhale`, `hold`, `exhale`, `rest`), cue testuali sincronizzati e traccia audio/TTS dedicata. |
| **D · Diplomatic Translator** | `diplomatic` | Motore deterministico offline (`src/utils/diplomaticEngine.ts`, `src/data/diplomaticRules.json`) che stima la riduzione del rumore comunicativo in dB su 3 toni (`diplomatic`, `executive`, `maximum-zen`), normalizza il testo in `CAPS LOCK` e genera un prompt copiabile per eventuali LLM esterni. |
| **E · Physical Reset & 32-Card Deck** | `reset` / `cards` | Protocolli pratici di reset fisico rapido e mazzo completo di **32 carte operative** (`src/data/cards.json`) con istruzioni, note DSP e QR slug univoci. |
| **F · Pre-Meeting Prep & Assisted Mode** | `prep` / `assisted` | Checklist pre-riunione in 6 step e **Modalità Assistita opt-in** (`src/data/meetingPrep.json`) con azioni rapide e non giudicanti pensate per supportare il confronto in stanza o in call. |
| **G · Recovery Log** | `log` | Diario locale per tracciare livello raggiunto, trigger, strategie efficaci e micro-passi incrementali, persistito esclusivamente sul dispositivo. |

---

## 2. Architettura & Privacy

- **Zero server, zero backend, zero API key**: tutta l’elaborazione DSP, il traduttore diplomatico e la gestione delle sessioni girano localmente nel browser.
- **100% locale e persistenza controllata**: preferenze AGC e voci del Recovery Log vengono salvate solo in `localStorage` con prefisso `andreacalm:v1:` (`src/utils/storage.ts`), con fallback automatico in memoria se lo storage del browser è bloccato. Nessun flusso audio viene registrato o trasmesso in rete.
- **PWA Offline-first**: configurata tramite `vite-plugin-pwa` in `vite.config.ts`, con precache dei bundle statici (`js`, `css`, `html`, `svg`, `png`, `json`, `woff2`) e strategia Workbox `CacheFirst` (`andreacalm-audio-v1`) per i file audio riprodotti.
- **Misurazione in dBFS relativi (non dB SPL)**: il VU meter opera su campioni `Float32Array` normalizzati nel range `-60 dBFS … 0 dBFS`. Non è uno strumento fonometrico calibrato in dB SPL fisici: il riferimento va tarato sul proprio microfono/ambiente tramite la funzione di calibrazione del noise floor.
- **Assisted Mode opt-in**: l’accesso ai suggerimenti assistiti in `?view=assisted` è esplicito e volontario; non esiste alcun monitoraggio nascosto o invio automatico di notifiche verso terzi.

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

# (Opzionale) Anteprima locale della build di produzione
npm run preview
```

---

## 4. Audio Qwen TTS in `public/audio/` & Fallback TTS Browser

La console supporta due modalità di riproduzione trasparenti gestite da `src/utils/audioPlayer.ts`:

1. **File preregistrati Qwen TTS (`.mp3`)**: inserendo i file audio in `public/audio/calm/` (`l1-01.mp3` … `l5-30.mp3`) e `public/audio/zen/` (8 meditazioni), l’app li rileva via `HEAD` (verificando `res.ok` e `Content-Type: audio/*`), li riproduce con `HTMLAudioElement` e li memorizza offline nella cache Workbox `CacheFirst`.
2. **Fallback automatico su `window.speechSynthesis` (`it-IT`)**: se un file `.mp3` non è ancora presente (o non è raggiungibile offline prima del primo ascolto), il player ripiega automaticamente sulla sintesi vocale italiana del browser (`rate: 0.96`), senza errori né blocchi dell’interfaccia.

Per la tabella completa dei nomi file, dei testi sorgente e dei parametri di export consigliati, consulta [`public/audio/README.md`](./public/audio/README.md).

---

## 5. Deploy su GitHub Pages

Il repository include la pipeline CI/CD in [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) (trigger su `push` verso `main` e `workflow_dispatch` manuale).

### Configurazione iniziale su GitHub

1. Apri il repository su GitHub e vai in **Settings → Pages**.
2. Sotto **Build and deployment**, imposta **Source** su **GitHub Actions**.
3. Esegui un push su `main` oppure avvia manualmente il workflow dalla tab **Actions**.

### Note su `VITE_BASE_PATH` e fallback SPA (`404.html`)

- In `vite.config.ts`, `base` è impostato su `process.env.VITE_BASE_PATH || './'`.
- Durante la build su GitHub Actions, il workflow imposta automaticamente:
  ```yaml
  VITE_BASE_PATH: /${{ github.event.repository.name }}/
  ```
  Così l’app funziona su qualsiasi nome repository (`https://<utente>.github.io/<nome-repo>/`) senza modificare file di configurazione.
- Per un eventuale deploy su **dominio custom root** (es. `https://andreacalm.tuodominio.it/`), puoi compilare localmente o in CI con `VITE_BASE_PATH=/`.
- [`public/404.html`](./public/404.html) gestisce eventuali URL non trovati preservando query string (`?view=...`) e hash, reindirizzando alla root dell’app senza loop infiniti.

---

## 6. Tabella Link & Query Param per QR Code Fisici

Tutti i deep link accettano i parametri `?view=`, `&level=`, `&session=` e `&card=` definiti in `src/utils/deepLink.ts`.
Prefissa ogni stringa qui sotto con l’URL base della tua distribuzione (es. `https://<utente>.github.io/<repo>/`).

### Link principali (Scatola, Console, Emergency Calm, Daily Zen, Assisted)

| Target fisico / Contesto | Query String | Note |
| --- | --- | --- |
| **Scatola principale / Home** | `?view=agc` | Apre direttamente il Vocal AGC & VU Meter (default anche senza parametri). |
| **VU Meter (Monitoraggio)** | `?view=agc` | Avvio rapido calibrazione microfono o modalità Simulazione. |
| **Emergency Calm — Generico** | `?view=calm` | Console Emergency Calm con filtro contesti. |
| **Emergency Calm — Livello 1** | `?view=calm&level=1` | Headroom Nominale (`l1-01`…`l1-30`). |
| **Emergency Calm — Livello 2** | `?view=calm&level=2` | Early Saturation (`l2-01`…`l2-30`). |
| **Emergency Calm — Livello 3** | `?view=calm&level=3` | Compressione Attiva (`l3-01`…`l3-30`). |
| **Emergency Calm — Livello 4** | `?view=calm&level=4` | Pre-Clipping (`l4-01`…`l4-30`). |
| **Emergency Calm — Livello 5** | `?view=calm&level=5` | Hard Limiter (`l5-01`…`l5-30`). |
| **Daily Zen — Morning Firmware Init** | `?view=zen&session=morning-firmware-init` | 3 min · Boot calmo mattutino (`4-2-6-2`). |
| **Daily Zen — Management Meeting Prep** | `?view=zen&session=management-meeting-prep` | 2 min · Taratura pre-riunione (`4-1-6-1`). |
| **Daily Zen — Alternative Opinions** | `?view=zen&session=acceptance-alternative-opinions` | 5 min · Accoglienza punti di vista diversi (`4-2-7-2`). |
| **Daily Zen — Ego Garbage Collection** | `?view=zen&session=ego-garbage-collection` | 4 min · Rilascio tensione post-review (`4-2-6-2`). |
| **Daily Zen — Emergency Cooling** | `?view=zen&session=emergency-cooling` | 2 min · Intervento anti-clipping (`3-1-6-2`). |
| **Daily Zen — Post Meeting Recovery** | `?view=zen&session=post-meeting-recovery` | 5 min · Decompressione post-call (`4-2-6-2`). |
| **Daily Zen — Smart Working Zen** | `?view=zen&session=smart-working-zen` | 5 min · Presenza fisica in remoto (`4-2-6-2`). |
| **Daily Zen — Incremental Inner Peace** | `?view=zen&session=incremental-inner-peace` | 8 min · Approccio incrementale (`4-3-7-2`). |
| **Diplomatic Translator** | `?view=diplomatic` | Riscrittura locale messaggi e stima dB risparmiati. |
| **Physical Reset** | `?view=reset` | Sequenza guidata di decompressione fisica. |
| **Pre-Meeting Prep** | `?view=prep` | Checklist 6 punti prima di una call delicata. |
| **Assisted Mode (Opt-In)** | `?view=assisted` | Supporto discreto attivabile da colleghi/team. |
| **Mazzo 32 Carte (Indice)** | `?view=cards` | Sfoglia tutte le 32 carte del kit. |
| **Recovery Log** | `?view=log` | Diario locale degli episodi gestiti. |

### QR Code per le 32 Carte Singole (`?view=cards&card=<qrSlug>`)

Esempio diretto: `?view=cards&card=git-stash`.

| # | Carta | Categoria | Query String QR |
| ---: | --- | --- | --- |
| 1 | Phase Alignment | Prevention | `?view=cards&card=phase-alignment` |
| 2 | Git Stash | Intervention | `?view=cards&card=git-stash` |
| 3 | Incremental Rollout | Legendary | `?view=cards&card=incremental-rollout` |
| 4 | Legacy Code | Prevention | `?view=cards&card=legacy-code` |
| 5 | Dynamic Range | Intervention | `?view=cards&card=dynamic-range` |
| 6 | Code Review | Intervention | `?view=cards&card=code-review` |
| 7 | Feedback Loop | Prevention | `?view=cards&card=feedback-loop` |
| 8 | Hallucination Check | Intervention | `?view=cards&card=hallucination-check` |
| 9 | Merge Conflict | Intervention | `?view=cards&card=merge-conflict` |
| 10 | Revolution Mode | Legendary | `?view=cards&card=revolution-mode` |
| 11 | Rubber Duck Cluster | Self-Care | `?view=cards&card=rubber-duck-cluster` |
| 12 | Oral Gain Reducer (-6 dB) | Intervention | `?view=cards&card=oral-gain-reducer-6db` |
| 13 | Cooling Coin | Assisted | `?view=cards&card=cooling-coin` |
| 14 | Emotional Envelope | Self-Care | `?view=cards&card=emotional-envelope` |
| 15 | Noise Floor Check | Prevention | `?view=cards&card=noise-floor-check` |
| 16 | Mute Switch | Assisted | `?view=cards&card=mute-switch` |
| 17 | Anti-Aliasing Filter | Intervention | `?view=cards&card=anti-aliasing-filter` |
| 18 | High-Pass Ego | Recovery | `?view=cards&card=high-pass-ego` |
| 19 | Graceful Degradation | Recovery | `?view=cards&card=graceful-degradation` |
| 20 | Latency Buffer | Assisted | `?view=cards&card=latency-buffer` |
| 21 | Dry/Wet Mix | Self-Care | `?view=cards&card=dry-wet-mix` |
| 22 | Sample Rate Reset | Recovery | `?view=cards&card=sample-rate-reset` |
| 23 | Ground Loop Isolation | Recovery | `?view=cards&card=ground-loop-isolation` |
| 24 | Zero-Crossing Pause | Legendary | `?view=cards&card=zero-crossing-pause` |
| 25 | Pull Request Pace | Prevention | `?view=cards&card=pull-request-pace` |
| 26 | Rollback Protocol | Recovery | `?view=cards&card=rollback-protocol` |
| 27 | Headroom Reserve | Self-Care | `?view=cards&card=headroom-reserve` |
| 28 | Async Reply | Self-Care | `?view=cards&card=async-reply` |
| 29 | Token Budget | Prevention | `?view=cards&card=token-budget` |
| 30 | Active Listening Bus | Assisted | `?view=cards&card=active-listening-bus` |
| 31 | Thermal Throttling | Assisted | `?view=cards&card=thermal-throttling` |
| 32 | Golden Master | Legendary | `?view=cards&card=golden-master` |
