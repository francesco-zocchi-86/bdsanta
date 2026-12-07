# ANDREA DSP™ — Digital Serenity Processor (BdSanta 2026)

Console PWA mobile-first progettata per **BdSanta 2026**: **VU Meter vocale in tempo reale**, **sessioni Zen immersive con varianti vocali & musica ambient**, e **Brain Reset** con **11 moduli Arcade & Lab** (1 Flagship Interstellar + 10 giochi tecnici con copertine 16:9).

Funziona **100% client-side nel browser**, senza server, senza API key, con supporto **offline-first PWA** e **deep-link QR**.

---

## 1. Estetica & Palette Ufficiale `ANDREA DSP™`

Hardware-inspired luxury cockpit con cornici metalliche in oro champagne/titanio, vetro ottico fumé antiriflesso e shading 3D:

| Token | Valore | Ruolo |
| --- | --- | --- |
| **Background** | `#0B1220` | Midnight Navy profondo |
| **Surface** | `#172434` | Pannelli e plance in alluminio anodizzato |
| **Secondary** | `#2C3E50` | Titanio spazzolato e smussi strutturali |
| **Gold** | `#D4AF37` | Cornici metalliche oro champagne, viti, pad ENIG 24k |
| **Cyan** | `#00E6FF` | Tracciati ottici, mirini di precisione, impulsi clock |
| **Emerald** | `#10B981` | Stato locked, calibrazione ottimale, scudi |
| **Text** | `#E2E8F0` | Tipografia ad alta leggibilità |

---

## 2. Struttura a 3 Tab Compatti

L’interfaccia mobile-first (`360px–430px`) è organizzata in 3 tab principali nell’header:

| Tab | Vista (`?view=`) | Descrizione |
| --- | --- | --- |
| **VU Meter** | `vu` *(alias `agc`)* | *Vocal Unstability Meter* con analisi microfono Web Audio API (`src/dsp/agcEngine.ts`, `src/hooks/useMicrophoneAgc.ts`), parametri DSP compatti in accordion, calibrazione noise floor, modalità test `[Test Sim]` e **45 frasi vocali** su 3 fasce (`warn`, `clip`, `red`) con selezione anti-ripetizione. |
| **Zen** | `zen` | **5 modalità respiratorie** (`morning-boot`, `pre-meeting-buffer`, `emergency-cooling`, `incremental-peace`, `smart-working-reset`), orb multi-layer fluido a 60fps, **45 micro-frasi vocali** (3 slot × 3 varianti = 27 combinazioni per sessione) e **musica ambient random** con fade-in e ducking automatico. |
| **Brain Reset** | `reset` | **11 moduli** con copertine 16:9 (`public/assets/games/*.jpg`) suddivisi in `LEGENDARY`, `Signal Processing`, `System Control` e `Recovery Protocol`. |

---

## 3. Gli 11 Giochi di Brain Reset (`?view=reset&game=<id>`)

### Flagship (`LEGENDARY`)
1. `gargantua`: **GARGANTUA: No Time for Hollywood** — 4 scenari Interstellar 60fps (*Cockpit Docking*, *Miller Escape*, *Mann Turret*, *Black Hole Slingshot*).

### Signal Processing (`DSP/Audio`)
2. `phase-lock`: **Phase Lock** — Oscilloscopio da laboratorio con **Joypad 8-Way** (45° settori: `↑↓` AMP, `←→` FREQ, `↗↙` FASE, `↖↘` HARM + `FINE 0.28×`), 5 livelli random e battimenti Web Audio.
3. `notch-hunter`: **Notch Hunter** — Display FFT in vetro ottico fumé con cornice oro, waterfall spectrogram, mirino cyan di precisione, Q presets e `Q-BOMB`.
4. `asrc-surfer`: **ASRC Buffer Surfer** — Navetta hydrofoil oro champagne su canale fluido scuro, cristalli sfaccettati, FIFO buffer, Stimatore Drift e `LOCK`.
5. `beamformer-defender`: **Beamformer Defender** — Modulo array centrale a 4 capsule microfoniche dorate su titanio spazzolato, cupola acustica cyan a 360°, cattura `VOX` e cancellazione `EMI` / `Siren Boss`.

### System Control (`HW/FPGA`)
6. `hex-calm`: **HexCalm 8-Bit** — Plancia in alluminio anodizzato con viti oro, 8 LED a lente bombata 3D, **12 livelli** su 3 mondi e **3 musichette** chiptune.
7. `pcb-dash`: **PCB Trace Dash** — Scheda matte midnight-navy con piste ENIG oro 24k, chip 3D realistici, impulso clock cyan e partenza sicura alla prima direzione.
8. `memory-stack`: **Memory Stack** — Wafer chamber in cornice oro con moduli tetramino 3D vetro/metallo su bus 8-bit.
9. `osc-flappy`: **Oscilloscope Flappy** — Tubo oscilloscopio curvo antiriflesso, elettrodi metallici oro `+VDD`/`-VDD`, impulso cyan fluido e `DAMP`.

### Recovery Protocol (`Code/AI`)
10. `bug-invaders`: **Bug Invaders** — Drone intercettore oro/titanio contro costrutti cristallini 3D (`NullPtr`, `RaceCond`, `MemLeak`, `Heisenbug` & `Legacy Monolith`) con partenza sicura `ready`, 3 scudi/vite e `1.6s` invulnerabilità.
11. `prompt-arkanoid`: **Prompt Arkanoid** — Paddle in oro spazzolato, sfera 3D cyan, mattoni a prisma di vetro smussato 3D e 4 power-up (`RAG`, `MULTI-AGENT`, `TEMP 0.1`, `FINE-TUNE`).

---

## 4. Avvio locale, Test, Typecheck e Build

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
| **Brain Reset — Hub 11 Giochi** | `?view=reset` | Griglia 2×5 + Flagship Banner con copertine 16:9. |
| **Brain Reset — Gargantua Lab** | `?view=reset&game=gargantua` | Flagship Interstellar 60fps. |
| **Brain Reset — Altri Giochi** | `?view=reset&game=<id>` | Valori validi: `phase-lock`, `notch-hunter`, `asrc-surfer`, `beamformer-defender`, `hex-calm`, `pcb-dash`, `memory-stack`, `osc-flappy`, `bug-invaders`, `prompt-arkanoid`. |
