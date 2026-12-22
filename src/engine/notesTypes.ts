/**
 * Meeting Notes & Audio Transcription Types
 * Shared between server validation and client UI.
 */

export type AnalysisMode = 'executive' | 'study' | 'brainstorm' | 'detailed';

export interface AnalyzedSection {
  heading: string;
  bullets: string[];
}

export interface ActionItem {
  task: string;
  owner: string;
  due: string;
}

export interface NoteAnalysis {
  mode: AnalysisMode;
  title: string;
  overview: string;
  highlights: string[];
  sections: AnalyzedSection[];
  actionItems: ActionItem[];
  questions: string[];
  sentiment: string;
  generatedAt: number;
}

export interface RecordedNoteSession {
  id: string;
  title: string;
  sourceLabel: string;
  durationMs: number;
  createdAt: number;
  rawTranscript: string;
  analyses: Partial<Record<AnalysisMode, NoteAnalysis>>;
}

export const ANALYSIS_MODE_META: Array<{
  id: AnalysisMode;
  label: string;
  description: string;
}> = [
  {
    id: 'executive',
    label: 'Executive',
    description: 'Concise summary, key decisions, and action items',
  },
  {
    id: 'study',
    label: 'Study Notes',
    description: 'Core concepts, definitions, and review questions',
  },
  {
    id: 'brainstorm',
    label: 'Brainstorm',
    description: 'Idea clusters, trade-offs, and next experiments',
  },
  {
    id: 'detailed',
    label: 'Detailed Outline',
    description: 'Structured topic breakdown, risks, and follow-ups',
  },
];
