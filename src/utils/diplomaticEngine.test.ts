import { describe, expect, it, vi } from 'vitest';

vi.mock('../data/diplomaticRules.json', () => ({
  default: {
    replacements: [
      {
        pattern: '\\bquesta roba non funziona\\b',
        flags: 'gi',
        replacement: 'questo comportamento presenta alcune criticità tecniche',
        label: 'Sostituita espressione conflittuale',
        dbSaved: 5,
      },
      {
        pattern: '\\bè inutile\\b',
        flags: 'gi',
        replacement: 'al momento non porta il beneficio atteso',
        label: 'Attenuato giudizio tranchant',
        dbSaved: 4,
      },
    ],
    absolutisms: [
      {
        pattern: '\\bsempre\\b',
        flags: 'gi',
        replacement: 'nella maggior parte dei casi',
        label: 'Attenuato assolutismo ("sempre")',
        dbSaved: 3,
      },
      {
        pattern: '\\bmai\\b',
        flags: 'gi',
        replacement: 'raramente',
        label: 'Attenuato assolutismo ("mai")',
        dbSaved: 3,
      },
    ],
    toneOpeners: {
      diplomatic: ['Dal mio punto di vista, potrebbe essere utile considerare che'],
      executive: ['In ottica di risultato e riduzione del rischio, segnaliamo che'],
      'maximum-zen': ['Respirando un attimo sul quadro complessivo, osserviamo che'],
    },
    toneClosers: {
      diplomatic: ['Cosa ne pensate di allinearci sui prossimi passi?'],
      executive: ['Proponiamo un allineamento rapido per definire il piano d’azione.'],
      'maximum-zen': ['Prendiamoci il tempo necessario per una soluzione serena e solida.'],
    },
    toneInstructions: {
      diplomatic: 'Usa un registro collaborativo, empatico e aperto al confronto.',
      executive: 'Vai dritto al punto, orientato a impatto, priorità e decisioni.',
      'maximum-zen': 'Massima calma, distacco costruttivo e zero tensione emotiva.',
    },
  },
}));

import { transformStatement } from './diplomaticEngine';

describe('diplomaticEngine', () => {
  it('handles empty input gracefully', () => {
    const res = transformStatement('   ', 'diplomatic');
    expect(res.rewritten).toBe('');
    expect(res.noiseReductionDb).toBe(0);
    expect(res.notes.length).toBeGreaterThan(0);
    expect(res.promptForExternalAi).toContain('Diplomatico');
  });

  it('normalizes ALL-CAPS shouting and multiple exclamation marks', () => {
    const res = transformStatement('MA CHE STATE FACENDO!!! BASTA!!', 'diplomatic');
    expect(res.rewritten).not.toContain('!!!');
    expect(res.rewritten).not.toContain('FACENDO');
    expect(res.noiseReductionDb).toBeGreaterThanOrEqual(11);
    expect(res.notes.some((n) => n.includes('MAIUSCOLO'))).toBe(true);
    expect(res.notes.some((n) => n.includes('punteggiatura'))).toBe(true);
  });

  it('applies lexical replacements and attenuates absolutisms', () => {
    const res = transformStatement(
      'Questa roba non funziona mai e succede sempre in prod',
      'executive',
    );
    expect(res.rewritten).toContain('presenta alcune criticità tecniche');
    expect(res.rewritten).toContain('raramente');
    expect(res.rewritten).toContain('nella maggior parte dei casi');
    expect(res.noiseReductionDb).toBeGreaterThanOrEqual(14);
    expect(res.notes).toContain('Sostituita espressione conflittuale');
    expect(res.notes).toContain('Attenuato assolutismo ("sempre")');
    expect(res.notes).toContain('Attenuato assolutismo ("mai")');
  });

  it('produces distinct framing for all 3 tones', () => {
    const input = 'È inutile rifare questo endpoint';
    const diplomatic = transformStatement(input, 'diplomatic');
    const executive = transformStatement(input, 'executive');
    const zen = transformStatement(input, 'maximum-zen');

    expect(diplomatic.rewritten).not.toBe(executive.rewritten);
    expect(executive.rewritten).not.toBe(zen.rewritten);
    expect(diplomatic.rewritten).toContain('Dal mio punto di vista');
    expect(executive.rewritten).toContain('In ottica di risultato');
    expect(zen.rewritten).toContain('Respirando un attimo');
  });

  it('builds a structured prompt for external AI assistants', () => {
    const input = 'Questa roba non funziona sempre!';
    const res = transformStatement(input, 'maximum-zen');

    expect(res.promptForExternalAi).toContain('Maximum Zen');
    expect(res.promptForExternalAi).toContain(input);
    expect(res.promptForExternalAi).toContain(res.rewritten);
    expect(res.promptForExternalAi).toContain('Massima calma');
  });
});
