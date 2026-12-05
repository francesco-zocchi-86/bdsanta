import diplomaticRulesRaw from '../data/diplomaticRules.json';
import type {
  DiplomaticReplacement,
  DiplomaticResult,
  DiplomaticRulesData,
  DiplomaticTone,
} from '../types';

const diplomaticRules = diplomaticRulesRaw as DiplomaticRulesData;

const TONE_LABELS: Record<DiplomaticTone, string> = {
  diplomatic: 'Diplomatico',
  executive: 'Executive',
  'maximum-zen': 'Maximum Zen',
};

const TONE_BASE_DB_SAVED: Record<DiplomaticTone, number> = {
  diplomatic: 2,
  executive: 3,
  'maximum-zen': 4,
};

function detectAndNormalizeShouting(text: string): {
  text: string;
  wasShouting: boolean;
} {
  const upperMatches = text.match(/[A-ZÀ-ÖØ-Þ]/g) ?? [];
  const lowerMatches = text.match(/[a-zà-öø-þ]/g) ?? [];
  const totalLetters = upperMatches.length + lowerMatches.length;

  if (totalLetters < 4 || upperMatches.length / totalLetters < 0.7) {
    return { text, wasShouting: false };
  }

  const lowercased = text.toLowerCase();
  const sentenceCased = lowercased.replace(
    /(^\s*|[.!?]\s+)([a-zà-öø-þ])/g,
    (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`,
  );

  return { text: sentenceCased, wasShouting: true };
}

function applyReplacementRules(
  initialText: string,
  rules: DiplomaticReplacement[],
  notes: Set<string>,
): { text: string; dbSaved: number } {
  let current = initialText;
  let dbSaved = 0;

  for (const rule of rules) {
    try {
      const flags = rule.flags ?? 'gi';
      const testRegex = new RegExp(rule.pattern, flags);
      if (testRegex.test(current)) {
        const replaceRegex = new RegExp(rule.pattern, flags);
        current = current.replace(replaceRegex, rule.replacement);
        notes.add(rule.label);
        dbSaved += rule.dbSaved;
      }
    } catch {
      // Skip malformed regex entries safely
    }
  }

  return { text: current, dbSaved };
}

function normalizeSentenceBody(raw: string, capitalizeStart: boolean): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) {
    return '';
  }

  const adjustedFirst = capitalizeStart
    ? collapsed.charAt(0).toUpperCase() + collapsed.slice(1)
    : collapsed.charAt(0).toLowerCase() + collapsed.slice(1);
  const withTrailingPunctuation = /[.!?]$/.test(adjustedFirst)
    ? adjustedFirst
    : `${adjustedFirst}.`;

  return withTrailingPunctuation;
}

function pickDeterministicOption(options: string[], seedSource: string): string {
  if (options.length === 0) {
    return '';
  }
  let hash = 0;
  for (let i = 0; i < seedSource.length; i += 1) {
    hash = (hash + seedSource.charCodeAt(i)) % 100000;
  }
  return options[hash % options.length] ?? options[0];
}

function buildExternalAiPrompt(
  rawInput: string,
  localRewrite: string,
  tone: DiplomaticTone,
  toneInstruction: string,
): string {
  const toneLabel = TONE_LABELS[tone];
  return [
    `Ruolo: Sei un esperto di comunicazione tecnica ed executive leadership.`,
    `Obiettivo: Riformula il messaggio qui sotto in italiano con tono "${toneLabel}".`,
    `Linee guida tono: ${toneInstruction}`,
    `Vincoli:`,
    `- Mantieni al 100% il merito tecnico e la chiarezza sui rischi o blocchi.`,
    `- Elimina sarcasmo, frustrazione, assolutismi ("sempre", "mai") e attacchi personali.`,
    `- Massimo 3-4 frasi chiare e orientate all'azione condivisa.`,
    ``,
    `Messaggio originale:`,
    `"${rawInput}"`,
    ``,
    `Bozza pre-filtrata in locale (ANDREACALM™):`,
    `"${localRewrite}"`,
  ].join('\n');
}

export function transformStatement(
  rawInput: string,
  tone: DiplomaticTone,
): DiplomaticResult {
  const trimmed = rawInput.trim();
  const toneInstruction = diplomaticRules.toneInstructions[tone] ?? '';

  if (!trimmed) {
    return {
      rewritten: '',
      notes: ['Inserisci una frase da comprimere prima di applicare il filtro.'],
      noiseReductionDb: 0,
      promptForExternalAi: buildExternalAiPrompt('', '', tone, toneInstruction),
    };
  }

  const notes = new Set<string>();
  let noiseReductionDb = 0;

  // 1. De-escalate ALL-CAPS shouting
  const shoutingResult = detectAndNormalizeShouting(trimmed);
  let working = shoutingResult.text;
  if (shoutingResult.wasShouting) {
    notes.add('Normalizzato MAIUSCOLO urlato (-6 dB)');
    noiseReductionDb += 6;
  }

  // 2. Soften repeated exclamation/question marks
  if (/[!?]{2,}/.test(working)) {
    working = working.replace(/!{2,}/g, '.').replace(/\?{2,}/g, '?');
    notes.add('Rimossa punteggiatura aggressiva (!! / ??)');
    noiseReductionDb += 3;
  }

  // 3. Apply lexical replacements
  const replacementsResult = applyReplacementRules(
    working,
    diplomaticRules.replacements,
    notes,
  );
  working = replacementsResult.text;
  noiseReductionDb += replacementsResult.dbSaved;

  // 4. Attenuate absolutisms
  const absolutismsResult = applyReplacementRules(
    working,
    diplomaticRules.absolutisms,
    notes,
  );
  working = absolutismsResult.text;
  noiseReductionDb += absolutismsResult.dbSaved;

  // 5. Frame with tone opener & closer
  const openers = diplomaticRules.toneOpeners[tone] ?? [];
  const closers = diplomaticRules.toneClosers[tone] ?? [];

  const opener = pickDeterministicOption(openers, trimmed);
  const closer = pickDeterministicOption(closers, `${tone}:${trimmed}`);

  const openerEndsSentence = !opener || /[.!?]$/.test(opener.trim());
  const body = normalizeSentenceBody(working, openerEndsSentence);

  const parts: string[] = [];
  if (opener) {
    parts.push(`${opener} ${body}`);
  } else {
    parts.push(body);
  }
  if (closer) {
    parts.push(closer);
  }

  const rewritten = parts.join(' ').replace(/\s+/g, ' ').trim();
  noiseReductionDb += TONE_BASE_DB_SAVED[tone];
  notes.add(`Applicato profilo tonale: ${TONE_LABELS[tone]}`);

  return {
    rewritten,
    notes: Array.from(notes),
    noiseReductionDb: Math.round(noiseReductionDb),
    promptForExternalAi: buildExternalAiPrompt(
      trimmed,
      rewritten,
      tone,
      toneInstruction,
    ),
  };
}
