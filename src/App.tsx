import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload,
  CheckCircle2,
  RotateCcw,
  Loader2,
  Sparkles,
  MousePointer2,
  Type as TypeIcon,
  Layers,
  Plus,
  Library,
  ArrowLeft,
  Trash2,
  Save,
  X,
  GripHorizontal,
  Maximize2,
  FileText,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Layout,
  Circle,
  Link2,
  Copy,
  Share2,
  BarChart3,
  Users,
  TrendingUp,
  Award,
  Eye,
  EyeOff,
  ToggleLeft,
  Printer,
  School,
  Wand2,
  Zap,
  Brain,
  CloudUpload
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { analyzeWorksheet, WorksheetElement, WorksheetLayout } from './services/geminiService';
import StudentView from './StudentView';
import { renderPdfPage, getPdfPageCount, extractTextFromPdf } from './services/pdfService';
import {
  generateQuestionsLocally,
  LocalGeneratedQuestion,
  MatchingPair,
  assignPairIds,
  buildShuffledRightOrder,
} from './services/localGeneratorService';
import { MatchingAnchor, TeacherLine, MatchingData, StudentConnection, SavedPage, migrateMatchingElements } from './types';

/* ── Floating educational doodle shapes ── */
const DOODLE_SHAPES = [
  // Pencil
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>,
  // Star
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  // Book
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>,
  // Plus (math)
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  // Triangle (geometry)
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>,
  // Lightbulb
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>,
  // Circle (atom)
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(30 12 12)"/></svg>,
  // ABC / text
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7V5h12v2"/><path d="M9 5v14"/><path d="M14 19h7"/><path d="M17.5 13l3.5 6"/><path d="M17.5 13L14 19"/></svg>,
  // Sparkle
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>,
  // Ruler
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/></svg>,
];

const SHAPE_COLORS = [
  'rgba(237, 59, 145, 0.07)',  // pink
  'rgba(8, 184, 251, 0.07)',   // blue
  'rgba(9, 30, 66, 0.04)',     // navy
  'rgba(16, 185, 129, 0.06)',  // emerald
  'rgba(237, 59, 145, 0.05)',  // pink lighter
  'rgba(8, 184, 251, 0.05)',   // blue lighter
];

/* Seeded positions so shapes don't re-randomize on re-render */
const FLOATING_SHAPES = Array.from({ length: 18 }, (_, i) => ({
  shapeIdx: i % DOODLE_SHAPES.length,
  colorIdx: i % SHAPE_COLORS.length,
  size: 18 + (i * 7) % 22,           // 18-40px
  left: ((i * 37 + 13) % 96) + 2,    // 2-98%
  startY: 100 + (i * 23) % 40,       // start below viewport (100-140%)
  duration: 25 + (i * 11) % 35,      // 25-60s
  delay: (i * 3.7) % 20,             // stagger 0-20s
}));

function AnimatedBackground() {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden print-bg-hide" aria-hidden="true">
      {/* Soft gradient base */}
      <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-white to-blue-50/30" />
      {/* Subtle pink/blue radial accents */}
      <div className="absolute top-0 right-0 w-[600px] h-[600px] rounded-full bg-string-pink/[0.03] blur-3xl" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] rounded-full bg-string-blue/[0.04] blur-3xl" />
      {/* Floating shapes */}
      {FLOATING_SHAPES.map((s, i) => (
        <div
          key={i}
          className="animated-bg-shape"
          style={{
            left: `${s.left}%`,
            top: `${s.startY}%`,
            width: s.size,
            height: s.size,
            color: SHAPE_COLORS[s.colorIdx],
            animationDuration: `${s.duration}s`,
            animationDelay: `${s.delay}s`,
          }}
        >
          {DOODLE_SHAPES[s.shapeIdx]}
        </div>
      ))}
    </div>
  );
}

type View = 'landing' | 'editor' | 'gallery' | 'insights' | 'marks';
type Tool = 'fill' | 'trueFalse' | 'circle' | 'matching' | 'none';

interface SavedWorksheet {
  id: number;
  name: string;
  image: string;
  layout: WorksheetLayout;
  created_at: string;
  share_code?: string;
}

interface InteractiveElement extends WorksheetElement {
  id: string;
  points?: { x1: number, y1: number, x2: number, y2: number };
  isSuggested?: boolean;
  link_id?: string;
  isCorrect?: boolean;
  Group_ID?: string;
  shape?: 'rect' | 'circle';
  mark?: number;  // question weight (defaults to 1)
}

interface LocalSubmission {
  id: string;
  worksheetId: number | null;
  worksheetName: string;
  studentName: string;
  answers: Record<string, string>;
  matchingConnections: StudentConnection[];
  scoreCorrect: number;
  scoreTotal: number;
  submittedAt: string;
  elements: InteractiveElement[];
  matchingData: MatchingData;
}

/* ═══════════════════════════════════════════════════════════════
   AI QUESTION MANAGER — Side panel for editing AI-generated worksheets
   • List, reorder, delete questions
   • Add custom question via inline form
   ═══════════════════════════════════════════════════════════════ */

interface AiQuestionManagerProps {
  questions: LocalGeneratedQuestion[];
  removingIdx: number | null;
  onDelete: (idx: number) => void;
  onMove: (idx: number, direction: -1 | 1) => void;
  onAdd: (q: LocalGeneratedQuestion) => void;
  showAddForm: boolean;
  setShowAddForm: (show: boolean) => void;
}

const QUESTION_TYPE_LABEL: Record<LocalGeneratedQuestion['type'], string> = {
  fill_in_the_blank: 'Short Answer',
  multiple_choice: 'Multiple Choice',
  true_false: 'True / False',
  matching: 'Matching',
};

const QUESTION_TYPE_BADGE: Record<LocalGeneratedQuestion['type'], string> = {
  fill_in_the_blank: 'bg-string-blue/10 text-string-blue',
  multiple_choice: 'bg-violet-500/10 text-violet-600',
  true_false: 'bg-string-pink/10 text-string-pink',
  matching: 'bg-emerald-500/10 text-emerald-600',
};

/* ── AI Suggestion templates (used by the "AI Suggestion" hint button) ── */
type AiSuggestion = {
  question: string;
  answer: string;
  options?: string[];
  pairs?: MatchingPair[];
  keywords?: string[];
};
const AI_SUGGESTIONS: Record<LocalGeneratedQuestion['type'], AiSuggestion[]> = {
  fill_in_the_blank: [
    { question: 'Briefly describe the water cycle.', answer: 'evaporation, condensation, precipitation', keywords: ['evaporation', 'condensation', 'precipitation', 'water'] },
    { question: 'Explain why leaves are green.', answer: 'chlorophyll absorbs light', keywords: ['chlorophyll', 'pigment', 'light', 'photosynthesis'] },
    { question: 'What is the function of the heart?', answer: 'pump blood', keywords: ['pump', 'blood', 'circulation', 'oxygen'] },
  ],
  multiple_choice: [
    { question: 'Which planet is known as the Red Planet?', answer: 'Mars', options: ['Venus', 'Mars', 'Jupiter', 'Saturn'] },
    { question: 'What is 7 × 8?', answer: '56', options: ['54', '56', '64', '48'] },
    { question: 'Which gas do plants absorb from the air?', answer: 'Carbon Dioxide', options: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Hydrogen'] },
  ],
  true_false: [
    { question: 'The Sun rises in the east.', answer: 'true' },
    { question: 'A triangle has four sides.', answer: 'false' },
    { question: 'Sound travels faster than light.', answer: 'false' },
    { question: 'Mount Everest is the tallest mountain on Earth.', answer: 'true' },
  ],
  matching: [
    {
      question: 'Match each country to its capital city.',
      answer: '',
      pairs: [
        { sideA: 'France', sideB: 'Paris' },
        { sideA: 'Japan', sideB: 'Tokyo' },
        { sideA: 'Jordan', sideB: 'Amman' },
        { sideA: 'Brazil', sideB: 'Brasília' },
      ],
    },
    {
      question: 'Match each element to its chemical symbol.',
      answer: '',
      pairs: [
        { sideA: 'Hydrogen', sideB: 'H' },
        { sideA: 'Oxygen', sideB: 'O' },
        { sideA: 'Sodium', sideB: 'Na' },
        { sideA: 'Iron', sideB: 'Fe' },
      ],
    },
  ],
};

function AiQuestionManager({
  questions,
  removingIdx,
  onDelete,
  onMove,
  onAdd,
  showAddForm,
  setShowAddForm,
}: AiQuestionManagerProps) {
  // Local form state
  const [newType, setNewType] = useState<LocalGeneratedQuestion['type']>('fill_in_the_blank');
  const [newText, setNewText] = useState('');
  const [newMarks, setNewMarks] = useState(2);
  const [newAnswer, setNewAnswer] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  // MC: dynamic options (2-6) + correct index
  const [newOptions, setNewOptions] = useState<string[]>(['', '', '', '']);
  const [newCorrectIdx, setNewCorrectIdx] = useState(0);
  // Short-answer: comma-separated keywords for AI auto-grading
  const [newKeywords, setNewKeywords] = useState('');
  // Matching: dynamic pair list
  const [newPairs, setNewPairs] = useState<MatchingPair[]>([
    { sideA: '', sideB: '' },
    { sideA: '', sideB: '' },
    { sideA: '', sideB: '' },
  ]);

  const resetForm = () => {
    setNewType('fill_in_the_blank');
    setNewText('');
    setNewMarks(2);
    setNewAnswer('');
    setNewDifficulty('medium');
    setNewOptions(['', '', '', '']);
    setNewCorrectIdx(0);
    setNewKeywords('');
    setNewPairs([
      { sideA: '', sideB: '' },
      { sideA: '', sideB: '' },
      { sideA: '', sideB: '' },
    ]);
  };

  const handleSubmit = () => {
    const trimmed = newText.trim();
    if (!trimmed) return;
    const baseMark = Math.max(1, Math.floor(newMarks) || 1);

    let q: LocalGeneratedQuestion;
    if (newType === 'multiple_choice') {
      const cleanOpts = newOptions.map(o => o.trim()).filter(o => o.length > 0);
      if (cleanOpts.length < 2) return;
      const safeCorrectIdx = Math.min(newCorrectIdx, cleanOpts.length - 1);
      q = {
        type: 'multiple_choice',
        question: trimmed,
        answer: cleanOpts[safeCorrectIdx],
        options: cleanOpts,
        mark: baseMark,
        difficulty: newDifficulty,
      };
    } else if (newType === 'true_false') {
      q = {
        type: 'true_false',
        question: trimmed,
        answer: newAnswer.toLowerCase() === 'false' ? 'false' : 'true',
        mark: baseMark,
        difficulty: newDifficulty,
      };
    } else if (newType === 'matching') {
      const cleanPairs = newPairs
        .map(p => ({ sideA: p.sideA.trim(), sideB: p.sideB.trim() }))
        .filter(p => p.sideA.length > 0 && p.sideB.length > 0);
      if (cleanPairs.length < 2) return;
      // Assign stable pair IDs and pre-compute the shuffled right-column
      // order ONCE at creation time. Storing it on the question keeps the
      // visual order stable across re-renders (so the student doesn't see
      // it re-shuffle every time the teacher edits another question).
      const idedPairs = assignPairIds(cleanPairs);
      const shuffledOrder = buildShuffledRightOrder(idedPairs);
      q = {
        type: 'matching',
        question: trimmed,
        answer: idedPairs.map(p => `${p.sideA}=${p.sideB}`).join('|'),
        pairs: idedPairs,
        shuffledOrder,
        mark: baseMark,
        difficulty: newDifficulty,
      };
    } else {
      // fill_in_the_blank / short-answer
      const kw = newKeywords
        .split(',')
        .map(k => k.trim())
        .filter(k => k.length > 0);
      q = {
        type: 'fill_in_the_blank',
        question: trimmed,
        answer: newAnswer.trim() || '______',
        keywords: kw.length > 0 ? kw : undefined,
        mark: baseMark,
        difficulty: newDifficulty,
      };
    }
    onAdd(q);
    resetForm();
  };

  const handleCancel = () => {
    resetForm();
    setShowAddForm(false);
  };

  /** AI Suggestion: pull a random template matching the current type and
   *  auto-fill all relevant fields ("Refine" the question). */
  const handleAiSuggestion = () => {
    const pool = AI_SUGGESTIONS[newType];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setNewText(pick.question);
    setNewAnswer(pick.answer);
    if (pick.options) {
      const padded = [...pick.options];
      while (padded.length < 4) padded.push('');
      setNewOptions(padded.slice(0, 4));
      setNewCorrectIdx(pick.options.indexOf(pick.answer));
    }
    if (pick.keywords) {
      setNewKeywords(pick.keywords.join(', '));
    }
    if (pick.pairs) {
      // Templates ship without IDs — assign them so handleSubmit can shuffle
      setNewPairs(assignPairIds(pick.pairs.map(p => ({ ...p }))));
    }
  };

  const updateOption = (idx: number, value: string) => {
    setNewOptions(prev => {
      const next = [...prev];
      next[idx] = value;
      return next;
    });
  };

  const addOption = () => {
    if (newOptions.length >= 6) return;
    setNewOptions(prev => [...prev, '']);
  };

  const removeOption = (idx: number) => {
    if (newOptions.length <= 2) return;
    setNewOptions(prev => prev.filter((_, i) => i !== idx));
    if (newCorrectIdx >= idx && newCorrectIdx > 0) {
      setNewCorrectIdx(newCorrectIdx - 1);
    }
  };

  const updatePair = (idx: number, side: 'sideA' | 'sideB', value: string) => {
    setNewPairs(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [side]: value };
      return next;
    });
  };

  const addPair = () => {
    if (newPairs.length >= 8) return;
    setNewPairs(prev => [...prev, { sideA: '', sideB: '' }]);
  };

  const removePair = (idx: number) => {
    if (newPairs.length <= 2) return;
    setNewPairs(prev => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="w-72 shrink-0 flex flex-col gap-3 glass-panel p-4 rounded-2xl overflow-hidden max-h-full no-print">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-string-navy/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-string-pink flex items-center justify-center">
            <Brain className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="text-xs font-bold text-string-navy uppercase tracking-wider">Questions</div>
            <div className="text-[10px] text-string-navy/45 font-medium">{questions.length} total</div>
          </div>
        </div>
      </div>

      {/* Question list */}
      <div className="flex-1 overflow-y-auto flex flex-col gap-2 pr-1 -mr-1">
        <AnimatePresence initial={false}>
          {questions.map((q, idx) => {
            const isRemoving = removingIdx === idx;
            return (
              <motion.div
                key={`${idx}-${q.question.slice(0, 20)}`}
                layout
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{
                  opacity: isRemoving ? 0 : 1,
                  y: 0,
                  scale: isRemoving ? 0.92 : 1,
                  filter: isRemoving ? 'blur(2px)' : 'blur(0px)',
                }}
                exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.2 } }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="group relative bg-white/70 hover:bg-white border border-white/80 hover:border-string-blue/30 rounded-xl p-3 shadow-sm hover:shadow-md transition-all"
              >
                {/* Top row: number + type badge + marks */}
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-5 h-5 rounded-md bg-string-navy/8 text-string-navy text-[10px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-wide ${QUESTION_TYPE_BADGE[q.type]}`}>
                    {QUESTION_TYPE_LABEL[q.type]}
                  </span>
                  <span className="ml-auto text-[10px] font-bold text-string-navy/50 bg-string-navy/5 px-1.5 py-0.5 rounded-md">
                    {q.mark} {q.mark === 1 ? 'pt' : 'pts'}
                  </span>
                </div>

                {/* Question text preview */}
                <p className="text-xs text-string-navy/80 leading-snug line-clamp-3 font-medium mb-2">
                  {q.question}
                </p>

                {/* Action bar */}
                <div className="flex items-center justify-between pt-2 border-t border-string-navy/5">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onMove(idx, -1)}
                      disabled={idx === 0 || isRemoving}
                      className="w-6 h-6 rounded-md text-string-navy/50 hover:text-string-blue hover:bg-string-blue/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center"
                      title="Move up"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onMove(idx, 1)}
                      disabled={idx === questions.length - 1 || isRemoving}
                      className="w-6 h-6 rounded-md text-string-navy/50 hover:text-string-blue hover:bg-string-blue/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center"
                      title="Move down"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    onClick={() => onDelete(idx)}
                    disabled={isRemoving}
                    className="w-6 h-6 rounded-md text-string-navy/40 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-30 transition-all flex items-center justify-center"
                    title="Delete question"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {questions.length === 0 && (
          <div className="text-center py-8 text-xs text-string-navy/40 italic">
            No questions yet
          </div>
        )}
      </div>

      {/* Add Question section */}
      <div className="pt-3 border-t border-string-navy/10">
        <AnimatePresence mode="wait">
          {showAddForm ? (
            <motion.div
              key="form"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              <div className="bg-white/80 border border-string-blue/20 rounded-xl p-3 flex flex-col gap-2.5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-string-navy uppercase tracking-wider">New Question</span>
                  <button
                    onClick={handleCancel}
                    className="w-5 h-5 rounded-md text-string-navy/40 hover:text-string-navy hover:bg-string-navy/5 transition-all flex items-center justify-center"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                {/* Type selector — 4 options in a 2x2 grid */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => setNewType('fill_in_the_blank')}
                    className={`text-[10px] font-bold py-1.5 px-1 rounded-md transition-all ${
                      newType === 'fill_in_the_blank'
                        ? 'bg-string-blue text-white shadow-sm'
                        : 'bg-string-navy/5 text-string-navy/60 hover:bg-string-navy/10'
                    }`}
                  >
                    Short Answer
                  </button>
                  <button
                    onClick={() => setNewType('multiple_choice')}
                    className={`text-[10px] font-bold py-1.5 px-1 rounded-md transition-all ${
                      newType === 'multiple_choice'
                        ? 'bg-violet-500 text-white shadow-sm'
                        : 'bg-string-navy/5 text-string-navy/60 hover:bg-string-navy/10'
                    }`}
                  >
                    Multiple Choice
                  </button>
                  <button
                    onClick={() => setNewType('true_false')}
                    className={`text-[10px] font-bold py-1.5 px-1 rounded-md transition-all ${
                      newType === 'true_false'
                        ? 'bg-string-pink text-white shadow-sm'
                        : 'bg-string-navy/5 text-string-navy/60 hover:bg-string-navy/10'
                    }`}
                  >
                    True / False
                  </button>
                  <button
                    onClick={() => setNewType('matching')}
                    className={`text-[10px] font-bold py-1.5 px-1 rounded-md transition-all ${
                      newType === 'matching'
                        ? 'bg-emerald-500 text-white shadow-sm'
                        : 'bg-string-navy/5 text-string-navy/60 hover:bg-string-navy/10'
                    }`}
                  >
                    Matching
                  </button>
                </div>

                {/* Question text + AI Refine (Sparkles) button — always present */}
                <div className="relative">
                  <textarea
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    placeholder={
                      newType === 'true_false'
                        ? 'Type a statement...'
                        : newType === 'multiple_choice'
                          ? 'Type your question...'
                          : newType === 'matching'
                            ? 'Type the matching instructions (e.g., Match each country to its capital)...'
                            : 'Type your question (use ______ for the blank)...'
                    }
                    rows={3}
                    className="w-full text-xs p-2 pr-7 rounded-md bg-white border border-string-navy/10 focus:border-string-blue/40 focus:ring-2 focus:ring-string-blue/10 outline-none resize-none text-string-navy placeholder:text-string-navy/30"
                  />
                  <button
                    onClick={handleAiSuggestion}
                    title="AI Refine — fill with a sample question"
                    className="absolute top-1.5 right-1.5 w-5 h-5 rounded-md bg-gradient-to-br from-violet-500 to-string-pink text-white flex items-center justify-center shadow-sm hover:shadow-md hover:scale-105 transition-all"
                  >
                    <Sparkles className="w-3 h-3" />
                  </button>
                </div>

                {/* ═══ Conditional answer area — switches by type ═══ */}
                {newType === 'true_false' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => setNewAnswer('true')}
                      className={`text-[10px] font-bold py-1.5 rounded-md border transition-all ${
                        newAnswer === 'true' || newAnswer === ''
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                          : 'border-string-navy/10 text-string-navy/50 hover:bg-string-navy/5'
                      }`}
                    >
                      Answer: True
                    </button>
                    <button
                      onClick={() => setNewAnswer('false')}
                      className={`text-[10px] font-bold py-1.5 rounded-md border transition-all ${
                        newAnswer === 'false'
                          ? 'border-rose-400 bg-rose-50 text-rose-700'
                          : 'border-string-navy/10 text-string-navy/50 hover:bg-string-navy/5'
                      }`}
                    >
                      Answer: False
                    </button>
                  </div>
                )}

                {newType === 'multiple_choice' && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold text-string-navy/50 uppercase tracking-wider">
                        Options ({newOptions.length})
                      </span>
                      <button
                        onClick={addOption}
                        disabled={newOptions.length >= 6}
                        className="text-[9px] font-bold text-violet-600 hover:bg-violet-500/10 disabled:opacity-30 disabled:cursor-not-allowed px-1.5 py-0.5 rounded transition-all flex items-center gap-0.5"
                      >
                        <Plus className="w-2.5 h-2.5" /> Add
                      </button>
                    </div>
                    {newOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 group/opt">
                        <button
                          onClick={() => setNewCorrectIdx(idx)}
                          title="Mark as correct answer"
                          className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-all ${
                            newCorrectIdx === idx
                              ? 'border-emerald-500 bg-emerald-500'
                              : 'border-string-navy/20 hover:border-emerald-400'
                          }`}
                        >
                          {newCorrectIdx === idx && (
                            <CheckCircle2 className="w-3 h-3 text-white" />
                          )}
                        </button>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => updateOption(idx, e.target.value)}
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          className="flex-1 text-xs p-1.5 rounded-md bg-white border border-string-navy/10 focus:border-violet-400/40 focus:ring-2 focus:ring-violet-400/10 outline-none text-string-navy placeholder:text-string-navy/30"
                        />
                        <button
                          onClick={() => removeOption(idx)}
                          disabled={newOptions.length <= 2}
                          title="Remove option"
                          className="w-5 h-5 rounded-md text-string-navy/30 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-20 disabled:cursor-not-allowed transition-all flex items-center justify-center opacity-0 group-hover/opt:opacity-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {newType === 'matching' && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold text-string-navy/50 uppercase tracking-wider">
                        Pairs ({newPairs.length})
                      </span>
                      <button
                        onClick={addPair}
                        disabled={newPairs.length >= 8}
                        className="text-[9px] font-bold text-emerald-600 hover:bg-emerald-500/10 disabled:opacity-30 disabled:cursor-not-allowed px-1.5 py-0.5 rounded transition-all flex items-center gap-0.5"
                      >
                        <Plus className="w-2.5 h-2.5" /> Add Pair
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[8px] font-bold text-string-navy/40 uppercase tracking-wider px-1">
                      <span>Item</span>
                      <span>Match</span>
                    </div>
                    {newPairs.map((pair, idx) => (
                      <div key={idx} className="flex items-center gap-1 group/pair">
                        <input
                          type="text"
                          value={pair.sideA}
                          onChange={(e) => updatePair(idx, 'sideA', e.target.value)}
                          placeholder={`Item ${idx + 1}`}
                          className="flex-1 min-w-0 text-xs p-1.5 rounded-md bg-cyan-50/60 border border-cyan-200/60 focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/10 outline-none text-cyan-900 placeholder:text-cyan-700/30 font-medium"
                        />
                        <span className="text-string-navy/30 text-[10px] shrink-0">→</span>
                        <input
                          type="text"
                          value={pair.sideB}
                          onChange={(e) => updatePair(idx, 'sideB', e.target.value)}
                          placeholder={`Match ${idx + 1}`}
                          className="flex-1 min-w-0 text-xs p-1.5 rounded-md bg-amber-50/60 border border-amber-200/60 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/10 outline-none text-amber-900 placeholder:text-amber-700/30 font-medium"
                        />
                        <button
                          onClick={() => removePair(idx)}
                          disabled={newPairs.length <= 2}
                          title="Remove pair"
                          className="w-5 h-5 rounded-md text-string-navy/30 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-20 disabled:cursor-not-allowed transition-all flex items-center justify-center opacity-0 group-hover/pair:opacity-100 shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {newType === 'fill_in_the_blank' && (
                  <div className="flex flex-col gap-1.5">
                    <input
                      type="text"
                      value={newAnswer}
                      onChange={(e) => setNewAnswer(e.target.value)}
                      placeholder="Model answer"
                      className="w-full text-xs p-2 rounded-md bg-white border border-string-navy/10 focus:border-string-blue/40 focus:ring-2 focus:ring-string-blue/10 outline-none text-string-navy placeholder:text-string-navy/30"
                    />
                    <div className="flex flex-col gap-1">
                      <label className="text-[9px] font-bold text-string-navy/50 uppercase tracking-wider flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5 text-violet-500" />
                        AI Grading Keywords
                      </label>
                      <input
                        type="text"
                        value={newKeywords}
                        onChange={(e) => setNewKeywords(e.target.value)}
                        placeholder="comma, separated, keywords"
                        className="w-full text-xs p-2 rounded-md bg-violet-50/40 border border-violet-200/50 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/10 outline-none text-string-navy placeholder:text-string-navy/30"
                      />
                      <span className="text-[9px] text-string-navy/40 italic">
                        AI awards marks if the student's answer contains any of these.
                      </span>
                    </div>
                  </div>
                )}

                {/* Difficulty */}
                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-bold text-string-navy/50 uppercase tracking-wider">Difficulty</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['easy', 'medium', 'hard'] as const).map((d) => {
                      const active = newDifficulty === d;
                      const palette = d === 'easy'
                        ? (active ? 'bg-emerald-500 text-white' : 'bg-emerald-50 text-emerald-700/70 hover:bg-emerald-100')
                        : d === 'medium'
                          ? (active ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-700/70 hover:bg-amber-100')
                          : (active ? 'bg-rose-500 text-white' : 'bg-rose-50 text-rose-700/70 hover:bg-rose-100');
                      return (
                        <button
                          key={d}
                          onClick={() => setNewDifficulty(d)}
                          className={`text-[9px] font-bold py-1 rounded-md capitalize transition-all ${palette}`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Marks */}
                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-bold text-string-navy/60 uppercase tracking-wider">Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={newMarks}
                    onChange={(e) => setNewMarks(parseInt(e.target.value) || 1)}
                    className="flex-1 text-xs p-1.5 rounded-md bg-white border border-string-navy/10 focus:border-string-blue/40 focus:ring-2 focus:ring-string-blue/10 outline-none text-string-navy text-center font-bold"
                  />
                </div>

                {/* Submit */}
                <button
                  onClick={handleSubmit}
                  disabled={!newText.trim() || (newType === 'multiple_choice' && newOptions.filter(o => o.trim()).length < 2)}
                  className="w-full py-2 rounded-md bg-gradient-to-r from-string-blue to-violet-500 text-white text-xs font-bold shadow-sm hover:shadow-md disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Question
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.button
              key="add-btn"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAddForm(true)}
              className="w-full py-2.5 rounded-xl border-2 border-dashed border-string-navy/15 hover:border-string-blue/40 text-string-navy/50 hover:text-string-blue text-xs font-bold transition-all flex items-center justify-center gap-1.5 hover:bg-string-blue/5"
            >
              <Plus className="w-4 h-4" />
              Add Question
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function App() {
  // Check for share link in URL
  const [studentShareCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  const [view, setView] = useState<View>('landing');
  const [image, setImage] = useState<string | null>(null);
  const [base64Image, setBase64Image] = useState<string | null>(null);
  const [elements, setElements] = useState<InteractiveElement[]>([]);
  const [loading, setLoading] = useState(false);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({}); // fill_in_the_blank only
  const [mcSelections, setMcSelections] = useState<Record<string, string>>({}); // Group_ID → selected element ID
  const [isTestMode, setIsTestMode] = useState(false);
  const [revealedTF, setRevealedTF] = useState<Set<string>>(new Set()); // T/F click-to-reveal
  const [showResults, setShowResults] = useState(false);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [printingModelAnswer, setPrintingModelAnswer] = useState(false);
  // ── Print system: student version mode + per-teacher school name ──
  const [printingStudent, setPrintingStudent] = useState(false);
  // Smart-layout print mode — triggered when downloading a "Smart-Converted"
  // file. Renders a 75/25 split layout with questions on the left and an
  // indexed answer column on the right separated by a thin vertical line.
  const [printingSmartLayout, setPrintingSmartLayout] = useState(false);
  // Permission flag — when true, students can print the worksheet WITH
  // answers from the shared link. When false, only the blank "Print
  // Worksheet" option is exposed to them. Persisted in layout JSON.
  const [printAnswersAllowed, setPrintAnswersAllowed] = useState<boolean>(true);
  const [schoolName, setSchoolName] = useState<string>(() => {
    try { return localStorage.getItem('string-school-name') || ''; }
    catch { return ''; }
  });
  useEffect(() => {
    try { localStorage.setItem('string-school-name', schoolName); } catch {}
  }, [schoolName]);
  const [savedWorksheets, setSavedWorksheets] = useState<SavedWorksheet[]>([]);
  const [currentWorksheetName, setCurrentWorksheetName] = useState("Untitled Worksheet");
  const [activeTool, setActiveTool] = useState<Tool>('none');
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [editingLogicId, setEditingLogicId] = useState<string | null>(null);
  const [score, setScore] = useState<{correct: number, total: number} | null>(null);
  const [hoveredElementId, setHoveredElementId] = useState<string | null>(null);
  
  // PDF State
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isPdf, setIsPdf] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [imageDimensions, setImageDimensions] = useState({ width: 1, height: 1 });

  // ── Multi-page editor state cache ──
  // Each visited PDF page has its full editor state snapshotted into this
  // ref so navigating between pages preserves elements, answers, matching
  // data, etc. Using a ref (not useState) means writing the cache never
  // triggers a re-render — cache reads/writes happen during page change.
  type CachedPageState = {
    image: string | null;
    base64Image: string | null;
    imageDimensions: { width: number; height: number };
    elements: InteractiveElement[];
    userAnswers: Record<string, string>;
    mcSelections: Record<string, string>;
    studentConnections: StudentConnection[];
    matchingData: MatchingData;
  };
  const pageStateCacheRef = useRef<Record<number, CachedPageState>>({});
  // When true, the print render emits a multi-page block (one section per
  // cached PDF page) instead of just the active page's canvas.
  const [printingAllPages, setPrintingAllPages] = useState(false);
  
  // For matching tool drawing
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number, y: number } | null>(null);
  const [currentMousePos, setCurrentMousePos] = useState<{ x: number, y: number } | null>(null);
  const [drawStartAnchorId, setDrawStartAnchorId] = useState<string | null>(null);
  const [hoveredAnchorId, setHoveredAnchorId] = useState<string | null>(null);
  const [matchingMode, setMatchingMode] = useState<'place' | 'link'>('place');

  const [studentConnections, setStudentConnections] = useState<StudentConnection[]>([]);

  // Matching system state — anchor-based
  const [matchingData, setMatchingData] = useState<MatchingData>({ anchors: [], lines: [] });

  // Current worksheet tracking
  const [currentWorksheetId, setCurrentWorksheetId] = useState<number | null>(null);

  // Share dialog state
  const [savedShareCode, setSavedShareCode] = useState<string | null>(null);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  // Local submissions tracking (frontend-only)
  const [localSubmissions, setLocalSubmissions] = useState<LocalSubmission[]>(() => {
    try {
      const stored = localStorage.getItem('string-submissions');
      return stored ? JSON.parse(stored) : [];
    } catch { return []; }
  });
  const [insightsWorksheetId, setInsightsWorksheetId] = useState<number | null>(null);

  // AI Mode state
  const [aiMode, setAiMode] = useState(false);
  const [aiFile, setAiFile] = useState<File | null>(null);
  const [aiFilePreview, setAiFilePreview] = useState<string | null>(null);
  const [aiShowConfig, setAiShowConfig] = useState(false);
  const [aiNumQuestions, setAiNumQuestions] = useState(5);
  const [aiTotalMarks, setAiTotalMarks] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiProgress, setAiProgress] = useState(0);
  const aiDropRef = useRef<HTMLDivElement>(null);

  // Editable question list — source of truth for AI-generated worksheets.
  // When this changes, the canvas + interactive elements are rebuilt.
  const [aiQuestions, setAiQuestions] = useState<LocalGeneratedQuestion[] | null>(null);
  const [removingQuestionIdx, setRemovingQuestionIdx] = useState<number | null>(null);
  const [showAddQuestionForm, setShowAddQuestionForm] = useState(false);

  // Submissions for Marks view (read from localStorage)
  interface SubmissionRecord {
    id: string;
    worksheet_id: number | null;
    worksheet_name: string | null;
    student_name: string | null;
    score_correct: number;
    score_total: number;
    time_spent: number | null;
    submitted_at: string;
  }
  const [serverSubmissions, setServerSubmissions] = useState<SubmissionRecord[]>([]);
  const [marksLoading, setMarksLoading] = useState(false);

  const imageRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Persist submissions to localStorage
  useEffect(() => {
    try { localStorage.setItem('string-submissions', JSON.stringify(localSubmissions)); }
    catch { /* storage full */ }
  }, [localSubmissions]);

  // Read submissions from localStorage for Marks view
  const loadSubmissionsFromStorage = useCallback(() => {
    try {
      const raw = localStorage.getItem('string_submissions');
      const data: SubmissionRecord[] = raw ? JSON.parse(raw) : [];
      // Sort newest first
      data.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
      setServerSubmissions(data);
    } catch {
      setServerSubmissions([]);
    }
  }, []);

  useEffect(() => {
    if (view !== 'marks') return;
    setMarksLoading(true);
    loadSubmissionsFromStorage();
    setMarksLoading(false);
    // Poll every 5s for same-tab updates; also listen for cross-tab storage events
    const interval = setInterval(loadSubmissionsFromStorage, 5000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'string_submissions') loadSubmissionsFromStorage();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', onStorage);
    };
  }, [view, loadSubmissionsFromStorage]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDrawing) {
          setIsDrawing(false);
          setDrawStart(null);
          setCurrentMousePos(null);
        }
        setSelectedElementId(null);
        setEditingLogicId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawing]);

  const fetchWorksheets = async () => {
    try {
      const res = await fetch('/api/worksheets');
      const data = await res.json();
      setSavedWorksheets(data);
    } catch (error) {
      console.error("Failed to fetch worksheets", error);
    }
  };

  const compressImage = (base64: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1600;
        const MAX_HEIGHT = 1600;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementId && !isTestMode && !editingLogicId) {
        // Don't delete if we're typing in an input
        if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
        deleteElement(selectedElementId);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedElementId, isTestMode, editingLogicId]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setElements([]);
    setAiQuestions(null); // exit AI-managed mode when uploading a new file
    setUserAnswers({});
    setMcSelections({});
    setStudentConnections([]);
    setShowResults(false);
    setScore(null);
    setHoveredElementId(null);
    setSelectedElementId(null);
    setEditingLogicId(null);
    setMatchingData({ lines: [] });
    setCurrentWorksheetName(file.name.split('.')[0] || "New Worksheet");

    if (file.type === 'application/pdf') {
      setIsPdf(true);
      setPdfFile(file);
      setCurrentPage(1);
      setPdfLoading(true);
      
      try {
        const count = await getPdfPageCount(file);
        setTotalPages(count);

        const pageData = await renderPdfPage(file, 1, 3.0);
        setImage(pageData.dataUrl);
        setBase64Image(pageData.dataUrl);

        // AI Analysis for first page (non-blocking — PDF loads regardless)
        try {
          const result = await analyzeWorksheet(pageData.dataUrl);
          processAiResults(result.elements);
        } catch (aiError) {
          console.error("AI analysis unavailable:", aiError);
        }
      } catch (error) {
        console.error("PDF render error:", error);
      } finally {
        setPdfLoading(false);
        setLoading(false);
      }
      return;
    }

    setIsPdf(false);
    setPdfFile(null);
    setTotalPages(0);

    // Local Preview (Zero Latency) for images
    if (image && image.startsWith('blob:')) {
      URL.revokeObjectURL(image);
    }
    const localUrl = URL.createObjectURL(file);
    setImage(localUrl);

    const reader = new FileReader();
    reader.onload = async (event) => {
      const originalBase64 = event.target?.result as string;
      
      let base64 = originalBase64;
      if (file.type.startsWith('image/')) {
        base64 = await compressImage(originalBase64);
      }

      setBase64Image(base64);

      try {
        const result = await analyzeWorksheet(base64);
        processAiResults(result.elements);
      } catch (error) {
        console.error(error);
        alert("Failed to analyze worksheet. Please try again.");
      } finally {
        setLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const processAiResults = (aiElements: WorksheetElement[]) => {
    const processedElements: InteractiveElement[] = [];
    aiElements.forEach((el, i) => {
      const id = `ai-${Date.now()}-${i}`;
      // Use Group_ID from AI if provided, otherwise fallback to Y-axis grouping
      const Group_ID = el.Group_ID || getGroupIdForY(el.coordinates[1], processedElements, id, el.coordinates[0]);
      processedElements.push({
        ...el,
        id,
        Group_ID,
        isSuggested: true
      });
    });
    // Debug: log MC groups to verify separation
    const mcGroups = new Map<string, string[]>();
    processedElements.filter(el => el.element_type === 'multiple_choice').forEach(el => {
      const arr = mcGroups.get(el.Group_ID || '') || [];
      arr.push(`${el.id}(y=${el.coordinates[1]})`);
      mcGroups.set(el.Group_ID || '', arr);
    });
    console.log('[ProcessAI] MC groups:', Object.fromEntries(mcGroups));
    setElements(prev => [...prev, ...processedElements]);
  };

  // ═══════════════════════════════════════════════════════════
  // AI MODE HANDLERS
  // ═══════════════════════════════════════════════════════════

  const handleAiFileUpload = (file: File) => {
    if (file.type !== 'application/pdf') {
      alert('Please upload a PDF file for local processing.');
      return;
    }
    setAiFile(file);
    setAiShowConfig(true);
  };

  const handleAiDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files[0];
    if (file) handleAiFileUpload(file);
  };

  const handleAiDropInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleAiFileUpload(file);
  };

  /**
   * Renders questions onto a canvas AND returns normalised 0-1000 coordinates
   * for interactive overlay elements — single pass so they can never drift.
   *
   * Layout: each question lives inside a visible rounded card with generous
   * padding.  Interactive elements (fill-blank inputs, MC option hit-zones,
   * T/F buttons) are placed inside the card's answer row and sized to match.
   */
  const buildWorksheetCanvasAndElements = (
    questions: LocalGeneratedQuestion[],
  ): { dataUrl: string; elements: InteractiveElement[]; matching: MatchingData } => {
    const canvas = document.createElement('canvas');
    const W = 1200;
    const PAD = 60;                // page-level left/right padding
    const CARD_PAD = 24;           // inner padding of each question card
    const CARD_W = W - PAD * 2;    // card width

    // ── Layout constants (px on the canvas) ──
    // Academic exam-paper look — bigger fonts (+20%), generous question spacing.
    const HEADER_H       = 110;
    const CARD_GAP       = 36;     // vertical gap between questions (~25px feel on A4)
    const CARD_RADIUS    = 0;      // unused (kept so any stray reference still compiles)
    const TEXT_LINE_H    = 30;     // height per wrapped text line (matches 17px font)
    const TEXT_TO_ANS    = 20;     // space between last text line & answer area
    const ANS_ROW_H      = 44;     // height of one answer row (MC option / blank)
    const TF_ROW_H       = 50;     // simple inline-checkbox row
    const ANS_ROW_GAP    = 8;      // gap between answer rows
    const MATCH_ROW_H    = 46;     // height of one matching pair row
    const MATCH_ROW_GAP  = 10;     // gap between matching rows
    const CARD_BOTTOM    = 14;     // padding at bottom inside card

    /* ── Measure pass: figure out total canvas height ── */
    const mCtx = document.createElement('canvas').getContext('2d')!;
    mCtx.font = '500 17px Inter, sans-serif';
    // Leave room for "1." gutter on the left (32px) AND the marks badge on the right (~90px)
    const maxTxtW = CARD_W - CARD_PAD * 2 - 32 - 90;

    let totalH = HEADER_H + CARD_GAP;
    questions.forEach((q) => {
      let cardH = CARD_PAD; // top inner pad
      // text lines
      const words = q.question.split(' ');
      let line = '', textLines = 1;
      for (const word of words) {
        const test = line + word + ' ';
        if (mCtx.measureText(test).width > maxTxtW && line) { textLines++; line = word + ' '; }
        else { line = test; }
      }
      cardH += textLines * TEXT_LINE_H + TEXT_TO_ANS;
      // answer rows
      if (q.type === 'multiple_choice' && q.options) {
        const rows = Math.ceil(q.options.length / 2);
        cardH += rows * ANS_ROW_H + (rows - 1) * ANS_ROW_GAP;
      } else if (q.type === 'true_false') {
        cardH += TF_ROW_H;
      } else if (q.type === 'matching' && q.pairs) {
        const n = Math.max(1, q.pairs.length);
        cardH += n * MATCH_ROW_H + (n - 1) * MATCH_ROW_GAP;
      } else {
        cardH += ANS_ROW_H; // fill-blank / short-answer
      }
      cardH += CARD_BOTTOM;
      totalH += cardH + CARD_GAP;
    });
    totalH += PAD; // bottom margin

    const H = Math.max(900, totalH);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // ── Page background (clean white, print-friendly) ──
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // ── Header (plain text + thin underline, no fill) ──
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px Inter, Arial, sans-serif';
    ctx.fillText(
      questions.length === 0 ? 'Untitled Worksheet' : 'Student Worksheet',
      PAD, 40,
    );
    ctx.fillStyle = '#475569';
    ctx.font = '14px Inter, Arial, sans-serif';
    ctx.fillText(
      questions.length === 0
        ? 'Empty Worksheet  •  Add your first question to get started'
        : `${questions.length} Questions  •  String Education`,
      PAD, 64,
    );

    // Thin horizontal rule under the header
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, HEADER_H - 18);
    ctx.lineTo(W - PAD, HEADER_H - 18);
    ctx.stroke();

    // ── Empty state placeholder (manual mode, no questions yet) ──
    if (questions.length === 0) {
      const boxX = PAD;
      const boxY = HEADER_H + 40;
      const boxW = CARD_W;
      const boxH = 280;

      // Dashed rounded border
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, CARD_RADIUS);
      ctx.stroke();
      ctx.restore();

      // Soft icon background circle
      const cx = W / 2;
      const cy = boxY + 100;
      ctx.fillStyle = '#eef2ff';
      ctx.beginPath();
      ctx.arc(cx, cy, 36, 0, Math.PI * 2);
      ctx.fill();

      // Plus icon
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 16, cy);
      ctx.lineTo(cx + 16, cy);
      ctx.moveTo(cx, cy - 16);
      ctx.lineTo(cx, cy + 16);
      ctx.stroke();

      // Heading
      ctx.fillStyle = '#091e42';
      ctx.font = 'bold 20px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Your worksheet is empty', cx, cy + 80);

      // Subtitle
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px Inter, sans-serif';
      ctx.fillText('Use the panel on the left to add your first question.', cx, cy + 108);
      ctx.textAlign = 'left';

      return { dataUrl: canvas.toDataURL('image/png'), elements: [], matching: { anchors: [], lines: [] } };
    }

    // ── Draw question cards ──
    let yPos = HEADER_H + CARD_GAP;
    const generatedElements: InteractiveElement[] = [];
    // Matching anchors + teacher answer-key lines collected across all cards.
    // These get returned alongside the canvas image so the editor (and by
    // extension the StudentView) can grade the student's drawn connections.
    const matchingAnchors: MatchingAnchor[] = [];
    const matchingLines: TeacherLine[] = [];
    const ts = Date.now();

    questions.forEach((q, i) => {
      // ── Measure this card's height first (same logic as above) ──
      let cardH = CARD_PAD;
      const words = q.question.split(' ');
      let mLine = '', textLines = 1;
      for (const word of words) {
        const test = mLine + word + ' ';
        if (mCtx.measureText(test).width > maxTxtW && mLine) { textLines++; mLine = word + ' '; }
        else { mLine = test; }
      }
      cardH += textLines * TEXT_LINE_H + TEXT_TO_ANS;
      if (q.type === 'multiple_choice' && q.options) {
        const rows = Math.ceil(q.options.length / 2);
        cardH += rows * ANS_ROW_H + (rows - 1) * ANS_ROW_GAP;
      } else if (q.type === 'true_false') {
        cardH += TF_ROW_H;
      } else if (q.type === 'matching' && q.pairs) {
        const n = Math.max(1, q.pairs.length);
        cardH += n * MATCH_ROW_H + (n - 1) * MATCH_ROW_GAP;
      } else {
        cardH += ANS_ROW_H;
      }
      cardH += CARD_BOTTOM;

      // ── No card background or border — academic exam-paper look ──
      // A thin bottom divider is drawn after the card content (see end of forEach).

      // ── Question number (bold "1." text, left-aligned) ──
      const numX = PAD + CARD_PAD;
      const numY = yPos + CARD_PAD + TEXT_LINE_H * 0.75 + 4;
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 19px Inter, Arial, sans-serif';
      ctx.fillText(`${i + 1}.`, numX, numY);

      // ── Question text (word-wrapped, regular weight) ──
      const textX = PAD + CARD_PAD + 32; // ~32px past "1." gutter
      const textY = yPos + CARD_PAD + 10;

      ctx.fillStyle = '#0f172a';
      ctx.font = '500 17px Inter, Arial, sans-serif';
      let line = '';
      let lineY = textY + TEXT_LINE_H * 0.75;
      for (const word of words) {
        const test = line + word + ' ';
        if (ctx.measureText(test).width > maxTxtW && line) {
          ctx.fillText(line.trim(), textX, lineY);
          line = word + ' ';
          lineY += TEXT_LINE_H;
        } else { line = test; }
      }
      ctx.fillText(line.trim(), textX, lineY);

      // ── Marks (plain text, top-right) ──
      const markText = `[${q.mark} mark${q.mark > 1 ? 's' : ''}]`;
      ctx.fillStyle = '#475569';
      ctx.font = '13px Inter, Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(markText, PAD + CARD_W - CARD_PAD, yPos + CARD_PAD + TEXT_LINE_H * 0.75 + 4);
      ctx.textAlign = 'left';

      // ── Answer area (starts after text + gap) ──
      const ansTop = yPos + CARD_PAD + textLines * TEXT_LINE_H + TEXT_TO_ANS;
      const ansLeft = PAD + CARD_PAD + 32;

      if (q.type === 'fill_in_the_blank') {
        const blankY = ansTop + 4;
        const lineY = blankY + ANS_ROW_H - 10;
        const lineW = 360;
        // Dotted underline ("....." style) — round-cap dots
        ctx.save();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.setLineDash([1, 5]);
        ctx.beginPath();
        ctx.moveTo(ansLeft, lineY);
        ctx.lineTo(ansLeft + lineW, lineY);
        ctx.stroke();
        ctx.restore();

        generatedElements.push({
          id: `aigen-${ts}-${i}`,
          element_type: 'fill_in_the_blank',
          coordinates: [
            Math.round((ansLeft / W) * 1000),
            Math.round((blankY / H) * 1000),
            Math.round(((lineW + 20) / W) * 1000),
            Math.round((ANS_ROW_H / H) * 1000),
          ],
          logic: q.answer,
          isSuggested: true,
          mark: q.mark,
        });
      } else if (q.type === 'multiple_choice' && q.options) {
        const groupId = `aiq${i + 1}`;
        const labels = ['A', 'B', 'C', 'D'];
        const COL_W = Math.floor((CARD_W - CARD_PAD * 2 - 32) / 2);

        q.options.forEach((opt, oi) => {
          const col = oi % 2;
          const row = Math.floor(oi / 2);
          const ox = ansLeft + col * COL_W;
          const oy = ansTop + row * (ANS_ROW_H + ANS_ROW_GAP);

          // Empty circle marker (no fill background)
          const cx = ox + 10;
          const cy = oy + ANS_ROW_H / 2;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(cx, cy, 8, 0, Math.PI * 2);
          ctx.stroke();

          // Option text "A) text"
          ctx.fillStyle = '#0f172a';
          ctx.font = '16px Inter, Arial, sans-serif';
          ctx.fillText(`${labels[oi]})  ${opt}`, ox + 26, cy + 6);

          // Interactive element spans the full option row (so clicks land easily)
          generatedElements.push({
            id: `aigen-${ts}-${i}-${oi}`,
            element_type: 'multiple_choice',
            coordinates: [
              Math.round((ox / W) * 1000),
              Math.round((oy / H) * 1000),
              Math.round(((COL_W - 16) / W) * 1000),
              Math.round((ANS_ROW_H / H) * 1000),
            ],
            logic: opt === q.answer ? 't' : '',
            Group_ID: groupId,
            isSuggested: true,
            mark: q.mark,
          });
        });
      } else if (q.type === 'true_false') {
        // ── Simple inline checkboxes: [ ] True   [ ] False ──
        const tfY = ansTop;
        const boxSize = 14;
        const boxYOffset = (TF_ROW_H - boxSize) / 2 - 4;
        const trueX = ansLeft;
        const labelGap = 8;
        const optionGap = 60;

        // True checkbox
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(trueX, tfY + boxYOffset, boxSize, boxSize);
        ctx.fillStyle = '#0f172a';
        ctx.font = '17px Inter, Arial, sans-serif';
        ctx.fillText('True', trueX + boxSize + labelGap, tfY + boxYOffset + boxSize - 1);
        const trueLabelW = ctx.measureText('True').width;

        // False checkbox
        const falseX = trueX + boxSize + labelGap + trueLabelW + optionGap;
        ctx.strokeRect(falseX, tfY + boxYOffset, boxSize, boxSize);
        ctx.fillText('False', falseX + boxSize + labelGap, tfY + boxYOffset + boxSize - 1);
        const falseLabelW = ctx.measureText('False').width;

        // Single wide interactive element spanning both checkboxes
        const tfTotalW = (falseX + boxSize + labelGap + falseLabelW + 8) - trueX;
        generatedElements.push({
          id: `aigen-${ts}-${i}-tf`,
          element_type: 'true_false',
          coordinates: [
            Math.round((trueX / W) * 1000),
            Math.round((tfY / H) * 1000),
            Math.round((tfTotalW / W) * 1000),
            Math.round((TF_ROW_H / H) * 1000),
          ],
          logic: q.answer.toLowerCase() === 'true' ? 'true' : 'false',
          isSuggested: true,
          mark: q.mark,
        });
      } else if (q.type === 'matching' && q.pairs) {
        // ── Two-column matching layout (clean black & white) ──
        // LEFT column (sideA) renders in the original creation order with
        // letter labels A, B, C…  RIGHT column (sideB) renders in the
        // pre-computed shuffledOrder so the correct answer never appears
        // directly opposite its prompt.
        const innerW = CARD_W - CARD_PAD * 2 - 32;
        const colGap = 32;
        const colW = Math.floor((innerW - colGap) / 2);
        const leftX = ansLeft;
        const rightX = leftX + colW + colGap;
        const ANCHOR_R = 5;

        // Build a quick id → pair lookup for the right column
        const idToPair = new Map<string, MatchingPair>();
        q.pairs.forEach(p => {
          if (p.id) idToPair.set(p.id, p);
        });

        // The right-column display order:
        //  - prefer q.shuffledOrder (set at creation time)
        //  - fall back to the natural order if absent
        const rightOrder: string[] =
          (q.shuffledOrder && q.shuffledOrder.length === q.pairs.length)
            ? q.shuffledOrder
            : q.pairs.map(p => p.id!).filter(Boolean);

        q.pairs.forEach((pair, pi) => {
          const rowY = ansTop + pi * (MATCH_ROW_H + MATCH_ROW_GAP);

          /* ─────────────  LEFT CELL (sideA, plain bordered)  ───────────── */
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.strokeRect(leftX, rowY, colW, MATCH_ROW_H);

          // Letter prefix "A." plus sideA text
          const labelChar = String.fromCharCode(65 + pi);
          ctx.fillStyle = '#0f172a';
          ctx.font = '600 16px Inter, Arial, sans-serif';
          ctx.fillText(`${labelChar}.  ${pair.sideA}`, leftX + 12, rowY + MATCH_ROW_H / 2 + 5);

          // Small black anchor dot at the right edge of the left cell
          const leftAnchorCx = leftX + colW - 10;
          const leftAnchorCy = rowY + MATCH_ROW_H / 2;
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(leftAnchorCx, leftAnchorCy, ANCHOR_R, 0, Math.PI * 2);
          ctx.fill();

          /* ─────────────  RIGHT CELL (sideB, plain bordered)  ───────────── */
          // Pull the pair to display at this row from the shuffled order
          const rightId = rightOrder[pi];
          const rightPair = idToPair.get(rightId) || pair;

          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.strokeRect(rightX, rowY, colW, MATCH_ROW_H);

          // Number prefix "1." plus sideB text
          ctx.fillStyle = '#0f172a';
          ctx.font = '600 16px Inter, Arial, sans-serif';
          ctx.fillText(`${pi + 1}.  ${rightPair.sideB}`, rightX + 12, rowY + MATCH_ROW_H / 2 + 5);

          // Small black anchor dot at the left edge of the right cell
          const rightAnchorCx = rightX + 10;
          const rightAnchorCy = rowY + MATCH_ROW_H / 2;
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(rightAnchorCx, rightAnchorCy, ANCHOR_R, 0, Math.PI * 2);
          ctx.fill();

          /* ────────────  Emit MatchingAnchor + TeacherLine  ──────────── */
          // Anchor IDs encode the SOURCE pair id, NOT the visual position.
          // That's the trick that makes shuffling work: when the student
          // draws a line from `left-pair-7` → `right-pair-7`, it scores
          // correct regardless of where pair-7 happens to sit visually.
          const leftPairId = pair.id;
          const rightPairId = rightPair.id;
          if (leftPairId && rightPairId) {
            const leftAnchorId = `aigen-${ts}-${i}-L-${leftPairId}`;
            const rightAnchorId = `aigen-${ts}-${i}-R-${rightPairId}`;

            // Normalize coords from canvas px → 0-1000 space (StudentView contract)
            const lx = Math.round((leftAnchorCx / W) * 1000);
            const ly = Math.round((leftAnchorCy / H) * 1000);
            const rx = Math.round((rightAnchorCx / W) * 1000);
            const ry = Math.round((rightAnchorCy / H) * 1000);

            matchingAnchors.push({ id: leftAnchorId, x: lx, y: ly });
            matchingAnchors.push({ id: rightAnchorId, x: rx, y: ry });

            // Teacher answer-key line for THIS visual row's left item.
            // sourceId / targetId both encode pair-{leftPairId} so the
            // grader matches by ID — visual position is irrelevant.
            const correctRightAnchorId = `aigen-${ts}-${i}-R-${leftPairId}`;
            matchingLines.push({
              id: `aigen-${ts}-${i}-line-${leftPairId}`,
              x1: lx, y1: ly,
              // The x2/y2 fallback is only used by the legacy coord-based
              // grader; the ID-based grader (StudentView.linesMatch) takes
              // priority and ignores these.
              x2: rx, y2: ry,
              sourceId: leftAnchorId,
              targetId: correctRightAnchorId,
              mark: q.mark,
            });
          }
        });
      }
      // Note: short-answer keywords (q.keywords) are stored on the question for the
      // auto-grader and are not rendered on the printed worksheet.

      // Thin grey bottom divider — academic exam-paper separator (skip after last question)
      if (i < questions.length - 1) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(PAD, yPos + cardH + CARD_GAP / 2);
        ctx.lineTo(W - PAD, yPos + cardH + CARD_GAP / 2);
        ctx.stroke();
      }

      yPos += cardH + CARD_GAP;
    });

    return {
      dataUrl: canvas.toDataURL('image/png'),
      elements: generatedElements,
      matching: { anchors: matchingAnchors, lines: matchingLines },
    };
  };

  const handleAiGenerate = async () => {
    if (!aiFile) return;

    setAiShowConfig(false);
    setAiGenerating(true);
    setAiProgress(0);

    try {
      // Stage 1: Extract text from the uploaded PDF (0-60%)
      const rawText = await extractTextFromPdf(aiFile, (pct) => {
        setAiProgress(Math.round(pct * 0.6)); // 0-60% for extraction
      });

      if (!rawText || rawText.trim().length < 50) {
        throw new Error('Could not extract enough text from the PDF. Please upload a document with more readable content.');
      }

      // Stage 2: Generate questions locally (60-95%)
      const questions = generateQuestionsLocally(
        rawText,
        {
          numQuestions: aiNumQuestions,
          totalMarks: aiTotalMarks,
          difficulty: aiDifficulty,
        },
        (pct) => {
          setAiProgress(60 + Math.round(pct * 0.35)); // 60-95%
        }
      );

      setAiProgress(95);

      // Build canvas image + interactive elements in one unified pass
      const { dataUrl, elements: generatedElements, matching: generatedMatching } =
        buildWorksheetCanvasAndElements(questions);

      setAiProgress(100);

      // Short delay for animation to complete, then populate editor
      await new Promise(r => setTimeout(r, 500));

      // Set editor state
      setImage(dataUrl);
      setBase64Image(dataUrl);
      setElements(generatedElements);
      setMatchingData(generatedMatching);
      setAiQuestions(questions);          // ← source-of-truth for the editable list
      setIsPdf(false);
      setPdfFile(null);
      setTotalPages(0);
      setCurrentWorksheetName(`Student Worksheet - ${aiDifficulty.charAt(0).toUpperCase() + aiDifficulty.slice(1)}`);
      setView('editor');

      // Reset AI state
      setAiMode(false);
      setAiFile(null);
      setAiFilePreview(null);
      setAiGenerating(false);
      setAiProgress(0);

    } catch (error) {
      console.error('AI Generation failed:', error);
      alert('AI generation failed. Please try again.');
      setAiGenerating(false);
      setAiProgress(0);
    } finally {
      // cleanup handled above
    }
  };

  // ═══════════════════════════════════════════════════════════
  // MANUAL MODE — Start from a blank canvas
  // ═══════════════════════════════════════════════════════════
  const handleManualStart = () => {
    setAiMode(false);
    setIsPdf(false);
    setPdfFile(null);
    setTotalPages(0);
    setCurrentPage(1);
    setElements([]);
    setUserAnswers({});
    setMcSelections({});
    setStudentConnections([]);
    setShowResults(false);
    setScore(null);
    setSelectedElementId(null);
    setEditingLogicId(null);
    setCurrentWorksheetName('Untitled Worksheet');
    setCurrentWorksheetId(null);
    setMatchingData({ anchors: [], lines: [] });
    // Empty array triggers manual-mode empty-state canvas + Question Manager panel
    setAiQuestions([]);
    // Open the add-question form immediately so the teacher can start typing
    setShowAddQuestionForm(true);
  };

  // ═══════════════════════════════════════════════════════════
  // AI QUESTION LIST MANAGEMENT (delete / reorder / add)
  // ═══════════════════════════════════════════════════════════

  /** Re-rasterise canvas + regenerate interactive elements whenever the
   *  editable question list changes. Empty array IS valid (manual mode). */
  useEffect(() => {
    if (!aiQuestions) return;
    const { dataUrl, elements: newElements, matching: newMatching } =
      buildWorksheetCanvasAndElements(aiQuestions);
    setImage(dataUrl);
    setBase64Image(dataUrl);
    setElements(newElements);
    setMatchingData(newMatching);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiQuestions]);

  const deleteAiQuestion = (idx: number) => {
    if (!aiQuestions) return;
    // Trigger fade-out animation, then remove from array
    setRemovingQuestionIdx(idx);
    setTimeout(() => {
      setAiQuestions(prev => prev ? prev.filter((_, i) => i !== idx) : prev);
      setRemovingQuestionIdx(null);
    }, 280);
  };

  const moveAiQuestion = (idx: number, direction: -1 | 1) => {
    if (!aiQuestions) return;
    const target = idx + direction;
    if (target < 0 || target >= aiQuestions.length) return;
    setAiQuestions(prev => {
      if (!prev) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const addAiQuestion = (q: LocalGeneratedQuestion) => {
    setAiQuestions(prev => prev ? [...prev, q] : [q]);
    setShowAddQuestionForm(false);
  };

  /** Snapshot the active page's full editor state into the cache. Called
   *  before navigating away from a page (and before printing) so the
   *  in-memory state is preserved verbatim. */
  const snapshotCurrentPage = useCallback(() => {
    if (!isPdf || currentPage < 1) return;
    pageStateCacheRef.current[currentPage] = {
      image,
      base64Image,
      imageDimensions: { ...imageDimensions },
      elements: [...elements],
      userAnswers: { ...userAnswers },
      mcSelections: { ...mcSelections },
      studentConnections: [...studentConnections],
      matchingData: {
        anchors: matchingData.anchors ? [...matchingData.anchors] : [],
        lines: [...matchingData.lines],
      },
    };
  }, [
    isPdf,
    currentPage,
    image,
    base64Image,
    imageDimensions,
    elements,
    userAnswers,
    mcSelections,
    studentConnections,
    matchingData,
  ]);

  const handlePageChange = async (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || newPage === currentPage) return;

    // 1. Snapshot the page we're leaving so its edits survive navigation.
    snapshotCurrentPage();

    setHoveredElementId(null);
    setSelectedElementId(null);
    setEditingLogicId(null);
    setShowResults(false);
    setScore(null);
    setCurrentPage(newPage);

    // 2. If we've already visited the destination page (or it was
    //    pre-loaded from a saved worksheet), restore from cache
    //    instantly — no PDF re-render, no AI re-analysis. This keeps
    //    navigation snappy and never wipes the user's work.
    const cached = pageStateCacheRef.current[newPage];
    if (cached) {
      setImage(cached.image);
      setBase64Image(cached.base64Image);
      setImageDimensions(cached.imageDimensions);
      setElements(cached.elements);
      setUserAnswers(cached.userAnswers);
      setMcSelections(cached.mcSelections);
      setStudentConnections(cached.studentConnections);
      setMatchingData(cached.matchingData);
      return;
    }

    // 3. No cache + no original PDF file → nothing to fetch (this
    //    happens for saved worksheets whose cache wasn't fully
    //    populated). Bail out gracefully instead of crashing.
    if (!pdfFile) return;

    // 4. First time visiting this page — render from PDF and run AI.
    setPdfLoading(true);
    setElements([]);
    setUserAnswers({});
    setMcSelections({});
    setStudentConnections([]);
    setMatchingData({ anchors: [], lines: [] });

    try {
      const pageData = await renderPdfPage(pdfFile, newPage, 3.0);
      setImage(pageData.dataUrl);
      setBase64Image(pageData.dataUrl);

      try {
        const result = await analyzeWorksheet(pageData.dataUrl);
        processAiResults(result.elements);
      } catch (aiError) {
        console.error("AI analysis unavailable:", aiError);
      }
    } catch (error) {
      console.error("Page change error:", error);
    } finally {
      setPdfLoading(false);
    }
  };

  /** Pre-render any PDF pages that haven't been visited yet so the
   *  multi-page print path has every page's image available. AI analysis
   *  is skipped for un-visited pages — they print as static images with
   *  no interactive overlay (consistent with what's saved on disk). */
  const ensureAllPagesCached = async (): Promise<void> => {
    if (!pdfFile || totalPages <= 1) return;
    snapshotCurrentPage();
    for (let p = 1; p <= totalPages; p++) {
      if (pageStateCacheRef.current[p]) continue;
      try {
        const pageData = await renderPdfPage(pdfFile, p, 3.0);
        // Pre-load image dimensions by decoding the data URL once.
        const dims = await new Promise<{ width: number; height: number }>(
          (resolve) => {
            const img = new Image();
            img.onload = () =>
              resolve({ width: img.naturalWidth, height: img.naturalHeight });
            img.onerror = () => resolve({ width: 1, height: 1 });
            img.src = pageData.dataUrl;
          }
        );
        pageStateCacheRef.current[p] = {
          image: pageData.dataUrl,
          base64Image: pageData.dataUrl,
          imageDimensions: dims,
          elements: [],
          userAnswers: {},
          mcSelections: {},
          studentConnections: [],
          matchingData: { anchors: [], lines: [] },
        };
      } catch (e) {
        console.error(`Failed to pre-render page ${p}:`, e);
      }
    }
  };

  const saveWorksheet = async () => {
    if (!base64Image || (elements.length === 0 && matchingData.lines.length === 0)) return;
    setLoading(true);

    // UI Polish: State Reset
    setHoveredElementId(null);
    setSelectedElementId(null);
    setEditingLogicId(null);

    try {
      // Build the multi-page payload. For multi-page PDFs we snapshot the
      // active page first, then pre-render any pages the user never
      // visited so the saved layout is complete. Pages array contains
      // the per-page image + interactive overlay so the student view can
      // render every sheet, not just the first.
      let pagesPayload: SavedPage[] | undefined;
      if (isPdf && totalPages > 1) {
        snapshotCurrentPage();
        await ensureAllPagesCached();
        const built: SavedPage[] = [];
        for (let p = 1; p <= totalPages; p++) {
          const cached = pageStateCacheRef.current[p];
          if (!cached || !cached.image) continue;
          built.push({
            image: cached.image,
            dimensions: { ...cached.imageDimensions },
            elements: cached.elements,
            matching: cached.matchingData,
          });
        }
        if (built.length > 0) pagesPayload = built;
      }

      const res = await fetch('/api/worksheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: currentWorksheetName,
          // For legacy compatibility the top-level image/elements always
          // mirror page 1 — older clients that don't know about `pages`
          // will still see a working (single-page) worksheet.
          image: base64Image,
          layout: {
            elements,
            matching: matchingData,
            printAnswersAllowed,
            ...(pagesPayload ? { pages: pagesPayload } : {}),
          },
        })
      });
      const data = await res.json();
      setCurrentWorksheetId(data.id);
      setSavedShareCode(data.share_code);
      setShowShareDialog(true);
      setLinkCopied(false);
      fetchWorksheets();
    } catch (error) {
      console.error("Failed to save", error);
      alert("Failed to save worksheet.");
    } finally {
      setLoading(false);
    }
  };

  const deleteWorksheet = async (id: number) => {
    try {
      await fetch(`/api/worksheets/${id}`, { method: 'DELETE' });
      fetchWorksheets();
    } catch (error) {
      console.error("Delete failed", error);
    }
  };

  const getNormalizedCoords = (e: React.MouseEvent | MouseEvent) => {
    if (!imageRef.current) return { x: 0, y: 0 };
    const rect = imageRef.current.getBoundingClientRect();
    
    // FinalX = (MouseX - CanvasLeft) / ZoomLevel
    // Here ZoomLevel is implicitly handled by dividing by rect.width/height
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 1000;
    
    return { x, y };
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    const { x, y } = getNormalizedCoords(e);

    // Test mode: student draws matching lines (snap-to-anchor)
    if (isTestMode && (matchingData.anchors || []).length > 0 && !showResults) {
      const anchor = findNearestAnchor(x, y);
      if (!anchor) return; // must click on an anchor
      if (!drawStart) {
        // First click: select this anchor as source
        setDrawStart({ x: anchor.x, y: anchor.y });
        setDrawStartAnchorId(anchor.id);
        setIsDrawing(true);
        setCurrentMousePos({ x: anchor.x, y: anchor.y });
      } else {
        // Same dot clicked again → cancel selection
        if (anchor.id === drawStartAnchorId) {
          setDrawStart(null);
          setIsDrawing(false);
          setCurrentMousePos(null);
          setDrawStartAnchorId(null);
          return;
        }
        // Same column (both left or both right of midpoint) → update selection
        const sameSide = (drawStart.x < 500) === (anchor.x < 500);
        if (sameSide) {
          setDrawStart({ x: anchor.x, y: anchor.y });
          setDrawStartAnchorId(anchor.id);
          setCurrentMousePos({ x: anchor.x, y: anchor.y });
          return;
        }
        // Different column → draw connection
        const newConn: StudentConnection = {
          id: `conn-${Date.now()}`,
          x1: drawStart.x, y1: drawStart.y,
          x2: anchor.x, y2: anchor.y,
          sourceId: drawStartAnchorId || undefined,
          targetId: anchor.id,
        };
        setStudentConnections(prev => [...prev, newConn]);
        setDrawStart(null);
        setIsDrawing(false);
        setCurrentMousePos(null);
        setDrawStartAnchorId(null);
      }
      return;
    }

    if (activeTool === 'none') {
      setSelectedElementId(null);
      return;
    }

    // fill tool uses mouseDown/mouseUp drag — no single-click creation
    if (activeTool === 'matching' && !isTestMode) {
      if (matchingMode === 'place') {
        // Place mode: drop an anchor at click position
        const newAnchor: MatchingAnchor = { id: `anchor-${Date.now()}`, x, y };
        setMatchingData(prev => ({ ...prev, anchors: [...(prev.anchors || []), newAnchor] }));
      } else {
        // Link mode: connect two anchors
        const anchor = findNearestAnchor(x, y);
        if (!anchor) return;
        if (!drawStart) {
          setDrawStart({ x: anchor.x, y: anchor.y });
          setDrawStartAnchorId(anchor.id);
          setIsDrawing(true);
          setCurrentMousePos({ x: anchor.x, y: anchor.y });
        } else {
          // Same dot → cancel
          if (anchor.id === drawStartAnchorId) {
            setDrawStart(null);
            setIsDrawing(false);
            setCurrentMousePos(null);
            setDrawStartAnchorId(null);
            return;
          }
          // Same column → update selection
          const sameSide = (drawStart.x < 500) === (anchor.x < 500);
          if (sameSide) {
            setDrawStart({ x: anchor.x, y: anchor.y });
            setDrawStartAnchorId(anchor.id);
            setCurrentMousePos({ x: anchor.x, y: anchor.y });
            return;
          }
          // Different column → draw line
          const newLine: TeacherLine = {
            id: `line-${Date.now()}`,
            x1: drawStart.x, y1: drawStart.y,
            x2: anchor.x, y2: anchor.y,
            sourceId: drawStartAnchorId || undefined,
            targetId: anchor.id,
          };
          setMatchingData(prev => ({ ...prev, lines: [...prev.lines, newLine] }));
          setDrawStart(null);
          setIsDrawing(false);
          setCurrentMousePos(null);
          setDrawStartAnchorId(null);
        }
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (activeTool === 'trueFalse' || activeTool === 'circle' || activeTool === 'fill') {
      const { x, y } = getNormalizedCoords(e);
      setIsDrawing(true);
      setDrawStart({ x, y });
      setCurrentMousePos({ x, y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const coords = getNormalizedCoords(e);
    if (isDrawing && (activeTool === 'matching' || activeTool === 'trueFalse' || activeTool === 'circle' || activeTool === 'fill' || isTestMode)) {
      setCurrentMousePos(coords);
    }

    // Anchor hover highlight during matching tool or test-mode
    if (activeTool === 'matching' || (isTestMode && (matchingData.anchors || []).length > 0 && !showResults)) {
      const anchor = findNearestAnchor(coords.x, coords.y);
      setHoveredAnchorId(anchor ? anchor.id : null);
    } else if (hoveredAnchorId) {
      setHoveredAnchorId(null);
    }

    // Precise hover detection for delete button
    if (!isTestMode && !isDrawing) {
      let foundId: string | null = null;
      // Find the element the mouse is currently over (with small padding)
      // We iterate backwards to prioritize elements rendered on top
      for (let i = elements.length - 1; i >= 0; i--) {
        const el = elements[i];
        const [x, y, w, h] = el.coordinates;
        const padding = 5; // Smaller padding for more precision
        if (coords.x >= x - padding && coords.x <= x + w + padding &&
            coords.y >= y - padding && coords.y <= y + h + padding) {
          foundId = el.id;
          break;
        }
      }
      if (foundId !== hoveredElementId) {
        setHoveredElementId(foundId);
      }
    }
  };

  const getGroupIdForY = (y: number, currentElements: InteractiveElement[], excludeId?: string, x?: number) => {
    const nearby = currentElements.find(el => {
      if (el.id === excludeId || el.element_type !== 'multiple_choice') return false;
      const yClose = Math.abs(el.coordinates[1] - y) < 15;
      if (x !== undefined) {
        // Check if the new element is close to the right edge of the existing element
        // (options in the same bracket group are adjacent, typically < 80 units gap)
        const elRight = el.coordinates[0] + el.coordinates[2];
        const gap = Math.abs(x - elRight);
        const elCenterX = el.coordinates[0] + el.coordinates[2] / 2;
        const centerDist = Math.abs(elCenterX - x);
        return yClose && (gap < 80 || centerDist < 120);
      }
      return yClose;
    });
    return nearby?.Group_ID || `row-${Date.now()}-${Math.floor(y)}`;
  };

  // Ensure every MC element has a Group_ID (safety net for old saved worksheets)
  const ensureMcGroupIds = (els: InteractiveElement[]): InteractiveElement[] => {
    const result: InteractiveElement[] = [];
    for (const el of els) {
      if (el.element_type === 'multiple_choice' && !el.Group_ID) {
        result.push({ ...el, Group_ID: getGroupIdForY(el.coordinates[1], result, el.id, el.coordinates[0]) });
      } else {
        result.push(el);
      }
    }
    return result;
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (isDrawing && (activeTool === 'trueFalse' || activeTool === 'circle' || activeTool === 'fill') && drawStart && currentMousePos) {
      const x1 = drawStart.x;
      const y1 = drawStart.y;
      const x2 = currentMousePos.x;
      const y2 = currentMousePos.y;

      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      const w = Math.max(10, Math.abs(x1 - x2));
      const h = Math.max(10, Math.abs(y1 - y2));

      if (activeTool === 'fill') {
        // Create a fill_in_the_blank element from the drawn box
        const newEl: InteractiveElement = {
          id: `manual-${Date.now()}`,
          element_type: 'fill_in_the_blank',
          coordinates: [minX, minY, w, h],
          logic: ''
        };
        setElements([...elements, newEl]);
        setSelectedElementId(newEl.id);
        setEditingLogicId(newEl.id); // Immediately enter edit mode so teacher can type the answer
      } else if (activeTool === 'trueFalse') {
        // Create a true_false toggle element
        const newEl: InteractiveElement = {
          id: `manual-${Date.now()}`,
          element_type: 'true_false',
          coordinates: [minX, minY, w, h],
          logic: '' // teacher will click T or F to set the correct answer
        };
        setElements([...elements, newEl]);
        setSelectedElementId(newEl.id);
      } else {
        const Group_ID = getGroupIdForY(minY, elements, undefined, minX);

        const newEl: InteractiveElement = {
          id: `manual-${Date.now()}`,
          element_type: 'multiple_choice',
          coordinates: [minX, minY, w, h],
          logic: '',
          Group_ID,
          shape: activeTool === 'circle' ? 'circle' : 'rect'
        };
        setElements([...elements, newEl]);
        setSelectedElementId(newEl.id);
      }
      setIsDrawing(false);
      setDrawStart(null);
      setCurrentMousePos(null);
    }
  };

  const deleteElement = (id: string) => {
    setElements(elements.filter(el => el.id !== id));
    if (selectedElementId === id) setSelectedElementId(null);
    setHoveredElementId(null);
  };

  const updateElement = (id: string, updates: Partial<InteractiveElement>) => {
    setElements(prev => prev.map(el => {
      if (el.id === id) {
        const updated = { ...el, ...updates };
        // If Y coordinate changed, update Group_ID
        if (updates.coordinates && updates.coordinates[1] !== el.coordinates[1]) {
          updated.Group_ID = getGroupIdForY(updates.coordinates[1], prev, id, updates.coordinates[0]);
        }
        return updated;
      }
      return el;
    }));
  };

  // Find the nearest anchor circle to a given (x,y) coordinate
  const findNearestAnchor = (x: number, y: number, threshold = 12): MatchingAnchor | null => {
    const anchors = matchingData.anchors || [];
    let best: { anchor: MatchingAnchor; dist: number } | null = null;
    for (const anchor of anchors) {
      const d = Math.sqrt((x - anchor.x) ** 2 + (y - anchor.y) ** 2);
      if (d < threshold && (!best || d < best.dist)) {
        best = { anchor, dist: d };
      }
    }
    return best ? best.anchor : null;
  };

  // ID-based line matching with coordinate fallback.
  // If both lines have sourceId/targetId, compare IDs (direction-agnostic).
  // Otherwise, fall back to per-endpoint proximity check.
  const linesMatch = (student: StudentConnection, teacher: TeacherLine, threshold = 30): boolean => {
    // Prefer ID-based matching when both have IDs
    if (student.sourceId && student.targetId && teacher.sourceId && teacher.targetId) {
      const idMatch1 = student.sourceId === teacher.sourceId && student.targetId === teacher.targetId;
      const idMatch2 = student.sourceId === teacher.targetId && student.targetId === teacher.sourceId;
      return idMatch1 || idMatch2;
    }
    // Fallback: coordinate proximity
    const dist = (ax: number, ay: number, bx: number, by: number) =>
      Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
    const match1 = dist(student.x1, student.y1, teacher.x1, teacher.y1) < threshold
                 && dist(student.x2, student.y2, teacher.x2, teacher.y2) < threshold;
    const match2 = dist(student.x1, student.y1, teacher.x2, teacher.y2) < threshold
                 && dist(student.x2, student.y2, teacher.x1, teacher.y1) < threshold;
    return match1 || match2;
  };

  const handleSubmit = () => {
    let correct = 0;
    let total = 0;

    // For multi-page PDFs in test mode, snapshot the active page first so
    // pageStateCacheRef contains the latest state for every visited page.
    // We then score every cached page so the student gets credit for
    // answers across all pages, not just the one currently visible.
    const isMultiPageTest = isPdf && totalPages > 1 && isTestMode;
    if (isMultiPageTest) {
      snapshotCurrentPage();
    }

    type PageScoreData = {
      elements: InteractiveElement[];
      userAnswers: Record<string, string>;
      mcSelections: Record<string, string>;
      studentConnections: StudentConnection[];
      matchingData: MatchingData;
    };

    const pagesToScore: PageScoreData[] = [];
    if (isMultiPageTest) {
      for (let p = 1; p <= totalPages; p++) {
        const cached = pageStateCacheRef.current[p];
        if (cached) {
          pagesToScore.push({
            elements: cached.elements,
            userAnswers: cached.userAnswers,
            mcSelections: cached.mcSelections,
            studentConnections: cached.studentConnections,
            matchingData: cached.matchingData,
          });
        }
      }
    } else {
      pagesToScore.push({ elements, userAnswers, mcSelections, studentConnections, matchingData });
    }

    const aggregatedAnswers: Record<string, string> = {};
    const aggregatedConnections: StudentConnection[] = [];
    const aggregatedElements: InteractiveElement[] = [];
    const aggregatedMatching: MatchingData = { anchors: [], lines: [] };

    pagesToScore.forEach(pg => {
      // Group multiple choice by Group_ID (per page)
      const mcGroups = new Set<string>();
      pg.elements.forEach(el => {
        if (el.element_type === 'multiple_choice' && el.Group_ID) {
          mcGroups.add(el.Group_ID);
        }
      });

      // Score MC groups (weighted)
      mcGroups.forEach(groupId => {
        const groupElements = pg.elements.filter(el => el.Group_ID === groupId);
        const questionMark = groupElements[0]?.mark || 1;
        total += questionMark;
        const selectedId = pg.mcSelections[groupId];
        const correctChoice = groupElements.find(el => el.isCorrect || el.logic.toLowerCase() === 't');

        if (selectedId && correctChoice && selectedId === correctChoice.id) {
          correct += questionMark;
        }
      });

      // Score other elements (weighted)
      pg.elements.forEach(el => {
        if (el.element_type === 'fill_in_the_blank') {
          const m = el.mark || 1;
          total += m;
          const studentVal = pg.userAnswers[el.id]?.trim().toLowerCase();
          const correctVal = el.logic.trim().toLowerCase();
          if (studentVal === correctVal) correct += m;
        }
        if (el.element_type === 'true_false' && el.logic) {
          const m = el.mark || 1;
          total += m;
          if (pg.userAnswers[el.id] === el.logic) correct += m;
        }
      });

      // Score matching lines (weighted)
      pg.matchingData.lines.forEach(teacherLine => {
        const m = teacherLine.mark || 1;
        total += m;
        const matched = pg.studentConnections.some(conn => linesMatch(conn, teacherLine));
        if (matched) correct += m;
      });

      // Aggregate for the local submission record
      Object.assign(aggregatedAnswers, pg.userAnswers);
      aggregatedConnections.push(...pg.studentConnections);
      aggregatedElements.push(...pg.elements);
      aggregatedMatching.lines.push(...pg.matchingData.lines);
      if (pg.matchingData.anchors) {
        (aggregatedMatching.anchors as MatchingAnchor[]).push(...pg.matchingData.anchors);
      }
    });

    setScore({ correct, total });
    setShowResults(true);

    // Store submission locally
    const submission: LocalSubmission = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      worksheetId: currentWorksheetId,
      worksheetName: currentWorksheetName,
      studentName: 'Teacher Test',
      answers: { ...aggregatedAnswers, ...Object.fromEntries(Object.values(mcSelections).map(elId => [elId, 'selected'])) },
      matchingConnections: aggregatedConnections,
      scoreCorrect: correct,
      scoreTotal: total,
      submittedAt: new Date().toISOString(),
      elements: aggregatedElements,
      matchingData: aggregatedMatching,
    };
    setLocalSubmissions(prev => [submission, ...prev]);
  };

  const handleReset = () => {
    setUserAnswers({});
    setMcSelections({});
    setStudentConnections([]);
    setIsDrawing(false);
    setDrawStart(null);
    setDrawStartAnchorId(null);
    setCurrentMousePos(null);
    setShowResults(false);
    setShowCorrectAnswer(false);
    setSelectedElementId(null);
    setEditingLogicId(null);
    setHoveredElementId(null);
    setScore(null);

    // For multi-page PDFs, also clear every cached page's student inputs
    // so navigating to other pages doesn't reveal stale answers/selections.
    if (isPdf && totalPages > 1) {
      Object.keys(pageStateCacheRef.current).forEach(k => {
        const pNum = Number(k);
        const cached = pageStateCacheRef.current[pNum];
        if (cached) {
          pageStateCacheRef.current[pNum] = {
            ...cached,
            userAnswers: {},
            mcSelections: {},
            studentConnections: [],
          };
        }
      });
    }
  };

  /** Mode A — Student Version: prints the worksheet with empty input boxes
   *  (no selections, no drawn lines, no highlights). For multi-page PDFs,
   *  pre-loads every page into the cache so all pages print, not just the
   *  active one. */
  const handlePrintStudent = async () => {
    // Snapshot current state so we can restore after print
    const savedAnswers = { ...userAnswers };
    const savedMc = { ...mcSelections };
    const savedConnections = [...studentConnections];
    const savedShowResults = showResults;
    const savedScore = score;
    const savedIsTestMode = isTestMode;
    const savedTestMode = isTestMode;

    // For multi-page PDFs, pre-render every page so the print block can
    // include all of them. snapshotCurrentPage() inside ensureAllPagesCached
    // captures the active page first.
    const isMultiPagePdf = isPdf && totalPages > 1;
    if (isMultiPagePdf) {
      await ensureAllPagesCached();
    }

    // Wipe student inputs so the worksheet prints completely blank
    setUserAnswers({});
    setMcSelections({});
    setStudentConnections([]);
    setShowResults(false);
    setScore(null);
    setIsTestMode(false);
    setPrintingStudent(true);
    if (isMultiPagePdf) setPrintingAllPages(true);

    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        // Restore previous state after the print dialog closes
        setPrintingStudent(false);
        if (isMultiPagePdf) setPrintingAllPages(false);
        setUserAnswers(savedAnswers);
        setMcSelections(savedMc);
        setStudentConnections(savedConnections);
        setShowResults(savedShowResults);
        setScore(savedScore);
        setIsTestMode(savedIsTestMode || savedTestMode);
      }, 100);
    });
  };

  /** Mode B — Answer Key: prints the worksheet with all correct answers
   *  highlighted. For multi-page PDFs, pre-loads every page so the answer
   *  key prints across all pages. */
  const handlePrintAnswerKey = async () => {
    // Save current state
    const savedAnswers = { ...userAnswers };
    const savedMc = { ...mcSelections };
    const savedConnections = [...studentConnections];
    const savedShowResults = showResults;
    const savedScore = score;
    const savedIsTestMode = isTestMode;

    const isMultiPagePdf = isPdf && totalPages > 1;
    if (isMultiPagePdf) {
      await ensureAllPagesCached();
    }

    // Build correct answers for fill_in_the_blank and true_false
    const correctAnswers: Record<string, string> = {};
    elements.forEach(el => {
      if (el.element_type === 'fill_in_the_blank') {
        correctAnswers[el.id] = el.logic;
      }
      if (el.element_type === 'true_false' && el.logic) {
        correctAnswers[el.id] = el.logic;
      }
    });

    // Build correct MC selections
    const correctMc: Record<string, string> = {};
    const mcGroups = new Set<string>();
    elements.forEach(el => {
      if (el.element_type === 'multiple_choice' && el.Group_ID) mcGroups.add(el.Group_ID);
    });
    mcGroups.forEach(groupId => {
      const correctEl = elements.find(
        el => el.Group_ID === groupId && (el.isCorrect || el.logic.toLowerCase() === 't')
      );
      if (correctEl) correctMc[groupId] = correctEl.id;
    });

    // Build correct matching connections from teacher lines
    const correctConnections: StudentConnection[] = matchingData.lines.map(tl => ({
      id: `model-${tl.id}`,
      x1: tl.x1, y1: tl.y1, x2: tl.x2, y2: tl.y2,
      sourceId: tl.sourceId, targetId: tl.targetId,
    }));

    // Apply model answers and switch to test-mode view
    setUserAnswers(correctAnswers);
    setMcSelections(correctMc);
    setStudentConnections(correctConnections);
    setIsTestMode(true);
    setShowResults(true);
    setScore(null);
    setPrintingModelAnswer(true);
    if (isMultiPagePdf) setPrintingAllPages(true);

    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        // Restore state after print dialog closes
        setPrintingModelAnswer(false);
        if (isMultiPagePdf) setPrintingAllPages(false);
        setUserAnswers(savedAnswers);
        setMcSelections(savedMc);
        setStudentConnections(savedConnections);
        setShowResults(savedShowResults);
        setScore(savedScore);
        setIsTestMode(savedIsTestMode);
      }, 100);
    });
  };

  /** Mode C — Smart Layout: prints the worksheet in a 75/25 split layout
   *  with questions on the left and an indexed answer column on the right.
   *  Used when downloading a "Smart-Converted" file. Question column shows
   *  blank answer spaces (student-style); answers live in the sidebar.
   *  For multi-page PDFs, the smart layout is applied to every page. */
  const handlePrintSmartLayout = async () => {
    const isMultiPagePdf = isPdf && totalPages > 1;
    if (isMultiPagePdf) {
      await ensureAllPagesCached();
    }
    setPrintingSmartLayout(true);
    if (isMultiPagePdf) setPrintingAllPages(true);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        setPrintingSmartLayout(false);
        if (isMultiPagePdf) setPrintingAllPages(false);
      }, 100);
    });
  };

  const handleDeleteSession = () => {
    if (window.confirm("Are you sure you want to delete this file and all progress?")) {
      // Data Wipe
      setElements([]);
      setUserAnswers({});
      setMcSelections({});
      setStudentConnections([]);
      setMatchingData({ anchors: [], lines: [] });
      setIsDrawing(false);
      setDrawStart(null);
      setCurrentMousePos(null);
      setShowResults(false);
      setScore(null);
      
      // UI Polish: State Reset
      setHoveredElementId(null);
      setSelectedElementId(null);
      setEditingLogicId(null);
      
      // File Removal
      setImage(null);
      setBase64Image(null);
      setPdfFile(null);
      
      // Redirect
      setView('landing');
    }
  };

  const renderInteractiveElement = (element: InteractiveElement) => {
    const [x, y, w, h] = element.coordinates;
    const left = `${(x / 1000) * 100}%`;
    const top = `${(y / 1000) * 100}%`;
    const width = `${(w / 1000) * 100}%`;
    const height = `${(h / 1000) * 100}%`;
    const isSelected = selectedElementId === element.id;
    const isEditing = !isTestMode && isSelected;
    const isEditingLogic = !isTestMode && editingLogicId === element.id;
    const isSuggested = element.isSuggested && !isTestMode;
    
    // Check answer logic
    const isMarkedCorrect = element.isCorrect || element.logic.toLowerCase() === 't';
    // Unique group key per question row — falls back to element ID for orphan MC elements
    const effectiveGroupId = element.element_type === 'multiple_choice'
      ? (element.Group_ID || `solo-${element.id}`)
      : undefined;
    const isSelectedByStudent = effectiveGroupId
      ? mcSelections[effectiveGroupId] === element.id
      : false;
    
    let status: 'none' | 'correct' | 'incorrect' | 'reveal' = 'none';

    if (showResults) {
      if (element.element_type === 'multiple_choice') {
        if (isSelectedByStudent && isMarkedCorrect) status = 'correct';
        else if (isSelectedByStudent && !isMarkedCorrect) status = 'incorrect';
        else if (isMarkedCorrect) status = 'reveal';
      } else if (element.element_type === 'fill_in_the_blank') {
        const studentVal = userAnswers[element.id]?.trim().toLowerCase();
        const correctVal = element.logic.trim().toLowerCase();
        status = studentVal === correctVal ? 'correct' : 'incorrect';
      } else if (element.element_type === 'true_false') {
        const studentAnswer = userAnswers[element.id]; // 'true' or 'false'
        if (studentAnswer) {
          status = studentAnswer === element.logic ? 'correct' : 'incorrect';
        }
      }
    }

    return (
      <div
        key={element.id}
        className={`absolute group pointer-events-auto transition-all duration-200 isolate
          ${isSelected ? 'z-50' : isSelectedByStudent ? 'z-20' : 'z-10'}
          ${activeTool !== 'none' && !isSelected && !isTestMode ? 'opacity-60' : 'opacity-100'}
        `}
        style={{ left, top, width, height, overflow: 'visible' }}
        onClick={(e) => {
          e.stopPropagation();
          if (!isTestMode) setSelectedElementId(element.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!isTestMode && element.element_type === 'fill_in_the_blank') {
            setEditingLogicId(element.id);
          }
        }}
      >
        {/* Global Delete Button for Teachers on Hover */}
        <AnimatePresence>
          {!isTestMode && hoveredElementId === element.id && (
            <motion.button 
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.5 }}
              onClick={(e) => { 
                e.stopPropagation(); 
                deleteElement(element.id); 
              }} 
              className="absolute -top-3 -right-3 p-1 bg-red-500 text-white rounded-full shadow-lg hover:bg-red-600 hover:scale-110 transition-all z-[100] pointer-events-auto block"
            >
              <X className="w-3 h-3 pointer-events-none" />
            </motion.button>
          )}
        </AnimatePresence>

        {/* Mark/Points badge — teacher edit mode only */}
        {/* For MC: only show on the correct option to avoid confusion */}
        {!isTestMode && !showResults && (
          element.element_type !== 'multiple_choice' || element.isCorrect
        ) && (
          <div
            className="absolute -top-3 -left-3 z-[100] pointer-events-auto no-print"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="number"
              min={1}
              value={element.mark ?? 1}
              onChange={(e) => {
                const val = Math.max(1, parseInt(e.target.value) || 1);
                if (element.element_type === 'multiple_choice' && element.Group_ID) {
                  // Propagate mark to all MC elements in the same group
                  setElements(prev => prev.map(el =>
                    el.Group_ID === element.Group_ID ? { ...el, mark: val } : el
                  ));
                } else {
                  updateElement(element.id, { mark: val });
                }
              }}
              className="w-7 h-5 text-[10px] font-bold text-center bg-string-blue text-white rounded-full border-2 border-white shadow-md outline-none appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              title="Points for this question"
            />
          </div>
        )}

        {element.element_type === 'fill_in_the_blank' && (
          <div className="w-full h-full relative z-20">
            <input
              type="text"
              style={{
                position: 'absolute', inset: 0, width: '100%', height: '100%',
                background: 'transparent', textAlign: 'center', color: '#091e42',
                outline: 'none', borderRadius: 0, padding: '0 4px',
                fontFamily: 'inherit',
                fontSize: '1.2rem',
                lineHeight: 1.2,
                border: 'none',
                borderBottom: showResults
                  ? (printingModelAnswer ? '2px solid #08b8fb'
                    : status === 'correct' ? '2px solid #22c55e' : status === 'incorrect' ? '2px solid #ef4444' : 'none')
                  : isEditing
                    ? '2px solid #08b8fb'
                    : 'none',
                ...(showResults && printingModelAnswer ? { color: '#08b8fb', fontWeight: 700 } : {}),
                ...(showResults && !printingModelAnswer && status === 'correct' ? { color: '#22c55e' } : {}),
                ...(showResults && !printingModelAnswer && status === 'incorrect' ? { color: '#ef4444' } : {}),
              }}
              className={`fill-input-field ${isSuggested ? 'fill-suggested' : ''}`}
              placeholder={isEditing ? "Answer..." : ""}
              value={showResults ? (userAnswers[element.id] || '') : (isEditing ? element.logic : (userAnswers[element.id] || ''))}
              onFocus={() => {
                if (element.isSuggested) updateElement(element.id, { isSuggested: false });
              }}
              onChange={(e) => {
                if (showResults) return;
                if (isEditing) {
                  updateElement(element.id, { logic: e.target.value });
                } else if (isTestMode) {
                  setUserAnswers(prev => ({ ...prev, [element.id]: e.target.value }));
                }
              }}
              disabled={showResults}
            />
            {/* Correct: green tick inside the box (hide during print) */}
            {showResults && !printingModelAnswer && status === 'correct' && (
              <div className="absolute z-30 pointer-events-none flex items-center gap-0.5 no-print"
                style={{ right: '-2px', top: '-10px' }}
              >
                <CheckCircle2 className="w-4 h-4 text-[#22c55e] drop-shadow-sm flex-shrink-0" />
              </div>
            )}
            {/* Incorrect: red X inside the box (hide during print) */}
            {showResults && !printingModelAnswer && status === 'incorrect' && (
              <div className="absolute z-30 pointer-events-none no-print"
                style={{ right: '-2px', top: '-10px' }}
              >
                <X className="w-4 h-4 text-[#ef4444] drop-shadow-sm" />
              </div>
            )}
          </div>
        )}
        {/* Correct answer — pinned to right margin (hide during print) */}
        {element.element_type === 'fill_in_the_blank' && showResults && !printingModelAnswer && status === 'incorrect' && (
          <div className="absolute z-[60] pointer-events-none whitespace-nowrap"
            style={{
              right: `-${((980 - x - w) / w) * 100}%`,
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: '1.2rem',
              lineHeight: 1,
              fontWeight: 600,
              background: 'white',
              padding: '2px 6px',
              borderRadius: '3px',
            }}
          >
            <span style={{ color: '#22c55e' }}>Ans: ✔ {element.logic}</span>
          </div>
        )}

        {element.element_type === 'multiple_choice' && (
          <div
            onClick={(e) => {
              if (showResults) return;
              if (isTestMode && effectiveGroupId) {
                // Radio logic: one selection per group, automatically replaces previous
                setMcSelections(prev => {
                  if (prev[effectiveGroupId] === element.id) {
                    // Toggle off
                    const next = { ...prev };
                    delete next[effectiveGroupId];
                    return next;
                  }
                  return { ...prev, [effectiveGroupId]: element.id };
                });
              } else if (element.isSuggested) {
                updateElement(element.id, { isSuggested: false });
              }
            }}
            className={`w-full h-full border-2 transition-all duration-300 flex items-center justify-center relative
              ${showResults ? 'cursor-default' : 'cursor-pointer'}
              ${isSelectedByStudent && !showResults ? 'border-[#08b8fb] bg-[#08b8fb]/10 shadow-[0_0_8px_rgba(8,184,251,0.3)]' : (!showResults ? 'border-string-blue/20 bg-transparent hover:bg-white/10' : 'border-string-blue/20 bg-transparent')}
              ${isEditing ? 'border-string-blue ring-4 ring-string-blue/20 scale-110' : ''}
              ${!isTestMode && isMarkedCorrect ? 'border-[#22c55e] bg-[#22c55e]/5' : ''}
              ${isSuggested ? 'border-dashed border-string-blue/50' : ''}
              ${showResults && !printingModelAnswer && status === 'correct' ? 'border-[#22c55e] bg-[#22c55e]/10 shadow-[0_0_12px_rgba(34,197,94,0.3)]' : ''}
              ${showResults && !printingModelAnswer && status === 'incorrect' ? 'border-[#ef4444] bg-[#ef4444]/10 shadow-[0_0_12px_rgba(239,68,68,0.3)]' : ''}
              ${showResults && !printingModelAnswer && status === 'reveal' ? 'border-[#22c55e] bg-[#22c55e]/15 shadow-[0_0_12px_rgba(34,197,94,0.4)] border-dashed' : ''}
              ${showResults && printingModelAnswer && status === 'correct' ? 'border-[#08b8fb] bg-[#08b8fb]/15 shadow-none' : ''}
            `}
            style={{ borderRadius: element.shape === 'circle' ? '50%' : '0.5rem' }}
          >
            {/* Teacher: checkmark toggle to mark correct answer */}
            {!isTestMode && isSelected && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  const newCorrect = !isMarkedCorrect;
                  updateElement(element.id, {
                    isCorrect: newCorrect,
                    logic: newCorrect ? 't' : ''
                  });
                }}
                className={`absolute inset-0 z-10 flex items-center justify-center rounded transition-all duration-200
                  ${isMarkedCorrect
                    ? 'bg-[#22c55e]/20 hover:bg-[#22c55e]/30'
                    : 'bg-white/40 hover:bg-[#22c55e]/10'
                  }`}
                style={{ borderRadius: element.shape === 'circle' ? '50%' : '0.5rem' }}
                title={isMarkedCorrect ? 'Unmark correct answer' : 'Mark as correct answer'}
              >
                <CheckCircle2 className={`w-6 h-6 drop-shadow transition-all duration-200 ${isMarkedCorrect ? 'text-[#22c55e] scale-110' : 'text-string-navy/30 hover:text-[#22c55e]/60'}`} />
              </button>
            )}
            {/* Teacher: small green checkmark badge on correct options (when not selected) */}
            {!isTestMode && !isSelected && isMarkedCorrect && (
              <div className="absolute top-0 right-0 translate-x-1/3 -translate-y-1/3 z-20">
                <CheckCircle2 className="w-4 h-4 text-[#22c55e] fill-white drop-shadow-sm" />
              </div>
            )}
            {isEditing && (
              <div className="absolute inset-0 border-2 border-string-blue/30 pointer-events-none" style={{ borderRadius: element.shape === 'circle' ? '50%' : '0.5rem' }} />
            )}
            {showResults && !printingModelAnswer && status === 'correct' && (
              <CheckCircle2 className="w-5 h-5 text-[#22c55e] drop-shadow-sm" />
            )}
            {showResults && !printingModelAnswer && status === 'incorrect' && (
              <X className="w-5 h-5 text-[#ef4444] drop-shadow-sm" />
            )}
            {showResults && !printingModelAnswer && status === 'reveal' && (
              <CheckCircle2 className="w-5 h-5 text-[#22c55e] drop-shadow-sm animate-pulse" />
            )}
            {showResults && printingModelAnswer && status === 'correct' && (
              <CheckCircle2 className="w-5 h-5 text-[#08b8fb]" />
            )}
          </div>
        )}

        {/* True/False toggle */}
        {element.element_type === 'true_false' && (() => {
          const studentAnswer = userAnswers[element.id];
          const tfStatus = showResults && studentAnswer
            ? (studentAnswer === element.logic ? 'correct' : 'incorrect')
            : 'none';
          const isRevealed = revealedTF.has(element.id);
          // In test mode (not results): T/F hidden until teacher clicks the sentence
          const isHiddenTF = isTestMode && !isRevealed && !showResults;

          // Build the T/F button pair (shared between all modes)
          const tfButtons = (['true', 'false'] as const).map(val => {
            const label = val === 'true' ? 'T' : 'F';
            const isCorrectAnswer = element.logic === val;
            const isStudentPick = studentAnswer === val;
            const isTeacherSet = !isTestMode && isCorrectAnswer;

            let bg = 'white';
            let border = '1.5px solid #d1d5db';
            let textColor = '#091e42';

            if (showResults && printingModelAnswer) {
              if (isStudentPick && isCorrectAnswer) {
                bg = '#08b8fb'; border = '1.5px solid #08b8fb'; textColor = 'white';
              }
            } else if (showResults) {
              if (isStudentPick && tfStatus === 'correct') {
                bg = '#22c55e'; border = '1.5px solid #22c55e'; textColor = 'white';
              } else if (isStudentPick && tfStatus === 'incorrect') {
                bg = '#ef4444'; border = '1.5px solid #ef4444'; textColor = 'white';
              } else if (isCorrectAnswer && tfStatus === 'incorrect') {
                bg = 'white'; border = '2px solid #22c55e'; textColor = '#22c55e';
              }
            } else if (isStudentPick) {
              bg = '#08b8fb'; border = '1.5px solid #08b8fb'; textColor = 'white';
            } else if (isTeacherSet) {
              bg = '#08b8fb'; border = '1.5px solid #08b8fb'; textColor = 'white';
            }

            return (
              <button
                key={val}
                className="tf-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  if (showResults) return;
                  if (isTestMode) {
                    setUserAnswers(prev => ({
                      ...prev,
                      [element.id]: prev[element.id] === val ? '' : val
                    }));
                  } else {
                    updateElement(element.id, { logic: element.logic === val ? '' : val });
                  }
                }}
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '4px',
                  background: bg,
                  border,
                  color: textColor,
                  fontWeight: 700,
                  fontSize: '12px',
                  cursor: showResults ? 'default' : 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  lineHeight: 1,
                  flexShrink: 0,
                  padding: 0,
                }}
              >
                {label}
              </button>
            );
          });

          // AI-generated T/F elements are wide boxes (w >= 250 in 0-1000 space).
          // Scanned-worksheet T/F elements are narrow sentence overlays.
          const isWideBox = w >= 250;

          if (isWideBox) {
            // ── Wide-box layout: two large clickable tiles side by side ──
            // Each tile gets its own state-driven background, border and glow.
            const buildTile = (val: 'true' | 'false') => {
              const label = val === 'true' ? 'True' : 'False';
              const isCorrectAnswer = element.logic === val;
              const isStudentPick = studentAnswer === val;
              const isTeacherSet = !isTestMode && isCorrectAnswer;

              // Default appearance — clean, professional blue/white
              let bg = '#ffffff';
              let border = '2px solid #dbeafe';
              let labelColor = '#091e42';
              let iconBg = val === 'true' ? '#dcfce7' : '#fee2e2';
              let iconColor = val === 'true' ? '#16a34a' : '#dc2626';
              let shadow = '0 2px 6px rgba(9,30,66,0.04)';

              // State styling
              if (showResults && printingModelAnswer) {
                if (isStudentPick && isCorrectAnswer) {
                  bg = '#08b8fb'; border = '2px solid #08b8fb';
                  labelColor = '#ffffff';
                  iconBg = 'rgba(255,255,255,0.25)'; iconColor = '#ffffff';
                }
              } else if (showResults) {
                if (isStudentPick && tfStatus === 'correct') {
                  bg = '#22c55e'; border = '2px solid #22c55e';
                  labelColor = '#ffffff';
                  iconBg = 'rgba(255,255,255,0.25)'; iconColor = '#ffffff';
                  shadow = '0 6px 18px rgba(34,197,94,0.35)';
                } else if (isStudentPick && tfStatus === 'incorrect') {
                  bg = '#ef4444'; border = '2px solid #ef4444';
                  labelColor = '#ffffff';
                  iconBg = 'rgba(255,255,255,0.25)'; iconColor = '#ffffff';
                  shadow = '0 6px 18px rgba(239,68,68,0.35)';
                } else if (isCorrectAnswer && tfStatus === 'incorrect') {
                  border = '2.5px solid #22c55e';
                  labelColor = '#15803d';
                }
              } else if (isStudentPick) {
                bg = '#08b8fb'; border = '2px solid #08b8fb';
                labelColor = '#ffffff';
                iconBg = 'rgba(255,255,255,0.25)'; iconColor = '#ffffff';
                shadow = '0 6px 18px rgba(8,184,251,0.35)';
              } else if (isTeacherSet) {
                bg = '#08b8fb'; border = '2px solid #08b8fb';
                labelColor = '#ffffff';
                iconBg = 'rgba(255,255,255,0.25)'; iconColor = '#ffffff';
              }

              const handleClick = (e: React.MouseEvent) => {
                e.stopPropagation();
                if (showResults) return;
                if (isTestMode) {
                  setUserAnswers(prev => ({
                    ...prev,
                    [element.id]: prev[element.id] === val ? '' : val
                  }));
                } else {
                  updateElement(element.id, { logic: element.logic === val ? '' : val });
                }
              };

              return (
                <button
                  key={val}
                  className={`tf-tile tf-tile-${val}`}
                  onClick={handleClick}
                  style={{
                    flex: 1,
                    height: '100%',
                    borderRadius: '16px',
                    background: bg,
                    border,
                    color: labelColor,
                    fontWeight: 600,
                    fontSize: '18px',
                    fontFamily: 'Inter, Roboto, system-ui, sans-serif',
                    cursor: showResults ? 'default' : 'pointer',
                    transition: 'all 0.25s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                    gap: '14px',
                    paddingLeft: '20px',
                    boxShadow: shadow,
                  }}
                >
                  <span
                    style={{
                      width: '36px', height: '36px',
                      borderRadius: '50%',
                      background: iconBg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {val === 'true'
                      ? <CheckCircle2 style={{ width: '20px', height: '20px', color: iconColor }} />
                      : <X style={{ width: '20px', height: '20px', color: iconColor, strokeWidth: 3 }} />
                    }
                  </span>
                  <span>{label}</span>
                </button>
              );
            };

            return (
              <div
                style={{
                  width: '100%', height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  background: 'transparent',
                  fontFamily: 'Inter, Roboto, system-ui, sans-serif',
                }}
              >
                {buildTile('true')}
                {buildTile('false')}

                {/* Correction icon (results mode) */}
                {showResults && !printingModelAnswer && tfStatus !== 'none' && (
                  <div className="no-print" style={{
                    position: 'absolute',
                    right: '-32px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                  }}>
                    {tfStatus === 'correct'
                      ? <CheckCircle2 className="w-6 h-6 text-[#22c55e]" />
                      : <X className="w-6 h-6 text-[#ef4444]" />
                    }
                  </div>
                )}
              </div>
            );
          }

          // ── Scanned-worksheet layout: spacer + inline T/F buttons ──
          const rightEdge = 1000 - x;
          const containerPct = rightEdge > 0 ? ((rightEdge / w) * 100) : 100;
          const spacerPct   = rightEdge > 0 ? ((w / rightEdge) * 100) : 100;

          return (
            <div
              className={isHiddenTF ? 'tf-hidden-trigger' : ''}
              style={{
                width: `${containerPct}%`, height: '100%',
                display: 'flex',
                alignItems: 'center',
                cursor: isHiddenTF ? 'pointer' : undefined,
                background: 'transparent',
              }}
              onClick={isHiddenTF ? (e: React.MouseEvent) => {
                e.stopPropagation();
                setRevealedTF(prev => new Set(prev).add(element.id));
              } : undefined}
            >
              <div style={{ flexShrink: 0, width: `${spacerPct}%` }} />

              <div className="tf-pair" style={{
                display: isHiddenTF ? 'none' : 'inline-flex',
                gap: '4px', alignItems: 'center', whiteSpace: 'nowrap',
                flexShrink: 0, marginLeft: '6px',
              }}>
                {tfButtons}
              </div>

              {showResults && !printingModelAnswer && tfStatus !== 'none' && (
                <div className="no-print" style={{ marginLeft: '6px', display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                  {tfStatus === 'correct'
                    ? <CheckCircle2 className="w-4 h-4 text-[#22c55e]" />
                    : <X className="w-4 h-4 text-[#ef4444]" />
                  }
                </div>
              )}
            </div>
          );
        })()}

        {/* Matching is now rendered via anchors/pairs in the canvas layer, not per-element */}
      </div>
    );
  };

  // If opened via share link, render student view
  if (studentShareCode) {
    return <StudentView shareCode={studentShareCode} />;
  }

  // When printing a structured (AI / manual) worksheet, render a flowing HTML
  // version instead of the single-image canvas so the browser can paginate
  // naturally across A4 pages.
  const useHtmlPrintMode =
    (printingStudent || printingModelAnswer || printingSmartLayout) &&
    Array.isArray(aiQuestions) &&
    aiQuestions.length > 0;

  // When the smart-layout print is active, the question column renders in
  // student style (blank answer spaces) and the answer sidebar carries the
  // correct answers. We never want inline correct-answer highlighting in
  // smart mode, so derive a separate flag for the question column rendering.
  const showInlineCorrectAnswers = printingModelAnswer && !printingSmartLayout;

  const cleanedWorksheetTitle = (() => {
    const cleaned = (currentWorksheetName || '')
      .replace(/\bAI[\s-]?Generated\b/gi, '')
      .replace(/\bGenerated by AI\b/gi, '')
      .replace(/\bAI\s+Worksheet\b/gi, 'Student Worksheet')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned || 'Student Worksheet';
  })();

  // Build a short, indexed answer string for the smart-layout sidebar.
  // Multiple choice → letter (e.g. "B) Photosynthesis"); true/false →
  // "True"/"False"; matching → "A→2, B→1, C→3"; otherwise the raw answer.
  const formatSmartAnswer = (q: LocalGeneratedQuestion): string => {
    if (q.type === 'multiple_choice' && q.options && q.options.length > 0) {
      const idx = q.options.findIndex(o => o === q.answer);
      if (idx >= 0) return `${String.fromCharCode(65 + idx)}) ${q.answer}`;
      return q.answer || '';
    }
    if (q.type === 'true_false') {
      const a = (q.answer || '').toLowerCase();
      return a === 'true' ? 'True' : a === 'false' ? 'False' : (q.answer || '');
    }
    if (q.type === 'matching' && q.pairs && q.pairs.length > 0) {
      const pairs = q.pairs;
      const rightOrder =
        q.shuffledOrder && q.shuffledOrder.length === pairs.length
          ? q.shuffledOrder
          : pairs.map(p => p.id!).filter(Boolean);
      return pairs
        .map((pair, pi) => {
          const leftLabel = String.fromCharCode(65 + pi);
          const rightIdx = rightOrder.indexOf(pair.id!);
          return `${leftLabel}→${rightIdx + 1}`;
        })
        .join(', ');
    }
    return q.answer || '';
  };

  /** Static, non-interactive renderer for an interactive element. Used by
   *  the multi-page PDF print path so each cached page can render its own
   *  overlay without depending on React state or event handlers. */
  const renderStaticPrintElement = (
    element: InteractiveElement,
    pageState: CachedPageState,
    isAnswerKey: boolean,
  ) => {
    const [x, y, w, h] = element.coordinates;
    const baseStyle: React.CSSProperties = {
      position: 'absolute',
      left: `${(x / 1000) * 100}%`,
      top: `${(y / 1000) * 100}%`,
      width: `${(w / 1000) * 100}%`,
      height: `${(h / 1000) * 100}%`,
    };

    if (element.element_type === 'fill_in_the_blank') {
      const value = isAnswerKey
        ? element.logic
        : (pageState.userAnswers[element.id] || '');
      return (
        <div key={element.id} style={baseStyle}>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              height: '100%',
              textAlign: 'center',
              fontWeight: isAnswerKey ? 700 : 400,
              color: isAnswerKey ? '#08b8fb' : '#091e42',
              borderBottom: isAnswerKey
                ? '2px solid #08b8fb'
                : '2px solid #091e42',
              fontSize: '1.1rem',
              lineHeight: 1.2,
              padding: '0 4px',
            }}
          >
            {value}
          </span>
        </div>
      );
    }

    if (element.element_type === 'multiple_choice') {
      const isCorrect =
        element.isCorrect || element.logic.toLowerCase() === 't';
      const showHighlight = isAnswerKey && isCorrect;
      return (
        <div
          key={element.id}
          style={{
            ...baseStyle,
            border: showHighlight
              ? '2px solid #08b8fb'
              : '1.5px solid #cbd5e1',
            background: showHighlight
              ? 'rgba(8,184,251,0.15)'
              : 'transparent',
            borderRadius: element.shape === 'circle' ? '50%' : '0.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {showHighlight && (
            <span
              style={{
                color: '#08b8fb',
                fontSize: '1.2rem',
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              ✓
            </span>
          )}
        </div>
      );
    }

    if (element.element_type === 'true_false') {
      const value = isAnswerKey
        ? element.logic
        : (pageState.userAnswers[element.id] || '');
      const tfBox = (label: 'T' | 'F', val: 'true' | 'false') => {
        const active = value === val;
        return (
          <span
            key={val}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '24px',
              height: '24px',
              borderRadius: '4px',
              background: active ? '#08b8fb' : 'white',
              color: active ? 'white' : '#091e42',
              border: `1.5px solid ${active ? '#08b8fb' : '#d1d5db'}`,
              fontWeight: 700,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            {label}
          </span>
        );
      };
      return (
        <div
          key={element.id}
          style={{
            ...baseStyle,
            display: 'flex',
            gap: '4px',
            alignItems: 'center',
            justifyContent: 'flex-end',
            paddingRight: '4px',
          }}
        >
          {tfBox('T', 'true')}
          {tfBox('F', 'false')}
        </div>
      );
    }

    return null;
  };

  // ── Print mode root class ──
  // Single source of truth for which print variant is active. CSS uses
  // these classes to toggle answer highlights, sidebar visibility, etc.
  // print-mode-answers  → Answer Key / Smart Layout (correct answers visible)
  // print-mode-blank    → Student Worksheet (no highlights, blank inputs)
  const printModeClass =
    printingModelAnswer || printingSmartLayout
      ? 'print-mode-answers'
      : printingStudent
        ? 'print-mode-blank'
        : '';

  return (
    <div className={`min-h-screen relative flex flex-col ${printingModelAnswer ? 'printing-model-answer' : ''} ${useHtmlPrintMode ? 'html-print-mode' : ''} ${printingSmartLayout ? 'smart-layout-print' : ''} ${printingAllPages ? 'printing-all-pages' : ''} ${printModeClass}`}>
      <AnimatedBackground />

      {/* ═══════════════════════════════════════════════════════════
          HTML PRINT WORKSHEET — flowing A4 pages, auto pagination.
          Only rendered when printing a structured (AI / manual) sheet.
          ═══════════════════════════════════════════════════════════ */}
      {useHtmlPrintMode && (
        <style>{`
          @media print {
            @page {
              size: A4 portrait;
              /* Small @page margin → leaves room outside the page border
                 for the mini-header and footer page numbers. The actual
                 content padding (15mm) is applied inside the border via
                 .print-html-worksheet padding. */
              margin: 12mm 12mm 14mm 12mm;

              @top-center {
                content: string(doctitle);
                font-family: "Inter", system-ui, sans-serif;
                font-size: 9pt;
                font-weight: 600;
                color: #64748b;
                vertical-align: bottom;
                padding-bottom: 3mm;
              }

              @bottom-left {
                content: "String Education";
                font-family: "Inter", system-ui, sans-serif;
                font-size: 8pt;
                font-weight: 600;
                color: #64748b;
                vertical-align: top;
                padding-top: 3mm;
              }

              @bottom-right {
                content: "Page " counter(page) " of " counter(pages);
                font-family: "Inter", system-ui, sans-serif;
                font-size: 8pt;
                font-weight: 600;
                color: #64748b;
                vertical-align: top;
                padding-top: 3mm;
              }
            }

            /* No mini-header on page 1 — the full header is already
               printed inside the document body. */
            @page :first {
              @top-center { content: none; }
            }

            /* Capture the worksheet title so it can repeat as the
               mini-header on subsequent pages via string(doctitle). */
            .html-print-mode .print-html-header__title {
              string-set: doctitle content();
            }
          }
        `}</style>
      )}
      {useHtmlPrintMode && aiQuestions && (
        <div className="print-html-worksheet print-only" aria-hidden="true">
          {/* Continuous page border — position:fixed so the print engine
              repeats it on every printed page, drawing a clean black
              frame around the entire A4 body. */}
          <div className="print-html-page-border" aria-hidden="true" />

          {/* Full first-page header — student fields, brand, title */}
          <header className="print-html-header">
            <div className="print-html-header__top">
              <div className="print-html-header__brand">
                <img
                  src="/string-logo.png"
                  alt="String Education"
                  className="print-html-header__logo"
                  draggable={false}
                />
                <div className="print-html-header__brand-text">
                  <span className="print-html-header__brand-name">
                    String <strong>Education</strong>
                  </span>
                  {schoolName && (
                    <span className="print-html-header__school">{schoolName}</span>
                  )}
                </div>
              </div>
              <span
                className={`print-html-header__badge ${
                  printingModelAnswer ? 'is-key' : 'is-student'
                }`}
              >
                {printingModelAnswer ? 'Answer Key' : 'Student Version'}
              </span>
            </div>

            <h1 className="print-html-header__title">{cleanedWorksheetTitle}</h1>

            <div className="print-html-header__fields">
              <div className="print-html-header__field">
                <span className="print-html-header__field-label">Name</span>
                <span className="print-html-header__field-line" />
              </div>
              <div className="print-html-header__field is-short">
                <span className="print-html-header__field-label">Class</span>
                <span className="print-html-header__field-line" />
              </div>
              <div className="print-html-header__field is-short">
                <span className="print-html-header__field-label">Date</span>
                <span className="print-html-header__field-line" />
              </div>
            </div>
          </header>

          {/* Question cards — each card avoids being split across pages.
              In smart-layout mode, every <li> becomes a 2-col grid row:
              left = question content, right = indexed answer cell with a
              border-left that visually merges into a continuous vertical
              line down the page (since there is no margin between rows). */}
          <ol className="print-html-questions">
            {aiQuestions.map((q, i) => (
              <li key={`pq-${i}`} className="print-html-question">
                <div className="print-html-question__main">
                  <div className="print-html-question__head">
                    <span className="print-html-question__num">{i + 1}.</span>
                    <span className="print-html-question__text">{q.question}</span>
                    <span className="print-html-question__marks">
                      [{q.mark} mark{q.mark > 1 ? 's' : ''}]
                    </span>
                  </div>

                  {q.type === 'fill_in_the_blank' && (
                    <div className="print-html-answer">
                      {showInlineCorrectAnswers ? (
                        <span className="print-html-answer__text">{q.answer}</span>
                      ) : (
                        <span className="print-html-answer__line" />
                      )}
                    </div>
                  )}

                  {q.type === 'multiple_choice' && q.options && (
                    <ul className="print-html-options">
                      {q.options.map((opt, oi) => {
                        const label = String.fromCharCode(65 + oi);
                        const isCorrect = opt === q.answer;
                        return (
                          <li
                            key={`pq-${i}-o-${oi}`}
                            className={`print-html-option ${
                              showInlineCorrectAnswers && isCorrect ? 'is-correct' : ''
                            }`}
                          >
                            <span className="print-html-option__bullet">
                              {showInlineCorrectAnswers && isCorrect ? '●' : '○'}
                            </span>
                            <span className="print-html-option__text">
                              {label}) {opt}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {q.type === 'true_false' && (
                    <div className="print-html-tf">
                      <span
                        className={`print-html-tf__opt ${
                          showInlineCorrectAnswers && q.answer.toLowerCase() === 'true'
                            ? 'is-correct'
                            : ''
                        }`}
                      >
                        <span className="print-html-tf__box">
                          {showInlineCorrectAnswers && q.answer.toLowerCase() === 'true'
                            ? '✓'
                            : ''}
                        </span>
                        True
                      </span>
                      <span
                        className={`print-html-tf__opt ${
                          showInlineCorrectAnswers && q.answer.toLowerCase() === 'false'
                            ? 'is-correct'
                            : ''
                        }`}
                      >
                        <span className="print-html-tf__box">
                          {showInlineCorrectAnswers && q.answer.toLowerCase() === 'false'
                            ? '✓'
                            : ''}
                        </span>
                        False
                      </span>
                    </div>
                  )}

                  {q.type === 'matching' && q.pairs && (() => {
                    const pairs = q.pairs;
                    const rightOrder =
                      q.shuffledOrder && q.shuffledOrder.length === pairs.length
                        ? q.shuffledOrder
                        : pairs.map(p => p.id!).filter(Boolean);
                    const idToPair = new Map(pairs.map(p => [p.id!, p]));
                    return (
                      <>
                        <table className="print-html-match">
                          <tbody>
                            {pairs.map((pair, pi) => {
                              const rightId = rightOrder[pi];
                              const rightPair = idToPair.get(rightId) || pair;
                              const leftLabel = String.fromCharCode(65 + pi);
                              return (
                                <tr key={`pq-${i}-m-${pi}`}>
                                  <td className="print-html-match__cell">
                                    <strong>{leftLabel}.</strong> {pair.sideA}
                                  </td>
                                  <td className="print-html-match__cell">
                                    <strong>{pi + 1}.</strong> {rightPair.sideB}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {showInlineCorrectAnswers && (
                          <div className="print-html-match__answers">
                            <strong>Answers: </strong>
                            {pairs.map((pair, pi) => {
                              const leftLabel = String.fromCharCode(65 + pi);
                              const rightIdx = rightOrder.indexOf(pair.id!);
                              return (
                                <span key={`pq-${i}-ans-${pi}`}>
                                  {leftLabel} → {rightIdx + 1}
                                  {pi < pairs.length - 1 ? ', ' : ''}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Smart-layout sidebar cell — only renders when the
                    smart-layout print mode is active. Each cell holds the
                    indexed answer and contributes a left border that joins
                    its neighbours into a continuous vertical separator. */}
                {printingSmartLayout && (
                  <div className="print-html-question__answer-cell">
                    <span className="print-html-question__answer-num">
                      {i + 1}.
                    </span>
                    <span className="print-html-question__answer-val">
                      {formatSmartAnswer(q)}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Strip the browser's built-in print URL/timestamp/title headers
          by zeroing the @page margin while a multi-page print is in
          flight. The page border, mini-header and per-page footer all
          live INSIDE .print-pdf-page so this is safe. */}
      {printingAllPages && (
        <style>{`
          @media print {
            @page {
              size: A4 portrait;
              margin: 0 !important;
            }
            @page :first { margin: 0 !important; }
            html, body { margin: 0 !important; padding: 0 !important; }
          }
        `}</style>
      )}

      {/* ═══════════════════════════════════════════════════════════
          MULTI-PAGE PDF PRINT — one A4 section per cached page.
          Renders only when the user prints a multi-page PDF (Student
          or Answer Key mode). Each section snapshots the cached image
          + interactive overlay so navigation/edits on every page are
          preserved in the printout.
          ═══════════════════════════════════════════════════════════ */}
      {printingAllPages && isPdf && totalPages > 1 && (
        <div className="print-pdf-multipage print-only" aria-hidden="true">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
            const pageState = pageStateCacheRef.current[pageNum];
            if (!pageState || !pageState.image) return null;
            const isFirstPage = pageNum === 1;
            const modelLines = printingModelAnswer
              ? pageState.matchingData.lines
              : [];
            const studentLines = !printingModelAnswer
              ? pageState.studentConnections
              : [];
            return (
              <section
                key={`pdf-page-${pageNum}`}
                className="print-pdf-page"
              >
                {/* Continuous A4 border — re-emitted per page so the
                    print engine draws a frame around every sheet. */}
                <div
                  className="print-pdf-page__border"
                  aria-hidden="true"
                />

                {isFirstPage ? (
                  <header className="print-pdf-page__header">
                    <div className="print-pdf-page__brand-row">
                      <div className="print-pdf-page__brand">
                        <img
                          src="/string-logo.png"
                          alt="String Education"
                          className="print-pdf-page__logo"
                          draggable={false}
                        />
                        <div className="print-pdf-page__brand-text">
                          <span className="print-pdf-page__brand-name">
                            String <strong>Education</strong>
                          </span>
                          {schoolName && (
                            <span className="print-pdf-page__school">
                              {schoolName}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`print-pdf-page__badge ${
                          printingModelAnswer ? 'is-key' : 'is-student'
                        }`}
                      >
                        {printingModelAnswer
                          ? 'Answer Key'
                          : 'Student Version'}
                      </span>
                    </div>
                    <h1 className="print-pdf-page__title">
                      {cleanedWorksheetTitle}
                    </h1>
                    <div className="print-pdf-page__fields">
                      <div className="print-pdf-page__field">
                        <span className="print-pdf-page__field-label">
                          Name
                        </span>
                        <span className="print-pdf-page__field-line" />
                      </div>
                      <div className="print-pdf-page__field is-short">
                        <span className="print-pdf-page__field-label">
                          Class
                        </span>
                        <span className="print-pdf-page__field-line" />
                      </div>
                      <div className="print-pdf-page__field is-short">
                        <span className="print-pdf-page__field-label">
                          Date
                        </span>
                        <span className="print-pdf-page__field-line" />
                      </div>
                    </div>
                  </header>
                ) : (
                  <div className="print-pdf-page__mini-header">
                    <div className="print-pdf-page__mini-brand">
                      <img
                        src="/string-logo.png"
                        alt="String Education"
                        className="print-pdf-page__logo is-mini"
                        draggable={false}
                      />
                      <span className="print-pdf-page__mini-brand-name">
                        String Education
                      </span>
                    </div>
                    <span className="print-pdf-page__mini-title">
                      {cleanedWorksheetTitle}
                    </span>
                  </div>
                )}

                {/* Page canvas — image + interactive overlay sized to
                    the original PDF aspect ratio so coordinates align. */}
                <div
                  className="print-pdf-page__canvas"
                  style={{
                    aspectRatio: `${pageState.imageDimensions.width}/${pageState.imageDimensions.height}`,
                  }}
                >
                  <img
                    src={pageState.image}
                    alt={`Page ${pageNum}`}
                    className="print-pdf-page__image"
                  />
                  <div className="print-pdf-page__overlay">
                    {pageState.elements.map((el) =>
                      renderStaticPrintElement(
                        el,
                        pageState,
                        printingModelAnswer,
                      ),
                    )}

                    {/* Matching anchors */}
                    {(pageState.matchingData.anchors || []).map((a) => (
                      <div
                        key={`anchor-${pageNum}-${a.id}`}
                        className="print-pdf-page__anchor"
                        style={{
                          left: `${(a.x / 1000) * 100}%`,
                          top: `${(a.y / 1000) * 100}%`,
                        }}
                      />
                    ))}

                    {/* Matching lines (answer key OR student) */}
                    {(modelLines.length > 0 ||
                      studentLines.length > 0) && (
                      <svg
                        className="print-pdf-page__match-svg"
                        viewBox="0 0 1000 1000"
                        preserveAspectRatio="none"
                      >
                        {modelLines.map((line) => (
                          <line
                            key={`m-${pageNum}-${line.id}`}
                            x1={line.x1}
                            y1={line.y1}
                            x2={line.x2}
                            y2={line.y2}
                            stroke="#08b8fb"
                            strokeWidth="3"
                            strokeLinecap="round"
                          />
                        ))}
                        {studentLines.map((line) => (
                          <line
                            key={`s-${pageNum}-${line.id}`}
                            x1={line.x1}
                            y1={line.y1}
                            x2={line.x2}
                            y2={line.y2}
                            stroke="#091e42"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        ))}
                      </svg>
                    )}
                  </div>
                </div>

                <div className="print-pdf-page__footer">
                  <span>String Education</span>
                  <span>
                    Page {pageNum} of {totalPages}
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      )}


      {/* Header — sticky wrapper uses padding instead of margin so top:0 works */}
      <div className="sticky top-0 z-[9999] px-4 pt-4 pb-2 no-print">
      <header className="bg-white/95 backdrop-blur-xl border border-white/40 shadow-[0_2px_16px_rgba(9,30,66,0.10)] rounded-2xl px-5 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3.5 cursor-pointer group" onClick={() => setView('landing')}>
          <img
            src="/string-logo.png"
            alt="String Education logo"
            className="h-11 w-auto max-w-[110px] object-contain select-none transition-transform duration-200 group-hover:scale-[1.04]"
            draggable={false}
          />
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-string-navy leading-tight">String Education</h1>
            <p className="text-[10px] text-string-navy/40 font-semibold uppercase tracking-[0.15em]">The Friendly OS</p>
          </div>
        </div>

        {showResults && score && (
          <div className="flex items-center gap-2.5 px-4 py-2 bg-string-blue/8 rounded-xl border border-string-blue/15">
            <Sparkles className="w-4 h-4 text-string-blue" />
            <span className="font-bold text-sm text-string-navy">
              Score: {score.correct}/{score.total} ({Math.round((score.correct / score.total) * 100)}%)
            </span>
          </div>
        )}

        <div className="flex items-center gap-4">
          {view === 'editor' && image && !isTestMode && (
            <div className="flex gap-0.5 bg-white/60 p-1 rounded-2xl border border-string-navy/5 shadow-sm">
              <button
                onClick={() => setActiveTool(activeTool === 'fill' ? 'none' : 'fill')}
                className={`p-2.5 rounded-xl transition-all duration-200 ${activeTool === 'fill' ? 'bg-string-blue text-white shadow-md shadow-string-blue/25' : 'text-string-navy/50 hover:text-string-navy hover:bg-white/80'}`}
                title="Smart Fill"
              >
                <TypeIcon className="w-4 h-4" />
              </button>
              <button
                onClick={() => setActiveTool(activeTool === 'trueFalse' ? 'none' : 'trueFalse')}
                className={`p-2.5 rounded-xl transition-all duration-200 ${activeTool === 'trueFalse' ? 'bg-string-blue text-white shadow-md shadow-string-blue/25' : 'text-string-navy/50 hover:text-string-navy hover:bg-white/80'}`}
                title="True / False Toggle"
              >
                <ToggleLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setActiveTool(activeTool === 'circle' ? 'none' : 'circle')}
                className={`p-2.5 rounded-xl transition-all duration-200 ${activeTool === 'circle' ? 'bg-string-blue text-white shadow-md shadow-string-blue/25' : 'text-string-navy/50 hover:text-string-navy hover:bg-white/80'}`}
                title="Smart Circle"
              >
                <Circle className="w-4 h-4" />
              </button>
              <button
                onClick={() => setActiveTool(activeTool === 'matching' ? 'none' : 'matching')}
                className={`p-2.5 rounded-xl transition-all duration-200 ${activeTool === 'matching' ? 'bg-string-blue text-white shadow-md shadow-string-blue/25' : 'text-string-navy/50 hover:text-string-navy hover:bg-white/80'}`}
                title="Smart Matching"
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Matching Sub-toolbar */}
          {view === 'editor' && image && !isTestMode && activeTool === 'matching' && (
            <div className="flex items-center gap-1 bg-white/60 p-1 rounded-2xl border border-string-navy/5 shadow-sm">
              <button
                onClick={() => { setMatchingMode('place'); setIsDrawing(false); setDrawStart(null); setDrawStartAnchorId(null); }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 ${matchingMode === 'place' ? 'bg-string-blue text-white shadow-md shadow-string-blue/25' : 'text-string-navy/50 hover:text-string-navy hover:bg-white/80'}`}
              >
                Place Anchors
              </button>
              <button
                onClick={() => setMatchingMode('link')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 ${matchingMode === 'link' ? 'bg-string-blue text-white shadow-md shadow-string-blue/25' : 'text-string-navy/50 hover:text-string-navy hover:bg-white/80'}`}
              >
                Link Anchors
              </button>
              {((matchingData.anchors || []).length > 0 || matchingData.lines.length > 0) && (
                <button
                  onClick={() => setMatchingData({ anchors: [], lines: [] })}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-red-500/8 text-red-500 hover:bg-red-500/15 transition-all duration-200"
                >
                  Clear All
                </button>
              )}
            </div>
          )}

          {view !== 'landing' && (

            <button onClick={() => { setView('landing'); setIsTestMode(false); setShowResults(false); }} className="flex items-center gap-2 text-string-navy/60 hover:text-string-navy transition-colors font-bold text-sm">
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}
        </div>
      </header>
      </div>

      <main className="relative z-10 flex-1 flex flex-col p-4" style={{ overflowX: 'clip' }}>
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <motion.div key="landing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.5 }} className="flex-1 flex items-center justify-center px-6 py-8 relative overflow-hidden">

              {/* ── Subtle Mesh Gradient Background — soft depth without clutter ── */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                {/* Large blurred pink orb — top left */}
                <div className="absolute -top-[15%] -left-[10%] w-[500px] h-[500px] rounded-full opacity-[0.07]" style={{ background: 'radial-gradient(circle, #ed3b91 0%, transparent 70%)' }} />
                {/* Large blurred blue orb — bottom right */}
                <div className="absolute -bottom-[20%] -right-[10%] w-[600px] h-[600px] rounded-full opacity-[0.06]" style={{ background: 'radial-gradient(circle, #08b8fb 0%, transparent 70%)' }} />
                {/* Subtle green accent — center bottom */}
                <div className="absolute bottom-[5%] left-[30%] w-[350px] h-[350px] rounded-full opacity-[0.04]" style={{ background: 'radial-gradient(circle, #10b981 0%, transparent 70%)' }} />
                {/* Very subtle pink accent — right middle */}
                <div className="absolute top-[20%] right-[20%] w-[300px] h-[300px] rounded-full opacity-[0.04]" style={{ background: 'radial-gradient(circle, #ed3b91 0%, transparent 70%)' }} />
              </div>

              {/* ── Minimal educational doodles — very light ── */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <svg className="absolute top-[8%] left-[6%] w-14 h-14 text-string-pink/[0.06]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                <svg className="absolute top-[12%] right-[10%] w-10 h-10 text-string-blue/[0.06]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                <svg className="absolute bottom-[15%] left-[12%] w-12 h-12 text-emerald-500/[0.06]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                <svg className="absolute bottom-[8%] right-[6%] w-8 h-8 text-string-pink/[0.05]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
                <svg className="absolute top-[45%] left-[3%] w-8 h-8 text-string-blue/[0.04]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>
                <svg className="absolute top-[25%] left-[50%] w-7 h-7 text-emerald-500/[0.04]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
              </div>

              <div className="relative z-10 flex flex-col lg:flex-row items-center gap-14 lg:gap-20 max-w-6xl w-full">
                {/* ── Left side — headline + glassmorphism cards ── */}
                <div className="flex-1 space-y-10 text-center lg:text-left">
                  <motion.div initial={{ opacity: 0, y: 25 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.6, ease: 'easeOut' }} className="space-y-4">
                    <h2 className="text-4xl sm:text-5xl font-extrabold text-string-navy leading-tight tracking-tight">
                      Welcome back, <span className="text-string-pink">Teacher!</span>
                    </h2>
                    <p className="text-lg sm:text-xl text-string-navy/50 font-medium leading-relaxed max-w-lg mx-auto lg:mx-0">
                      Transform your static worksheets into magical interactive experiences.
                    </p>
                  </motion.div>

                  {/* ── Glassmorphism Interactive Cards ── */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {/* Card: My Worksheets (Blue / Book) */}
                    <motion.button
                      onClick={() => setView('gallery')}
                      initial={{ opacity: 0, y: 30 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.3, duration: 0.5, ease: 'easeOut' }}
                      whileHover={{ y: -8, scale: 1.04 }}
                      whileTap={{ scale: 0.97 }}
                      className="group relative bg-white/60 backdrop-blur-2xl border border-white/70 rounded-2xl p-6 pt-8 flex flex-col items-center gap-4 shadow-[0_4px_24px_rgba(8,184,251,0.06)] hover:shadow-[0_12px_40px_rgba(8,184,251,0.18)] hover:border-string-blue/20 transition-all duration-300 cursor-pointer"
                    >
                      <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-string-blue/15 to-string-blue/5 flex items-center justify-center group-hover:shadow-[0_0_20px_rgba(8,184,251,0.12)] transition-shadow duration-300">
                        <svg viewBox="0 0 64 64" className="w-12 h-12" fill="none">
                          <path d="M10 52V16c0-2.5 2-4.5 4.5-4.5H32v44" stroke="#08b8fb" strokeWidth="2.5" fill="rgba(8,184,251,0.12)"/>
                          <path d="M54 52V16c0-2.5-2-4.5-4.5-4.5H32v44" stroke="#08b8fb" strokeWidth="2.5" fill="rgba(8,184,251,0.06)"/>
                          <line x1="18" y1="22" x2="28" y2="22" stroke="#08b8fb" strokeWidth="1.5" opacity="0.6"/>
                          <line x1="18" y1="28" x2="26" y2="28" stroke="#08b8fb" strokeWidth="1.5" opacity="0.4"/>
                          <line x1="18" y1="34" x2="24" y2="34" stroke="#08b8fb" strokeWidth="1.5" opacity="0.3"/>
                          <line x1="36" y1="22" x2="46" y2="22" stroke="#08b8fb" strokeWidth="1.5" opacity="0.6"/>
                          <line x1="36" y1="28" x2="44" y2="28" stroke="#08b8fb" strokeWidth="1.5" opacity="0.4"/>
                          <circle cx="52" cy="10" r="4" fill="rgba(8,184,251,0.2)"/>
                          <path d="m52 8-0.8 2.4a.5.5 0 0 1-.3.3L48.5 11.5l2.4.8a.5.5 0 0 1 .3.3L52 15l.8-2.4a.5.5 0 0 1 .3-.3l2.4-.8-2.4-.8a.5.5 0 0 1-.3-.3Z" fill="#08b8fb" opacity="0.5"/>
                        </svg>
                      </div>
                      <span className="font-bold text-string-navy text-sm tracking-wide">My Worksheets</span>
                      <div className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                        <Sparkles className="w-5 h-5 text-string-blue" style={{ animation: 'sparklePop 0.7s ease-out' }} />
                      </div>
                    </motion.button>

                    {/* Card: Marks (Green / Trophy) */}
                    <motion.button
                      onClick={() => setView('marks')}
                      initial={{ opacity: 0, y: 30 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.4, duration: 0.5, ease: 'easeOut' }}
                      whileHover={{ y: -8, scale: 1.04 }}
                      whileTap={{ scale: 0.97 }}
                      className="group relative bg-white/60 backdrop-blur-2xl border border-white/70 rounded-2xl p-6 pt-8 flex flex-col items-center gap-4 shadow-[0_4px_24px_rgba(16,185,129,0.06)] hover:shadow-[0_12px_40px_rgba(16,185,129,0.18)] hover:border-emerald-500/20 transition-all duration-300 cursor-pointer"
                    >
                      <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 flex items-center justify-center group-hover:shadow-[0_0_20px_rgba(16,185,129,0.12)] transition-shadow duration-300">
                        <svg viewBox="0 0 64 64" className="w-12 h-12" fill="none">
                          <path d="M22 18h20v14c0 8-4.5 14-10 16-5.5-2-10-8-10-16V18z" stroke="#10b981" strokeWidth="2.5" fill="rgba(16,185,129,0.12)"/>
                          <path d="M22 22h-5c-2 0-3.5 1.5-3.5 3.5v3c0 4 3.5 7.5 8.5 7.5" stroke="#10b981" strokeWidth="2" fill="none"/>
                          <path d="M42 22h5c2 0 3.5 1.5 3.5 3.5v3c0 4-3.5 7.5-8.5 7.5" stroke="#10b981" strokeWidth="2" fill="none"/>
                          <rect x="28" y="50" width="8" height="3" rx="1.5" fill="#10b981" opacity="0.4"/>
                          <rect x="25" y="53" width="14" height="3" rx="1.5" fill="#10b981" opacity="0.3"/>
                          <polygon points="32,6 34.5,12 41,12.5 36,16.5 37.5,23 32,19.5 26.5,23 28,16.5 23,12.5 29.5,12" fill="rgba(16,185,129,0.25)" stroke="#10b981" strokeWidth="1.5"/>
                        </svg>
                      </div>
                      <span className="font-bold text-string-navy text-sm tracking-wide">Marks</span>
                      <div className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                        <Sparkles className="w-5 h-5 text-emerald-500" style={{ animation: 'sparklePop 0.7s ease-out' }} />
                      </div>
                    </motion.button>

                    {/* Card: Make Your Worksheet (Pink / Wand) */}
                    <motion.button
                      onClick={() => { setView('editor'); setImage(null); setBase64Image(null); setElements([]); }}
                      initial={{ opacity: 0, y: 30 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.5, duration: 0.5, ease: 'easeOut' }}
                      whileHover={{ y: -8, scale: 1.04 }}
                      whileTap={{ scale: 0.97 }}
                      className="group relative bg-white/60 backdrop-blur-2xl border border-white/70 rounded-2xl p-6 pt-8 flex flex-col items-center gap-4 shadow-[0_4px_24px_rgba(237,59,145,0.06)] hover:shadow-[0_12px_40px_rgba(237,59,145,0.18)] hover:border-string-pink/20 transition-all duration-300 cursor-pointer"
                    >
                      <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-string-pink/15 to-string-pink/5 flex items-center justify-center group-hover:shadow-[0_0_20px_rgba(237,59,145,0.12)] transition-shadow duration-300">
                        <svg viewBox="0 0 64 64" className="w-12 h-12" fill="none">
                          <line x1="16" y1="52" x2="42" y2="20" stroke="#ed3b91" strokeWidth="3" strokeLinecap="round"/>
                          <circle cx="42" cy="20" r="3.5" fill="#ed3b91" opacity="0.8"/>
                          <path d="M48 12l-1.8 5.4a1.2 1.2 0 0 1-.8.8L40 20l5.4 1.8a1.2 1.2 0 0 1 .8.8L48 28l1.8-5.4a1.2 1.2 0 0 1 .8-.8L56 20l-5.4-1.8a1.2 1.2 0 0 1-.8-.8Z" fill="rgba(237,59,145,0.35)"/>
                          <circle cx="36" cy="14" r="2" fill="#ed3b91" opacity="0.4"/>
                          <circle cx="54" cy="28" r="1.5" fill="#ed3b91" opacity="0.3"/>
                          <circle cx="56" cy="12" r="2" fill="#ed3b91" opacity="0.25"/>
                          <path d="M12 56h16" stroke="#ed3b91" strokeWidth="2" strokeLinecap="round" opacity="0.3"/>
                        </svg>
                      </div>
                      <span className="font-bold text-string-navy text-sm tracking-wide">Make Worksheet</span>
                      <div className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                        <Sparkles className="w-5 h-5 text-string-pink" style={{ animation: 'sparklePop 0.7s ease-out' }} />
                      </div>
                    </motion.button>

                    {/* Card: AI Magic (Purple-gradient / Brain) */}
                    <motion.button
                      onClick={() => { setAiMode(true); setView('editor'); setImage(null); setBase64Image(null); setElements([]); }}
                      initial={{ opacity: 0, y: 30 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.6, duration: 0.5, ease: 'easeOut' }}
                      whileHover={{ y: -8, scale: 1.04 }}
                      whileTap={{ scale: 0.97 }}
                      className="group relative bg-gradient-to-br from-violet-500/5 to-string-pink/5 backdrop-blur-2xl border border-violet-300/30 rounded-2xl p-6 pt-8 flex flex-col items-center gap-4 shadow-[0_4px_24px_rgba(139,92,246,0.08)] hover:shadow-[0_12px_40px_rgba(139,92,246,0.22)] hover:border-violet-400/30 transition-all duration-300 cursor-pointer"
                    >
                      <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-500/20 to-string-pink/10 flex items-center justify-center group-hover:shadow-[0_0_20px_rgba(139,92,246,0.15)] transition-shadow duration-300">
                        <Brain className="w-10 h-10 text-violet-500 opacity-80" />
                      </div>
                      <span className="font-bold text-string-navy text-sm tracking-wide">AI Magic</span>
                      <span className="text-[10px] font-semibold text-violet-500/70 uppercase tracking-widest -mt-2">New</span>
                      <div className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                        <Zap className="w-5 h-5 text-violet-500" style={{ animation: 'sparklePop 0.7s ease-out' }} />
                      </div>
                    </motion.button>
                  </div>
                </div>

                {/* ── Right side — Teacher with holographic interface ── */}
                <motion.div
                  initial={{ opacity: 0, x: 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.5, duration: 0.7, ease: 'easeOut' }}
                  className="hidden lg:flex items-center justify-center flex-shrink-0"
                >
                  <div style={{ animation: 'breathe 4s ease-in-out infinite' }}>
                    <svg viewBox="0 0 380 480" className="w-72 h-[22rem] drop-shadow-lg" fill="none">
                      <defs>
                        <linearGradient id="holoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#ed3b91" stopOpacity="0.25"/>
                          <stop offset="50%" stopColor="#08b8fb" stopOpacity="0.20"/>
                          <stop offset="100%" stopColor="#10b981" stopOpacity="0.15"/>
                        </linearGradient>
                        <linearGradient id="holoStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#ed3b91" stopOpacity="0.6"/>
                          <stop offset="50%" stopColor="#08b8fb" stopOpacity="0.5"/>
                          <stop offset="100%" stopColor="#10b981" stopOpacity="0.4"/>
                        </linearGradient>
                        <linearGradient id="stringGrad2" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#ed3b91" stopOpacity="0.7"/>
                          <stop offset="100%" stopColor="#08b8fb" stopOpacity="0.5"/>
                        </linearGradient>
                        <filter id="holoGlow" x="-30%" y="-30%" width="160%" height="160%">
                          <feGaussianBlur stdDeviation="6" result="b"/>
                          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
                        </filter>
                        <filter id="iconGlow" x="-50%" y="-50%" width="200%" height="200%">
                          <feGaussianBlur stdDeviation="3" result="b"/>
                          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
                        </filter>
                        <filter id="softShadow" x="-20%" y="-10%" width="140%" height="130%">
                          <feGaussianBlur in="SourceAlpha" stdDeviation="8" result="s"/>
                          <feOffset dy="6" result="o"/>
                          <feFlood floodColor="#091e42" floodOpacity="0.08" result="c"/>
                          <feComposite in="c" in2="o" operator="in" result="shadow"/>
                          <feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/></feMerge>
                        </filter>
                      </defs>

                      {/* ══ HOLOGRAPHIC INTERFACE — floating panel behind teacher ══ */}
                      <g filter="url(#holoGlow)">
                        {/* Main holo panel */}
                        <rect x="120" y="30" width="240" height="280" rx="20" fill="url(#holoGrad)" stroke="url(#holoStroke)" strokeWidth="1.5" opacity="0.6"/>
                        {/* Inner grid lines for holographic feel */}
                        <line x1="140" y1="80" x2="340" y2="80" stroke="#08b8fb" strokeWidth="0.5" opacity="0.15"/>
                        <line x1="140" y1="130" x2="340" y2="130" stroke="#08b8fb" strokeWidth="0.5" opacity="0.12"/>
                        <line x1="140" y1="180" x2="340" y2="180" stroke="#08b8fb" strokeWidth="0.5" opacity="0.10"/>
                        <line x1="140" y1="230" x2="340" y2="230" stroke="#08b8fb" strokeWidth="0.5" opacity="0.08"/>
                        <line x1="200" y1="40" x2="200" y2="300" stroke="#ed3b91" strokeWidth="0.5" opacity="0.08"/>
                        <line x1="280" y1="40" x2="280" y2="300" stroke="#ed3b91" strokeWidth="0.5" opacity="0.08"/>
                        {/* Holo shimmer accent */}
                        <rect x="130" y="40" width="100" height="3" rx="1.5" fill="#08b8fb" opacity="0.2"/>
                        <rect x="250" y="40" width="60" height="3" rx="1.5" fill="#ed3b91" opacity="0.15"/>
                      </g>

                      {/* ══ FLOATING EDUCATIONAL ICONS on the holo interface ══ */}
                      {/* Book icon — top-left of panel */}
                      <g transform="translate(160, 65)" filter="url(#iconGlow)">
                        <rect x="-16" y="-12" width="32" height="24" rx="3" fill="rgba(8,184,251,0.12)" stroke="#08b8fb" strokeWidth="1.5"/>
                        <line x1="0" y1="-11" x2="0" y2="11" stroke="#08b8fb" strokeWidth="1" opacity="0.6"/>
                        <line x1="-12" y1="-4" x2="-2" y2="-4" stroke="#08b8fb" strokeWidth="0.8" opacity="0.5"/>
                        <line x1="-12" y1="0" x2="-4" y2="0" stroke="#08b8fb" strokeWidth="0.8" opacity="0.4"/>
                        <line x1="-12" y1="4" x2="-6" y2="4" stroke="#08b8fb" strokeWidth="0.8" opacity="0.3"/>
                        <line x1="3" y1="-4" x2="12" y2="-4" stroke="#08b8fb" strokeWidth="0.8" opacity="0.5"/>
                        <line x1="3" y1="0" x2="10" y2="0" stroke="#08b8fb" strokeWidth="0.8" opacity="0.4"/>
                      </g>

                      {/* Star icon — top-right of panel */}
                      <g transform="translate(310, 60)" filter="url(#iconGlow)">
                        <polygon points="0,-14 3.5,-5 13,-4 6,2.5 7.5,12 0,8 -7.5,12 -6,2.5 -13,-4 -3.5,-5" fill="rgba(237,59,145,0.15)" stroke="#ed3b91" strokeWidth="1.5"/>
                      </g>

                      {/* Math symbols — center of panel */}
                      <g transform="translate(240, 105)" filter="url(#iconGlow)">
                        <circle cx="0" cy="0" r="16" fill="rgba(16,185,129,0.1)" stroke="#10b981" strokeWidth="1.3"/>
                        <text x="0" y="1" textAnchor="middle" dominantBaseline="middle" fill="#10b981" fontSize="14" fontWeight="bold" fontFamily="Inter, sans-serif">+</text>
                      </g>
                      <g transform="translate(290, 105)" filter="url(#iconGlow)">
                        <circle cx="0" cy="0" r="16" fill="rgba(8,184,251,0.1)" stroke="#08b8fb" strokeWidth="1.3"/>
                        <text x="0" y="1" textAnchor="middle" dominantBaseline="middle" fill="#08b8fb" fontSize="14" fontWeight="bold" fontFamily="Inter, sans-serif">=</text>
                      </g>

                      {/* Lightbulb icon — mid-left */}
                      <g transform="translate(155, 155)" filter="url(#iconGlow)">
                        <path d="M0,-14 C-8,-14 -13,-8 -13,-1 C-13,5 -8,8 -6,11 L6,11 C8,8 13,5 13,-1 C13,-8 8,-14 0,-14Z" fill="rgba(237,59,145,0.1)" stroke="#ed3b91" strokeWidth="1.3"/>
                        <line x1="-4" y1="14" x2="4" y2="14" stroke="#ed3b91" strokeWidth="1.2" strokeLinecap="round"/>
                        <line x1="-3" y1="17" x2="3" y2="17" stroke="#ed3b91" strokeWidth="1.2" strokeLinecap="round"/>
                        <line x1="0" y1="-8" x2="0" y2="2" stroke="#ed3b91" strokeWidth="1" opacity="0.5"/>
                        <line x1="-5" y1="-3" x2="5" y2="-3" stroke="#ed3b91" strokeWidth="1" opacity="0.4"/>
                      </g>

                      {/* Pencil icon — mid-right */}
                      <g transform="translate(325, 160)" filter="url(#iconGlow)">
                        <path d="M-3,-15 L8,10 L0,13 L-8,10 Z" fill="rgba(8,184,251,0.1)" stroke="#08b8fb" strokeWidth="1.3" strokeLinejoin="round"/>
                        <line x1="0" y1="13" x2="0" y2="16" stroke="#08b8fb" strokeWidth="1.5" strokeLinecap="round"/>
                        <line x1="-5" y1="-4" x2="5" y2="-4" stroke="#08b8fb" strokeWidth="0.8" opacity="0.4"/>
                      </g>

                      {/* Atom / science icon — bottom-center */}
                      <g transform="translate(240, 210)" filter="url(#iconGlow)">
                        <circle cx="0" cy="0" r="4" fill="#08b8fb" opacity="0.4"/>
                        <ellipse cx="0" cy="0" rx="18" ry="7" fill="none" stroke="#08b8fb" strokeWidth="1" opacity="0.35"/>
                        <ellipse cx="0" cy="0" rx="18" ry="7" fill="none" stroke="#ed3b91" strokeWidth="1" opacity="0.3" transform="rotate(60)"/>
                        <ellipse cx="0" cy="0" rx="18" ry="7" fill="none" stroke="#10b981" strokeWidth="1" opacity="0.3" transform="rotate(120)"/>
                      </g>

                      {/* Trophy icon — bottom-right */}
                      <g transform="translate(310, 255)" filter="url(#iconGlow)">
                        <path d="M-8,-12 L8,-12 L8,0 C8,7 4,11 0,13 C-4,11 -8,7 -8,0Z" fill="rgba(16,185,129,0.12)" stroke="#10b981" strokeWidth="1.3"/>
                        <rect x="-3" y="14" width="6" height="3" rx="1" fill="#10b981" opacity="0.4"/>
                        <rect x="-6" y="17" width="12" height="2.5" rx="1" fill="#10b981" opacity="0.3"/>
                      </g>

                      {/* ══ GLOWING STRINGS from teacher's fingertips to icons ══ */}
                      {/* Right hand (index finger tip ~ 228,175) to various icons */}
                      <path d="M 228 175 C 220 140, 180 90, 160 65" stroke="url(#stringGrad2)" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.5" strokeDasharray="4 4"/>
                      <path d="M 228 175 C 250 140, 290 90, 310 60" stroke="url(#stringGrad2)" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.45" strokeDasharray="4 4"/>
                      <path d="M 228 175 C 235 150, 240 130, 240 105" stroke="url(#stringGrad2)" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.4" strokeDasharray="4 4"/>
                      <path d="M 228 175 C 215 165, 175 160, 155 155" stroke="url(#stringGrad2)" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.35" strokeDasharray="4 4"/>
                      <path d="M 228 175 C 250 175, 300 170, 325 160" stroke="url(#stringGrad2)" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.35" strokeDasharray="4 4"/>
                      <path d="M 228 175 C 235 190, 240 200, 240 210" stroke="url(#stringGrad2)" strokeWidth="1" strokeLinecap="round" fill="none" opacity="0.3" strokeDasharray="4 4"/>
                      <path d="M 228 175 C 260 200, 290 230, 310 255" stroke="url(#stringGrad2)" strokeWidth="1" strokeLinecap="round" fill="none" opacity="0.3" strokeDasharray="4 4"/>

                      {/* Small glow dots at string-icon connection points */}
                      <circle cx="160" cy="65" r="2.5" fill="#08b8fb" opacity="0.6"/>
                      <circle cx="310" cy="60" r="2.5" fill="#ed3b91" opacity="0.6"/>
                      <circle cx="240" cy="105" r="2.5" fill="#10b981" opacity="0.5"/>
                      <circle cx="155" cy="155" r="2.5" fill="#ed3b91" opacity="0.5"/>
                      <circle cx="325" cy="160" r="2.5" fill="#08b8fb" opacity="0.5"/>
                      <circle cx="240" cy="210" r="2.5" fill="#08b8fb" opacity="0.4"/>
                      <circle cx="310" cy="255" r="2.5" fill="#10b981" opacity="0.4"/>

                      {/* ══ TEACHER CHARACTER — full body ══ */}
                      <g filter="url(#softShadow)">
                        {/* ── Legs ── */}
                        <path d="M 98 410 L 105 460 L 95 462 L 88 460 Z" fill="rgba(9,30,66,0.12)" stroke="#091e42" strokeWidth="1.5" strokeLinejoin="round"/>
                        <path d="M 132 410 L 128 460 L 138 462 L 145 460 Z" fill="rgba(9,30,66,0.12)" stroke="#091e42" strokeWidth="1.5" strokeLinejoin="round"/>
                        {/* Shoes — with pink accent */}
                        <ellipse cx="92" cy="464" rx="14" ry="6" fill="rgba(237,59,145,0.15)" stroke="#ed3b91" strokeWidth="1.5"/>
                        <ellipse cx="138" cy="464" rx="14" ry="6" fill="rgba(237,59,145,0.15)" stroke="#ed3b91" strokeWidth="1.5"/>

                        {/* ── Skirt / lower dress — elegant A-line ── */}
                        <path d="M 82 330 C 82 340, 78 380, 75 415 L 160 415 C 155 380, 148 340, 148 330 Z" fill="rgba(237,59,145,0.08)" stroke="#ed3b91" strokeWidth="1.8"/>
                        {/* Skirt fold lines */}
                        <path d="M 100 335 C 98 365, 95 395, 93 415" fill="none" stroke="#ed3b91" strokeWidth="0.8" opacity="0.2"/>
                        <path d="M 130 335 C 132 365, 135 395, 137 415" fill="none" stroke="#ed3b91" strokeWidth="0.8" opacity="0.2"/>

                        {/* ── Blazer / top — structured with blue accents ── */}
                        <path d="M 80 240 C 78 260, 78 300, 82 330 L 148 330 C 152 300, 152 260, 150 240 Z" fill="rgba(9,30,66,0.06)" stroke="#091e42" strokeWidth="1.8"/>
                        {/* Blazer lapels — V-neckline with pink blouse underneath */}
                        <path d="M 95 240 L 115 280" fill="none" stroke="#091e42" strokeWidth="1.5" strokeLinecap="round"/>
                        <path d="M 135 240 L 115 280" fill="none" stroke="#091e42" strokeWidth="1.5" strokeLinecap="round"/>
                        {/* Pink blouse peek */}
                        <path d="M 95 240 L 115 270 L 135 240" fill="rgba(237,59,145,0.08)" stroke="#ed3b91" strokeWidth="1" strokeLinecap="round"/>
                        {/* Blazer button */}
                        <circle cx="115" cy="285" r="2.5" fill="none" stroke="#08b8fb" strokeWidth="1.2"/>
                        <circle cx="115" cy="300" r="2.5" fill="none" stroke="#08b8fb" strokeWidth="1.2"/>
                        {/* Blazer pocket accent */}
                        <rect x="122" y="295" width="16" height="2" rx="1" fill="#08b8fb" opacity="0.25"/>
                        {/* Collar */}
                        <path d="M 95 237 L 107 245 L 115 235 L 123 245 L 135 237" fill="none" stroke="#091e42" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>

                        {/* ── Neck ── */}
                        <rect x="105" y="215" width="20" height="25" rx="8" fill="rgba(255,220,200,0.4)"/>

                        {/* ── Head ── */}
                        <circle cx="115" cy="178" r="44" fill="rgba(255,225,210,0.5)" stroke="rgba(237,59,145,0.25)" strokeWidth="1.5"/>

                        {/* ── Hair — stylish side-swept ── */}
                        <path d="M 71 172 C 74 125, 95 105, 115 105 C 135 105, 156 125, 159 172" fill="rgba(9,30,66,0.15)" stroke="#091e42" strokeWidth="2.5" strokeLinecap="round"/>
                        {/* Hair volume — left side flows down */}
                        <path d="M 71 172 C 67 190, 66 210, 73 225" fill="none" stroke="#091e42" strokeWidth="2.5"/>
                        {/* Hair — right side tucked */}
                        <path d="M 159 172 C 162 188, 160 200, 155 210" fill="none" stroke="#091e42" strokeWidth="2.5"/>
                        {/* Hair sheen */}
                        <path d="M 88 135 C 95 122, 108 116, 115 117" fill="none" stroke="#091e42" strokeWidth="1.8" opacity="0.5"/>
                        <path d="M 142 135 C 135 122, 122 116, 115 117" fill="none" stroke="#091e42" strokeWidth="1.8" opacity="0.5"/>
                        {/* Side bangs */}
                        <path d="M 74 160 C 78 148, 85 140, 90 142" fill="none" stroke="#091e42" strokeWidth="2" opacity="0.7"/>

                        {/* ── Glasses — brand blue, modern rounded ── */}
                        <rect x="88" y="168" width="24" height="18" rx="9" fill="none" stroke="#08b8fb" strokeWidth="2"/>
                        <rect x="118" y="168" width="24" height="18" rx="9" fill="none" stroke="#08b8fb" strokeWidth="2"/>
                        {/* Bridge */}
                        <path d="M 112 175 C 114 172, 116 172, 118 175" fill="none" stroke="#08b8fb" strokeWidth="1.8"/>
                        {/* Temple arms */}
                        <line x1="88" y1="173" x2="76" y2="170" stroke="#08b8fb" strokeWidth="1.5" strokeLinecap="round"/>
                        <line x1="142" y1="173" x2="154" y2="170" stroke="#08b8fb" strokeWidth="1.5" strokeLinecap="round"/>

                        {/* ── Eyes — expressive, looking at holo ── */}
                        <ellipse cx="100" cy="177" rx="4.5" ry="4" fill="#091e42"/>
                        <ellipse cx="130" cy="177" rx="4.5" ry="4" fill="#091e42"/>
                        {/* Eye highlight / sparkle */}
                        <circle cx="102" cy="175" r="1.5" fill="white"/>
                        <circle cx="132" cy="175" r="1.5" fill="white"/>
                        {/* Lower lashes */}
                        <path d="M 95 181 C 98 183, 102 183, 105 181" fill="none" stroke="#091e42" strokeWidth="0.8" opacity="0.3"/>
                        <path d="M 125 181 C 128 183, 132 183, 135 181" fill="none" stroke="#091e42" strokeWidth="0.8" opacity="0.3"/>

                        {/* ── Eyebrows — confident arch ── */}
                        <path d="M 90 164 C 94 160, 102 159, 108 161" fill="none" stroke="#091e42" strokeWidth="2" strokeLinecap="round"/>
                        <path d="M 122 161 C 128 159, 136 160, 140 164" fill="none" stroke="#091e42" strokeWidth="2" strokeLinecap="round"/>

                        {/* ── Warm smile ── */}
                        <path d="M 103 196 C 107 203, 123 203, 127 196" fill="none" stroke="#ed3b91" strokeWidth="2.2" strokeLinecap="round"/>
                        {/* Subtle upper lip */}
                        <path d="M 108 194 C 112 191, 118 191, 122 194" fill="none" stroke="#ed3b91" strokeWidth="1" opacity="0.3"/>

                        {/* ── Nose ── */}
                        <path d="M 115 183 C 113 188, 112 190, 115 192" fill="none" stroke="rgba(9,30,66,0.2)" strokeWidth="1.2" strokeLinecap="round"/>

                        {/* ── Blush cheeks ── */}
                        <ellipse cx="85" cy="190" rx="8" ry="5" fill="rgba(237,59,145,0.08)"/>
                        <ellipse cx="145" cy="190" rx="8" ry="5" fill="rgba(237,59,145,0.08)"/>

                        {/* ── Earring — left ear, small blue dot ── */}
                        <circle cx="72" cy="185" r="2.5" fill="#08b8fb" opacity="0.4"/>

                        {/* ── Left arm — relaxed at side, hand on hip ── */}
                        <path d="M 82 250 C 68 270, 60 300, 70 320" fill="none" stroke="rgba(255,220,200,0.5)" strokeWidth="8" strokeLinecap="round"/>
                        <path d="M 82 250 C 68 270, 60 300, 70 320" fill="none" stroke="#091e42" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="3 6" opacity="0.3"/>
                        <circle cx="70" cy="320" r="5" fill="rgba(255,220,200,0.5)" stroke="rgba(237,59,145,0.2)" strokeWidth="1"/>

                        {/* ── Right arm — extended toward holographic interface ── */}
                        <path d="M 148 250 C 170 240, 200 210, 225 180" fill="none" stroke="rgba(255,220,200,0.5)" strokeWidth="8" strokeLinecap="round"/>
                        <path d="M 148 250 C 170 240, 200 210, 225 180" fill="none" stroke="#08b8fb" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="3 6" opacity="0.4"/>
                        {/* Right hand — open, fingers spread toward holo */}
                        <circle cx="225" cy="178" r="6" fill="rgba(255,220,200,0.5)" stroke="rgba(8,184,251,0.3)" strokeWidth="1"/>
                        {/* Fingertips — small dots for the "string connection" points */}
                        <circle cx="228" cy="171" r="2" fill="rgba(8,184,251,0.4)"/>
                        <circle cx="232" cy="175" r="2" fill="rgba(237,59,145,0.4)"/>
                        <circle cx="230" cy="180" r="2" fill="rgba(8,184,251,0.35)"/>
                        {/* Glow at fingertips */}
                        <circle cx="228" cy="175" r="8" fill="rgba(8,184,251,0.08)"/>
                      </g>

                      {/* ── Floating particles around teacher — ambient sparkle ── */}
                      <circle cx="55" cy="160" r="2" fill="#ed3b91" opacity="0.2"/>
                      <circle cx="175" cy="100" r="1.5" fill="#08b8fb" opacity="0.15"/>
                      <circle cx="350" cy="290" r="2" fill="#10b981" opacity="0.15"/>
                      <circle cx="45" cy="350" r="1.5" fill="#08b8fb" opacity="0.12"/>
                      <circle cx="170" cy="440" r="2" fill="#ed3b91" opacity="0.1"/>
                      <path d="M 50 130 L 48 134 L 44 136 L 48 138 L 50 142 L 52 138 L 56 136 L 52 134 Z" fill="#ed3b91" opacity="0.15"/>
                      <path d="M 350 320 L 348 323 L 345 324 L 348 325 L 350 328 L 352 325 L 355 324 L 352 323 Z" fill="#08b8fb" opacity="0.15"/>
                      <path d="M 170 30 L 169 33 L 166 34 L 169 35 L 170 38 L 171 35 L 174 34 L 171 33 Z" fill="#10b981" opacity="0.12"/>
                    </svg>
                  </div>
                </motion.div>
              </div>
            </motion.div>
          )}

          {view === 'gallery' && (
            <motion.div key="gallery" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 p-4 overflow-y-auto">
              {savedWorksheets.length === 0 ? (
                <div className="col-span-full flex flex-col items-center justify-center py-20 gap-4">
                  <Library className="w-16 h-16 text-string-navy/20" />
                  <p className="text-xl font-bold text-string-navy/40">No worksheets saved yet.</p>
                  <button onClick={() => setView('editor')} className="string-button-primary">Create your first one!</button>
                </div>
              ) : (
                savedWorksheets.map(ws => (
                  <div key={ws.id} className="glass-panel rounded-2xl overflow-hidden group hover:-translate-y-1 hover:shadow-[0_12px_32px_rgba(9,30,66,0.1)] transition-all duration-300">
                    <div className="aspect-[4/3] relative overflow-hidden bg-slate-50">
                      <img src={ws.image} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500" alt={ws.name} />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                        <button onClick={() => {
                          // Reset multi-page state from any previously
                          // loaded worksheet so the new one starts clean.
                          pageStateCacheRef.current = {};
                          setUserAnswers({});
                          setMcSelections({});
                          setStudentConnections([]);

                          // ── Multi-page worksheet ──
                          // Hydrate the per-page cache from `layout.pages`
                          // and load page 1 into the active editor state.
                          const savedPages: SavedPage[] | undefined =
                            ws.layout.pages;
                          if (
                            Array.isArray(savedPages) &&
                            savedPages.length > 1
                          ) {
                            savedPages.forEach((pg, idx) => {
                              const pageNum = idx + 1;
                              const migrated = migrateMatchingElements(
                                (pg.elements || []).map(
                                  (el: any, i: number) => ({
                                    ...el,
                                    id: `saved-${ws.id}-p${pageNum}-${i}`,
                                  }),
                                ),
                                pg.matching,
                              );
                              pageStateCacheRef.current[pageNum] = {
                                image: pg.image,
                                base64Image: pg.image,
                                imageDimensions: pg.dimensions || {
                                  width: 1,
                                  height: 1,
                                },
                                elements: ensureMcGroupIds(migrated.elements),
                                userAnswers: {},
                                mcSelections: {},
                                studentConnections: [],
                                matchingData: migrated.matching,
                              };
                            });
                            const first = pageStateCacheRef.current[1];
                            setIsPdf(true);
                            setTotalPages(savedPages.length);
                            setCurrentPage(1);
                            setImage(first.image);
                            setBase64Image(first.base64Image);
                            setImageDimensions(first.imageDimensions);
                            setElements(first.elements);
                            setMatchingData(first.matchingData);
                            setPdfFile(null);
                          } else {
                            // Legacy single-page worksheet — keep the
                            // existing flat load path.
                            setIsPdf(false);
                            setTotalPages(0);
                            setCurrentPage(1);
                            setPdfFile(null);
                            setImage(ws.image);
                            setBase64Image(ws.image);
                            const migrated = migrateMatchingElements(
                              ws.layout.elements.map((el: any, i: number) => ({
                                ...el,
                                id: `saved-${ws.id}-${i}`,
                              })),
                              ws.layout.matching,
                            );
                            setElements(ensureMcGroupIds(migrated.elements));
                            setMatchingData(migrated.matching);
                          }

                          // Restore the student-print-with-answers permission.
                          // Default to true for legacy worksheets saved before
                          // the flag landed (so existing behaviour is preserved).
                          setPrintAnswersAllowed(
                            ws.layout?.printAnswersAllowed !== false,
                          );

                          setCurrentWorksheetId(ws.id);
                          setCurrentWorksheetName(ws.name);
                          setView('editor');
                        }} className="p-3 bg-white rounded-xl text-string-blue hover:scale-110 transition-transform shadow-sm" title="Edit">
                          <MousePointer2 className="w-6 h-6" />
                        </button>
                        {ws.share_code && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard.writeText(`${window.location.origin}?share=${ws.share_code}`);
                              alert("Share link copied to clipboard!");
                            }}
                            className="p-3 bg-white rounded-xl text-string-pink hover:scale-110 transition-transform shadow-sm"
                            title="Copy Share Link"
                          >
                            <Share2 className="w-6 h-6" />
                          </button>
                        )}
                        <button onClick={(e) => {
                          e.stopPropagation();
                          setInsightsWorksheetId(ws.id);
                          setCurrentWorksheetName(ws.name);
                          setView('insights');
                        }} className="p-3 bg-white rounded-xl text-emerald-500 hover:scale-110 transition-transform shadow-sm" title="Insights">
                          <BarChart3 className="w-6 h-6" />
                        </button>
                        <button onClick={() => deleteWorksheet(ws.id)} className="p-3 bg-white rounded-xl text-red-500 hover:scale-110 transition-transform shadow-sm" title="Delete">
                          <Trash2 className="w-6 h-6" />
                        </button>
                      </div>
                    </div>
                    <div className="p-4 flex justify-between items-center">
                      <div className="min-w-0 flex-1 mr-3">
                        <h3 className="font-bold text-string-navy text-sm truncate">{ws.name}</h3>
                        <p className="text-[11px] text-string-navy/35 mt-0.5">{new Date(ws.created_at).toLocaleDateString()}</p>
                      </div>
                      <div className="string-badge bg-string-blue/8 text-string-blue shrink-0">
                        {ws.layout.elements.length} Zones
                      </div>
                    </div>
                  </div>
                ))
              )}
            </motion.div>
          )}

          {view === 'insights' && (() => {
            const wsSubmissions = localSubmissions.filter(s => s.worksheetId === insightsWorksheetId);
            const totalSubs = wsSubmissions.length;
            const totalCorrect = wsSubmissions.reduce((sum, s) => sum + s.scoreCorrect, 0);
            const totalPossible = wsSubmissions.reduce((sum, s) => sum + s.scoreTotal, 0);
            const avgPercent = totalPossible > 0 ? Math.round((totalCorrect / totalPossible) * 100) : 0;

            // Score distribution buckets
            const buckets = [0, 0, 0, 0, 0];
            wsSubmissions.forEach(s => {
              const pct = s.scoreTotal > 0 ? (s.scoreCorrect / s.scoreTotal) * 100 : 0;
              const idx = Math.min(Math.floor(pct / 20), 4);
              buckets[idx]++;
            });
            const scoreDistribution = [
              { label: '0-20%', count: buckets[0], color: '#ef4444' },
              { label: '21-40%', count: buckets[1], color: '#f97316' },
              { label: '41-60%', count: buckets[2], color: '#eab308' },
              { label: '61-80%', count: buckets[3], color: '#22c55e' },
              { label: '81-100%', count: buckets[4], color: '#10b981' },
            ];
            const maxBucket = Math.max(...buckets, 1);

            // Per-element breakdown
            const elementBreakdown: { label: string; correctRate: number }[] = [];
            if (wsSubmissions.length > 0) {
              const refSub = wsSubmissions[0];
              // MC groups
              const mcGroups = new Set<string>();
              refSub.elements.forEach(el => {
                if (el.element_type === 'multiple_choice' && el.Group_ID) mcGroups.add(el.Group_ID);
              });
              mcGroups.forEach(groupId => {
                let groupCorrect = 0;
                wsSubmissions.forEach(s => {
                  const groupEls = s.elements.filter(el => el.Group_ID === groupId);
                  const correctEl = groupEls.find(el => el.isCorrect || el.logic?.toLowerCase() === 't');
                  if (correctEl && s.answers[correctEl.id] === 'selected') groupCorrect++;
                });
                elementBreakdown.push({ label: `MC: ${groupId}`, correctRate: Math.round((groupCorrect / totalSubs) * 100) });
              });
              // Fill in blank
              refSub.elements.forEach(el => {
                if (el.element_type === 'fill_in_the_blank') {
                  let correct = 0;
                  wsSubmissions.forEach(s => {
                    const matchEl = s.elements.find(e => e.id === el.id);
                    if (matchEl) {
                      const val = (s.answers[el.id] || '').trim().toLowerCase();
                      if (val === matchEl.logic.trim().toLowerCase()) correct++;
                    }
                  });
                  elementBreakdown.push({ label: `Fill: "${el.logic.substring(0, 15)}"`, correctRate: Math.round((correct / totalSubs) * 100) });
                }
              });
              // Matching pairs
              if (refSub.matchingData?.lines) {
                refSub.matchingData.lines.forEach((line, i) => {
                  let correct = 0;
                  wsSubmissions.forEach(s => {
                    const found = s.matchingConnections.some(c => linesMatch(c, line));
                    if (found) correct++;
                  });
                  elementBreakdown.push({ label: `Match #${i + 1}`, correctRate: Math.round((correct / totalSubs) * 100) });
                });
              }
              elementBreakdown.sort((a, b) => a.correctRate - b.correctRate);
            }

            return (
              <motion.div key="insights" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-y-auto p-4">
                <div className="max-w-4xl mx-auto space-y-6">
                  {/* Header */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-bold text-string-navy">{currentWorksheetName}</h2>
                      <p className="text-sm text-string-navy/60 mt-1">Performance insights & analytics</p>
                    </div>
                    <button onClick={() => setView('gallery')} className="string-button-secondary flex items-center gap-2 py-2 px-4 text-sm">
                      <ArrowLeft className="w-4 h-4" />
                      Back to Gallery
                    </button>
                  </div>

                  {totalSubs === 0 ? (
                    <div className="glass-panel p-14 text-center">
                      <BarChart3 className="w-14 h-14 text-string-navy/15 mx-auto mb-5" />
                      <p className="text-lg font-bold text-string-navy/35">No submissions yet</p>
                      <p className="text-sm text-string-navy/30 mt-2 max-w-xs mx-auto leading-relaxed">Test this worksheet or share it with students to see insights here.</p>
                    </div>
                  ) : (
                    <>
                      {/* Summary Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="glass-panel rounded-2xl p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-9 h-9 bg-string-blue/8 rounded-xl flex items-center justify-center">
                              <Users className="w-4.5 h-4.5 text-string-blue" />
                            </div>
                            <span className="text-xs font-semibold text-string-navy/40 uppercase tracking-wider">Submissions</span>
                          </div>
                          <p className="text-2xl font-bold text-string-navy">{totalSubs}</p>
                        </div>
                        <div className="glass-panel rounded-2xl p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-9 h-9 bg-emerald-50 rounded-xl flex items-center justify-center">
                              <TrendingUp className="w-4.5 h-4.5 text-emerald-600" />
                            </div>
                            <span className="text-xs font-semibold text-string-navy/40 uppercase tracking-wider">Avg Score</span>
                          </div>
                          <p className="text-2xl font-bold text-string-navy">{avgPercent}%</p>
                        </div>
                        <div className="glass-panel rounded-2xl p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-9 h-9 bg-string-pink/8 rounded-xl flex items-center justify-center">
                              <Award className="w-4.5 h-4.5 text-string-pink" />
                            </div>
                            <span className="text-xs font-semibold text-string-navy/40 uppercase tracking-wider">Avg Correct</span>
                          </div>
                          <p className="text-2xl font-bold text-string-navy">
                            {totalSubs > 0 ? (totalCorrect / totalSubs).toFixed(1) : 0}
                            <span className="text-base text-string-navy/35 ml-1">/ {wsSubmissions[0]?.scoreTotal || 0}</span>
                          </p>
                        </div>
                      </div>

                      {/* Score Distribution */}
                      <div className="glass-panel rounded-2xl p-5">
                        <h3 className="font-semibold text-sm text-string-navy mb-4 flex items-center gap-2">
                          <BarChart3 className="w-4 h-4 text-string-blue" />
                          Score Distribution
                        </h3>
                        <div className="flex items-end gap-2.5 h-36">
                          {scoreDistribution.map((bucket, i) => (
                            <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                              <span className="text-[11px] font-bold text-string-navy/50">{bucket.count}</span>
                              <div className="w-full rounded-lg transition-all duration-500" style={{
                                height: `${(bucket.count / maxBucket) * 100}%`,
                                minHeight: bucket.count > 0 ? '8px' : '2px',
                                backgroundColor: bucket.color,
                                opacity: bucket.count > 0 ? 0.85 : 0.15,
                              }} />
                              <span className="text-[10px] font-medium text-string-navy/40 whitespace-nowrap">{bucket.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Hardest Questions */}
                        {elementBreakdown.length > 0 && (
                          <div className="glass-panel rounded-2xl p-5">
                            <h3 className="font-semibold text-sm text-string-navy mb-4 flex items-center gap-2">
                              <TrendingUp className="w-4 h-4 text-string-pink" />
                              Question Difficulty
                            </h3>
                            <div className="space-y-3">
                              {elementBreakdown.map((item, i) => (
                                <div key={i}>
                                  <div className="flex justify-between items-center mb-1.5">
                                    <span className="text-xs font-medium text-string-navy/60 truncate max-w-[60%]">{item.label}</span>
                                    <span className={`text-[11px] font-bold ${item.correctRate >= 70 ? 'text-emerald-600' : item.correctRate >= 40 ? 'text-amber-600' : 'text-red-500'}`}>
                                      {item.correctRate}%
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className="h-full rounded-full transition-all duration-700"
                                      style={{
                                        width: `${item.correctRate}%`,
                                        backgroundColor: item.correctRate >= 70 ? '#10b981' : item.correctRate >= 40 ? '#f59e0b' : '#ef4444',
                                      }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Recent Submissions */}
                        <div className="glass-panel rounded-2xl p-5">
                          <h3 className="font-semibold text-sm text-string-navy mb-4 flex items-center gap-2">
                            <Users className="w-4 h-4 text-string-blue" />
                            Recent Submissions
                          </h3>
                          <div className="space-y-1 max-h-64 overflow-y-auto">
                            {wsSubmissions.slice(0, 20).map((sub) => {
                              const pct = sub.scoreTotal > 0 ? Math.round((sub.scoreCorrect / sub.scoreTotal) * 100) : 0;
                              return (
                                <div key={sub.id} className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50/80 transition-colors duration-150">
                                  <div>
                                    <p className="text-sm font-medium text-string-navy">{sub.studentName || 'Anonymous'}</p>
                                    <p className="text-[10px] text-string-navy/35 mt-0.5">{new Date(sub.submittedAt).toLocaleString()}</p>
                                  </div>
                                  <div className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                                    pct >= 70 ? 'bg-emerald-50 text-emerald-600' : pct >= 40 ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-500'
                                  }`}>
                                    {sub.scoreCorrect}/{sub.scoreTotal} ({pct}%)
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            );
          })()}

          {view === 'marks' && (
            <motion.div key="marks" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 overflow-y-auto p-4">
              <div className="max-w-5xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-2xl font-bold text-string-navy">Student Marks</h2>
                    <p className="text-sm text-string-navy/60 mt-1">
                      All student submissions across worksheets
                      {serverSubmissions.length > 0 && (
                        <span className="ml-2 text-string-blue">({serverSubmissions.length} total)</span>
                      )}
                    </p>
                  </div>
                  <button onClick={() => setView('landing')} className="flex items-center gap-2 text-string-navy/60 hover:text-string-navy transition-colors font-bold text-sm">
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                </div>

                {marksLoading ? (
                  <div className="glass-panel p-14 text-center">
                    <Loader2 className="w-10 h-10 text-string-blue animate-spin mx-auto mb-4" />
                    <p className="text-sm text-string-navy/45">Loading marks...</p>
                  </div>
                ) : serverSubmissions.length === 0 ? (
                  <div className="glass-panel p-14 text-center">
                    <Award className="w-14 h-14 text-string-navy/15 mx-auto mb-5" />
                    <p className="text-lg font-bold text-string-navy/35">No student submissions yet</p>
                    <p className="text-sm text-string-navy/30 mt-2 max-w-xs mx-auto leading-relaxed">Share your worksheets with students to see their marks here.</p>
                  </div>
                ) : (
                  <div className="glass-panel overflow-hidden">
                    <table className="w-full">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="text-left p-4 text-xs font-bold text-string-navy/70 uppercase tracking-wider">Student Name</th>
                          <th className="text-left p-4 text-xs font-bold text-string-navy/70 uppercase tracking-wider">Worksheet</th>
                          <th className="text-center p-4 text-xs font-bold text-string-navy/70 uppercase tracking-wider">Score</th>
                          <th className="text-center p-4 text-xs font-bold text-string-navy/70 uppercase tracking-wider">Time Spent</th>
                          <th className="text-right p-4 text-xs font-bold text-string-navy/70 uppercase tracking-wider">Submitted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {serverSubmissions.map((sub) => {
                          const pct = sub.score_total > 0 ? Math.round((sub.score_correct / sub.score_total) * 100) : 0;
                          const timeStr = sub.time_spent
                            ? `${Math.floor(sub.time_spent / 60)}m ${sub.time_spent % 60}s`
                            : '--';
                          return (
                            <tr key={sub.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                              <td className="p-4 font-medium text-string-navy" dir="auto">
                                {sub.student_name || 'Anonymous'}
                              </td>
                              <td className="p-4 text-sm text-string-navy/70">
                                {sub.worksheet_name || 'Deleted Worksheet'}
                              </td>
                              <td className="p-4 text-center">
                                <span className={`inline-block px-3 py-1 rounded-lg text-xs font-bold ${
                                  pct >= 70 ? 'bg-emerald-50 text-emerald-600'
                                  : pct >= 40 ? 'bg-amber-50 text-amber-600'
                                  : 'bg-red-50 text-red-500'
                                }`}>
                                  {sub.score_correct}/{sub.score_total} ({pct}%)
                                </span>
                              </td>
                              <td className="p-4 text-center text-sm text-string-navy/60">{timeStr}</td>
                              <td className="p-4 text-right text-sm text-string-navy/50">
                                {new Date(sub.submitted_at).toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {view === 'editor' && (
            <motion.div key="editor" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex flex-col items-center overflow-hidden">
              {!image ? (
                aiMode ? (
                  /* ═══ AI MODE — Drag & Drop Upload Zone ═══ */
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="max-w-lg w-full mt-10"
                  >
                    <div className="text-center mb-6">
                      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="inline-flex items-center gap-2 px-4 py-1.5 bg-violet-500/10 rounded-full mb-4">
                        <Brain className="w-4 h-4 text-violet-500" />
                        <span className="text-sm font-bold text-violet-600">AI Magic Mode</span>
                      </motion.div>
                      <h2 className="text-2xl font-extrabold text-string-navy">Upload Your Content</h2>
                      <p className="text-sm text-string-navy/45 mt-1">Upload a textbook page, study material, or any document and let AI generate an interactive worksheet.</p>
                    </div>

                    <div
                      ref={aiDropRef}
                      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                      onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); }}
                      onDrop={handleAiDrop}
                      className="glass-panel w-full p-12 rounded-2xl text-center flex flex-col items-center gap-6 border-2 border-dashed border-violet-300/40 hover:border-violet-400/60 transition-colors duration-300 cursor-pointer group"
                    >
                      <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-violet-500/15 to-string-pink/10 flex items-center justify-center group-hover:shadow-[0_0_30px_rgba(139,92,246,0.15)] transition-all duration-300">
                        <CloudUpload className="w-10 h-10 text-violet-500/70 group-hover:text-violet-500 transition-colors" />
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-lg font-bold text-string-navy">Drag & Drop your file here</p>
                        <p className="text-sm text-string-navy/40">or click to browse — PDF, PNG, JPG supported</p>
                      </div>
                      <label className="px-6 py-3 bg-gradient-to-r from-violet-500 to-string-pink text-white font-semibold rounded-2xl shadow-lg hover:shadow-[0_8px_24px_rgba(139,92,246,0.35)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 cursor-pointer flex items-center gap-2.5">
                        <Wand2 className="w-4 h-4" />
                        <span>Select File</span>
                        <input type="file" className="hidden" accept="image/*,application/pdf" onChange={handleAiDropInput} />
                      </label>
                    </div>

                    <button onClick={() => { setAiMode(false); }} className="mt-4 text-sm text-string-navy/40 hover:text-string-navy/60 transition-colors font-medium mx-auto block">
                      Switch to Manual Upload
                    </button>
                  </motion.div>
                ) : (
                  /* ═══ NORMAL MODE — Hybrid choice card (Upload / Manual / AI) ═══ */
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="max-w-2xl w-full mt-10"
                  >
                    <div className="text-center mb-6">
                      <h2 className="text-2xl font-extrabold text-string-navy">How would you like to start?</h2>
                      <p className="text-sm text-string-navy/45 mt-1">Choose the workflow that fits your lesson</p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* ── Upload existing ── */}
                      <label className="glass-panel rounded-2xl p-5 cursor-pointer group hover:border-string-blue/40 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center gap-3 border-2 border-transparent">
                        <div className="w-12 h-12 rounded-xl bg-string-blue/10 group-hover:bg-string-blue/15 flex items-center justify-center transition-colors">
                          <Upload className="w-6 h-6 text-string-blue" />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-string-navy">Upload Worksheet</h3>
                          <p className="text-[11px] text-string-navy/45 leading-relaxed">Bring an existing PDF, PNG, or JPG</p>
                        </div>
                        <span className="text-[10px] font-bold text-string-blue/70 uppercase tracking-wider">Select File →</span>
                        <input type="file" className="hidden" accept="image/*,application/pdf" onChange={handleUpload} />
                      </label>

                      {/* ── Create from Scratch ── */}
                      <button
                        onClick={handleManualStart}
                        className="glass-panel rounded-2xl p-5 group hover:border-string-pink/40 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center gap-3 border-2 border-transparent"
                      >
                        <div className="w-12 h-12 rounded-xl bg-string-pink/10 group-hover:bg-string-pink/15 flex items-center justify-center transition-colors">
                          <Plus className="w-6 h-6 text-string-pink" />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-string-navy">Create from Scratch</h3>
                          <p className="text-[11px] text-string-navy/45 leading-relaxed">Start with a blank canvas, full control</p>
                        </div>
                        <span className="text-[10px] font-bold text-string-pink/70 uppercase tracking-wider">Open Editor →</span>
                      </button>

                      {/* ── AI Magic ── */}
                      <button
                        onClick={() => setAiMode(true)}
                        className="glass-panel rounded-2xl p-5 group hover:border-violet-400/50 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center gap-3 border-2 border-transparent relative overflow-hidden"
                      >
                        <div className="absolute top-2 right-2">
                          <span className="text-[8px] font-bold text-violet-600 bg-violet-500/10 px-1.5 py-0.5 rounded-md uppercase tracking-wider">New</span>
                        </div>
                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-violet-500/15 to-string-pink/10 group-hover:shadow-[0_0_20px_rgba(139,92,246,0.2)] flex items-center justify-center transition-all">
                          <Brain className="w-6 h-6 text-violet-500" />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-string-navy">AI Magic Mode</h3>
                          <p className="text-[11px] text-string-navy/45 leading-relaxed">Generate questions from any document</p>
                        </div>
                        <span className="text-[10px] font-bold text-violet-500/70 uppercase tracking-wider">Try Now →</span>
                      </button>
                    </div>
                  </motion.div>
                )
              ) : (
                <div className="w-full h-full flex gap-4 overflow-hidden">
                  {/* PDF Page Selector Sidebar — visible in both edit and test mode
                      so students/teachers can navigate every page during a test run.
                      Page state (answers, connections) is preserved across navigation
                      via pageStateCacheRef snapshot/restore. */}
                  {isPdf && totalPages > 1 && (
                    <div className="w-48 flex flex-col gap-3 glass-panel p-3 rounded-2xl overflow-y-auto max-h-full">
                      <div className="flex items-center gap-2 mb-2 pb-2 border-b border-string-navy/10">
                        <Layout className="w-4 h-4 text-string-blue" />
                        <span className="text-xs font-bold text-string-navy uppercase tracking-wider">Pages</span>
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                          <button
                            key={pageNum}
                            onClick={() => handlePageChange(pageNum)}
                            className={`relative group aspect-[3/4] rounded-lg border-2 transition-all overflow-hidden
                              ${currentPage === pageNum 
                                ? 'border-string-blue ring-2 ring-string-blue/20 shadow-md' 
                                : 'border-transparent hover:border-string-blue/30 bg-white/30'}
                            `}
                          >
                            <div className="absolute inset-0 flex items-center justify-center bg-string-navy/5 group-hover:bg-transparent transition-colors">
                              <span className={`text-lg font-bold ${currentPage === pageNum ? 'text-string-blue' : 'text-string-navy/40'}`}>
                                {pageNum}
                              </span>
                            </div>
                            {currentPage === pageNum && (
                              <div className="absolute top-1 right-1">
                                <CheckCircle2 className="w-4 h-4 text-string-blue fill-white" />
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ═══ AI Question Manager Side Panel ═══ */}
                  {aiQuestions && !isTestMode && (
                    <AiQuestionManager
                      questions={aiQuestions}
                      removingIdx={removingQuestionIdx}
                      onDelete={deleteAiQuestion}
                      onMove={moveAiQuestion}
                      onAdd={addAiQuestion}
                      showAddForm={showAddQuestionForm}
                      setShowAddForm={setShowAddQuestionForm}
                    />
                  )}

                  <div className="flex-1 flex flex-col gap-4 overflow-hidden">
                    <div className="flex justify-between items-center glass-panel px-4 py-2.5 rounded-2xl no-print">
                      <div className="flex items-center gap-3 min-w-0 flex-1 mr-4">
                        <input
                          value={currentWorksheetName}
                          onChange={(e) => setCurrentWorksheetName(e.target.value)}
                          className="bg-transparent font-bold text-string-navy text-base outline-none border-b border-transparent focus:border-string-blue/40 px-1 min-w-0 flex-1 transition-colors"
                        />
                        {isPdf && (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-string-navy/4 rounded-lg text-[10px] font-bold text-string-navy/50 shrink-0">
                            <FileText className="w-3 h-3" />
                            <span>Page {currentPage} of {totalPages}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2 items-center">
                      <button
                        onClick={async () => {
                          const enteringTest = !isTestMode;
                          setIsTestMode(enteringTest);
                          setShowResults(false);
                          setShowCorrectAnswer(false);
                          setSelectedElementId(null);
                          setRevealedTF(new Set());
                          // When entering test mode on a multi-page PDF, pre-cache
                          // every page so the student can navigate to any page
                          // without waiting for AI re-analysis or re-rendering.
                          if (enteringTest && isPdf && totalPages > 1) {
                            await ensureAllPagesCached();
                          }
                        }}
                        className={`flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm transition-all duration-200
                          ${isTestMode ? 'bg-string-blue text-white shadow-md shadow-string-blue/20' : 'bg-white/60 text-string-navy hover:bg-white hover:shadow-sm'}
                        `}
                      >
                        {isTestMode ? <MousePointer2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                        <span>{isTestMode ? 'Back to Edit' : 'Test Mode'}</span>
                      </button>

                      <div className="w-px h-6 bg-string-navy/8 mx-0.5" />

                      {isTestMode ? (
                        <>
                          <button onClick={handleReset} className="p-2 rounded-xl bg-white/60 text-string-navy/60 hover:bg-white hover:text-string-navy hover:shadow-sm transition-all duration-200" title="Reset Answers">
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          {showResults && matchingData.lines.length > 0 && (
                            <button
                              onClick={() => setShowCorrectAnswer(prev => !prev)}
                              className={`flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm transition-all duration-200
                                ${showCorrectAnswer ? 'bg-[#22c55e] text-white shadow-md shadow-green-500/20' : 'bg-white/60 text-string-navy hover:bg-white hover:shadow-sm'}
                              `}
                              title={showCorrectAnswer ? 'Hide Correct Answer' : 'Show Correct Answer'}
                            >
                              {showCorrectAnswer ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              <span>{showCorrectAnswer ? 'Hide Answer' : 'Show Answer'}</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button onClick={handleDeleteSession} className="p-2 rounded-xl bg-red-500/6 text-red-400 hover:bg-red-500/12 hover:text-red-500 transition-all duration-200" title="Delete Session">
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {/* School name field — persisted to localStorage,
                              shown in the print header */}
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/60 hover:bg-white transition-all duration-200" title="School name (appears on printed worksheets)">
                            <School className="w-3.5 h-3.5 text-string-navy/40 shrink-0" />
                            <input
                              value={schoolName}
                              onChange={(e) => setSchoolName(e.target.value)}
                              placeholder="School name"
                              className="bg-transparent text-xs font-semibold text-string-navy outline-none w-28 placeholder:text-string-navy/30 placeholder:font-normal"
                            />
                          </div>
                          {/* Student print-with-answers permission toggle.
                              When ON, the shared link exposes a "Print with
                              Answers" button to students. When OFF, only the
                              blank "Print Worksheet" option is shown. */}
                          <button
                            onClick={() => setPrintAnswersAllowed(prev => !prev)}
                            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-bold transition-all duration-200
                              ${printAnswersAllowed
                                ? 'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15'
                                : 'bg-string-navy/5 text-string-navy/45 hover:bg-string-navy/10'}
                            `}
                            title={printAnswersAllowed
                              ? 'Students CAN print the answer key from the shared link. Click to disable.'
                              : 'Students CANNOT print the answer key. Click to allow it.'}
                          >
                            {printAnswersAllowed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            <span>Student Answers</span>
                          </button>
                          <button
                            onClick={handlePrintStudent}
                            className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-white/60 text-string-navy hover:bg-white hover:shadow-sm transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={elements.length === 0 && matchingData.lines.length === 0}
                            title="Print Student Version (blank answer spaces)"
                          >
                            <Printer className="w-4 h-4" />
                            <span>Print Student</span>
                          </button>
                          <button
                            onClick={handlePrintAnswerKey}
                            className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-emerald-500/8 text-emerald-700 hover:bg-emerald-500/15 hover:shadow-sm transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={elements.length === 0 && matchingData.lines.length === 0}
                            title="Print Answer Key (correct answers highlighted)"
                          >
                            <Printer className="w-4 h-4" />
                            <span>Print Key</span>
                          </button>
                          {/* Smart Layout — only available for Smart-Converted
                              (AI / manual) worksheets, where we have the
                              structured aiQuestions data needed to render the
                              75/25 split layout with answer sidebar. */}
                          {Array.isArray(aiQuestions) && aiQuestions.length > 0 && (
                            <button
                              onClick={handlePrintSmartLayout}
                              className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-string-pink/8 text-string-pink hover:bg-string-pink/15 hover:shadow-sm transition-all duration-200"
                              title="Smart Layout — print Smart-Converted file with sidebar answer key"
                            >
                              <Wand2 className="w-4 h-4" />
                              <span>Smart Layout</span>
                            </button>
                          )}
                          <button
                            onClick={saveWorksheet}
                            className="string-button-primary flex items-center gap-2 py-2 px-5 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            disabled={elements.length === 0 && matchingData.lines.length === 0}
                          >
                            <Save className="w-4 h-4" />
                            <span>Save</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div 
                    ref={containerRef}
                    className={`relative flex-1 glass-panel overflow-hidden shadow-2xl select-none flex items-center justify-center p-8
                      ${isTestMode ? 'cursor-default' : (activeTool === 'none' ? 'cursor-default' : 'cursor-crosshair')}
                    `}
                    onMouseLeave={() => {
                      setHoveredElementId(null);
                      if (isDrawing && (activeTool === 'trueFalse' || activeTool === 'circle' || activeTool === 'fill')) {
                        setIsDrawing(false);
                        setDrawStart(null);
                        setCurrentMousePos(null);
                      }
                    }}
                    onClick={handleCanvasClick}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                  >
                    {/* ═══════════════════════════════════════════════════════
                        PROFESSIONAL PRINT HEADER
                        Hidden on screen — only renders during window.print().
                        Variant decided by which "printing" flag is set.
                       ═══════════════════════════════════════════════════════ */}
                    {(printingStudent || printingModelAnswer) && (
                      <div className="print-header print-only">
                        {/* ── Brand row ── */}
                        <div className="print-header__brand-row">
                          <div className="print-header__brand">
                            <span className="print-header__logo-mark">S</span>
                            <div className="print-header__brand-text">
                              <span className="print-header__brand-name">
                                String <strong>Education</strong>
                              </span>
                              <span className="print-header__school-name">
                                {schoolName || '\u00A0'}
                              </span>
                            </div>
                          </div>
                          <div
                            className={`print-header__mode-badge ${
                              printingModelAnswer ? 'is-key' : 'is-student'
                            }`}
                          >
                            {printingModelAnswer ? 'Answer Key' : 'Student Version'}
                          </div>
                        </div>

                        {/* ── Worksheet title ──
                            Cleans any legacy "AI Generated" / "AI Worksheet"
                            prefixes from saved worksheets so the printed title
                            stays neutral ("Student Worksheet"). */}
                        <h1 className="print-header__title">
                          {(() => {
                            const cleaned = (currentWorksheetName || '')
                              .replace(/\bAI[\s-]?Generated\b/gi, '')
                              .replace(/\bGenerated by AI\b/gi, '')
                              .replace(/\bAI\s+Worksheet\b/gi, 'Student Worksheet')
                              .replace(/\s{2,}/g, ' ')
                              .trim();
                            return cleaned || 'Student Worksheet';
                          })()}
                        </h1>

                        {/* ── Student fields row ── */}
                        <div className="print-header__fields">
                          <div className="print-header__field">
                            <span className="print-header__field-label">Name</span>
                            <span className="print-header__field-line" />
                          </div>
                          <div className="print-header__field is-short">
                            <span className="print-header__field-label">Class</span>
                            <span className="print-header__field-line" />
                          </div>
                          <div className="print-header__field is-short">
                            <span className="print-header__field-label">Date</span>
                            <span className="print-header__field-line" />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="relative shadow-2xl bg-white print-canvas-wrap" style={{ aspectRatio: `${imageDimensions.width}/${imageDimensions.height}`, height: '100%' }}>
                      <img 
                        ref={imageRef} 
                        src={image} 
                        alt="Worksheet" 
                        className="w-full h-full object-contain pointer-events-none" 
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                        }}
                      />
                      
                      {/* Interactive Layer */}
                      <div className="absolute inset-0 pointer-events-none">
                      {elements.map((el) => renderInteractiveElement(el))}

                      {/* Anchor Circles — visible in both edit and test mode */}
                      {(matchingData.anchors || []).map(anchor => {
                        const isHovered = hoveredAnchorId === anchor.id;
                        const isActive = drawStartAnchorId === anchor.id;
                        const isPlaceMode = activeTool === 'matching' && matchingMode === 'place' && !isTestMode;
                        return (
                          <div
                            key={anchor.id}
                            className={`absolute z-30 ${isPlaceMode ? 'pointer-events-none' : 'pointer-events-auto'}`}
                            style={{
                              left: `${(anchor.x / 1000) * 100}%`,
                              top: `${(anchor.y / 1000) * 100}%`,
                              width: isPlaceMode ? '24px' : '70px',
                              height: isPlaceMode ? '24px' : '70px',
                              transform: 'translate(-50%, -50%)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: isPlaceMode ? 'default' : 'pointer',
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isTestMode || (activeTool === 'matching' && matchingMode === 'link')) {
                                handleCanvasClick(e as any);
                              }
                            }}
                            onMouseEnter={!isPlaceMode ? () => setHoveredAnchorId(anchor.id) : undefined}
                            onMouseLeave={!isPlaceMode ? () => setHoveredAnchorId(null) : undefined}
                          >
                            {/* Visible dot */}
                            <div
                              className={`rounded-full border-2 border-white transition-all duration-150
                                ${isActive ? 'scale-150 animate-pulse' : isHovered ? 'scale-125' : ''}
                              `}
                              style={{
                                width: '14px',
                                height: '14px',
                                backgroundColor: isActive ? '#ed3b91' : '#08b8fb',
                                boxShadow: isHovered || isActive ? '0 0 12px rgba(8,184,251,0.6)' : '0 1px 4px rgba(0,0,0,0.3)',
                                pointerEvents: isPlaceMode ? 'auto' : 'none',
                              }}
                              onMouseEnter={isPlaceMode ? () => setHoveredAnchorId(anchor.id) : undefined}
                              onMouseLeave={isPlaceMode ? () => setHoveredAnchorId(null) : undefined}
                            />
                          </div>
                        );
                      })}

                      {/* Anchor Delete Buttons (edit mode, place sub-mode only) */}
                      {!isTestMode && activeTool === 'matching' && matchingMode === 'place' && (matchingData.anchors || []).map(anchor => (
                        hoveredAnchorId === anchor.id && (
                          <button
                            key={`del-anchor-${anchor.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setMatchingData(prev => ({
                                ...prev,
                                anchors: (prev.anchors || []).filter(a => a.id !== anchor.id),
                                lines: prev.lines.filter(l => l.sourceId !== anchor.id && l.targetId !== anchor.id),
                              }));
                            }}
                            className="absolute p-0.5 bg-red-500 text-white rounded-full shadow-lg z-40 hover:scale-110 transition-transform pointer-events-auto"
                            style={{
                              left: `${(anchor.x / 1000) * 100}%`,
                              top: `${(anchor.y / 1000) * 100}%`,
                              transform: 'translate(4px, -14px)',
                            }}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )
                      ))}

                      {/* Teacher Answer Key Lines (edit mode only, hidden in test mode) */}
                      {!isTestMode && matchingData.lines.length > 0 && (
                        <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-15">
                          {matchingData.lines.map(line => (
                            <g key={line.id}>
                              <line
                                x1={`${(line.x1 / 1000) * 100}%`} y1={`${(line.y1 / 1000) * 100}%`}
                                x2={`${(line.x2 / 1000) * 100}%`} y2={`${(line.y2 / 1000) * 100}%`}
                                stroke="#08b8fb" strokeWidth="3" strokeLinecap="round" opacity="0.5"
                              />
                              {/* Delete line button at midpoint */}
                              <circle
                                cx={`${((line.x1 + line.x2) / 2 / 1000) * 100}%`}
                                cy={`${((line.y1 + line.y2) / 2 / 1000) * 100}%`}
                                r="8" fill="#ef4444" opacity="0" className="hover:opacity-100 transition-opacity cursor-pointer pointer-events-auto"
                                onClick={(e: any) => {
                                  e.stopPropagation();
                                  setMatchingData(prev => ({ ...prev, lines: prev.lines.filter(l => l.id !== line.id) }));
                                }}
                              />
                            </g>
                          ))}
                        </svg>
                      )}

                      {/* Matching line mark badges (edit mode) */}
                      {!isTestMode && matchingData.lines.map(line => (
                        <div
                          key={`mark-${line.id}`}
                          className="absolute z-40 pointer-events-auto no-print"
                          style={{
                            left: `${((line.x1 + line.x2) / 2 / 1000) * 100}%`,
                            top: `${((line.y1 + line.y2) / 2 / 1000) * 100}%`,
                            transform: 'translate(-50%, 8px)',
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="number"
                            min={1}
                            value={line.mark ?? 1}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value) || 1);
                              setMatchingData(prev => ({
                                ...prev,
                                lines: prev.lines.map(l => l.id === line.id ? { ...l, mark: val } : l),
                              }));
                            }}
                            className="w-7 h-5 text-[10px] font-bold text-center bg-string-blue text-white rounded-full border-2 border-white shadow-md outline-none appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            title="Points for this matching pair"
                          />
                        </div>
                      ))}

                      {/* Student Connections */}
                      {isTestMode && (
                        <>
                          <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-25">
                            {studentConnections.map(conn => {
                              const isCorrect = showResults && matchingData.lines.some(tl => linesMatch(conn, tl));
                              let color = '#08b8fb';
                              if (showResults && printingModelAnswer) color = '#08b8fb';
                              else if (showResults) color = isCorrect ? '#22c55e' : '#ef4444';
                              return (
                                <line
                                  key={conn.id}
                                  x1={`${(conn.x1 / 1000) * 100}%`} y1={`${(conn.y1 / 1000) * 100}%`}
                                  x2={`${(conn.x2 / 1000) * 100}%`} y2={`${(conn.y2 / 1000) * 100}%`}
                                  stroke={color} strokeWidth={printingModelAnswer ? "3" : "4"}
                                  strokeDasharray={showResults ? "0" : "8,8"}
                                  strokeLinecap="round"
                                  style={{ transition: 'stroke 0.5s ease, stroke-dasharray 0.4s ease' }}
                                />
                              );
                            })}

                            {/* Auto-Correction: dashed green for each unmatched teacher line (hide during print) */}
                            {showResults && !printingModelAnswer && (() => {
                              let corrIdx = 0;
                              return matchingData.lines.map(tl => {
                                const matched = studentConnections.some(c => linesMatch(c, tl));
                                if (matched) return null;
                                const delay = 0.3 + (corrIdx++) * 0.15;
                                return (
                                  <line
                                    key={`correction-${tl.id}`}
                                    x1={`${(tl.x1 / 1000) * 100}%`} y1={`${(tl.y1 / 1000) * 100}%`}
                                    x2={`${(tl.x2 / 1000) * 100}%`} y2={`${(tl.y2 / 1000) * 100}%`}
                                    stroke="#22c55e" strokeWidth="3" strokeDasharray="8,6" strokeLinecap="round"
                                    style={{ opacity: 0, animation: `correctionFadeIn 0.6s ease ${delay}s forwards` }}
                                  />
                                );
                              });
                            })()}

                            {/* Full Answer Key: all teacher lines as dashed green (hide during print) */}
                            {showResults && !printingModelAnswer && showCorrectAnswer && (() => {
                              return matchingData.lines.map(tl => {
                                const alreadyShown = !studentConnections.some(c => linesMatch(c, tl));
                                if (alreadyShown) return null;
                                return (
                                  <line
                                    key={`answer-${tl.id}`}
                                    x1={`${(tl.x1 / 1000) * 100}%`} y1={`${(tl.y1 / 1000) * 100}%`}
                                    x2={`${(tl.x2 / 1000) * 100}%`} y2={`${(tl.y2 / 1000) * 100}%`}
                                    stroke="#22c55e" strokeWidth="3" strokeDasharray="8,6" strokeLinecap="round"
                                    style={{ opacity: 0, animation: `correctionFadeIn 0.6s ease 0.2s forwards` }}
                                  />
                                );
                              });
                            })()}
                          </svg>

                          {/* Student Connection Delete Buttons */}
                          {!showResults && studentConnections.map(conn => (
                            <button
                              key={`del-${conn.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setStudentConnections(prev => prev.filter(c => c.id !== conn.id));
                              }}
                              className="absolute p-1 bg-red-500 text-white rounded-full shadow-lg z-40 hover:scale-110 transition-transform pointer-events-auto"
                              style={{
                                left: `${((conn.x1 + conn.x2) / 2 / 1000) * 100}%`,
                                top: `${((conn.y1 + conn.y2) / 2 / 1000) * 100}%`,
                                transform: 'translate(-50%, -50%)'
                              }}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          ))}
                        </>
                      )}

                      {/* Floating matching/linking line */}
                      {isDrawing && drawStart && currentMousePos && (activeTool === 'matching' || isTestMode) && (
                        <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-50">
                          <line
                            x1={`${(drawStart.x / 1000) * 100}%`} y1={`${(drawStart.y / 1000) * 100}%`}
                            x2={`${(currentMousePos.x / 1000) * 100}%`} y2={`${(currentMousePos.y / 1000) * 100}%`}
                            stroke="#08b8fb" strokeWidth="4" strokeDasharray="8,8" strokeLinecap="round" className="animate-pulse"
                          />
                        </svg>
                      )}

                      {/* Drawing Box Preview */}
                      {isDrawing && drawStart && currentMousePos && activeTool === 'trueFalse' && (
                        <div
                          className="absolute border-2 border-string-blue border-dashed bg-string-blue/10"
                          style={{
                            left: `${(Math.min(drawStart.x, currentMousePos.x) / 1000) * 100}%`,
                            top: `${(Math.min(drawStart.y, currentMousePos.y) / 1000) * 100}%`,
                            width: `${(Math.abs(drawStart.x - currentMousePos.x) / 1000) * 100}%`,
                            height: `${(Math.abs(drawStart.y - currentMousePos.y) / 1000) * 100}%`,
                          }}
                        />
                      )}

                      {/* Drawing Fill Box Preview — underline-style */}
                      {isDrawing && drawStart && currentMousePos && activeTool === 'fill' && (
                        <div
                          className="absolute border-0 border-b-2 border-dashed border-b-string-blue/60 bg-string-blue/5"
                          style={{
                            left: `${(Math.min(drawStart.x, currentMousePos.x) / 1000) * 100}%`,
                            top: `${(Math.min(drawStart.y, currentMousePos.y) / 1000) * 100}%`,
                            width: `${(Math.abs(drawStart.x - currentMousePos.x) / 1000) * 100}%`,
                            height: `${(Math.abs(drawStart.y - currentMousePos.y) / 1000) * 100}%`,
                          }}
                        />
                      )}

                      {/* Drawing Circle Preview */}
                      {isDrawing && drawStart && currentMousePos && activeTool === 'circle' && (
                        <div
                          className="absolute border-2 border-string-blue border-dashed bg-string-blue/10"
                          style={{
                            left: `${(Math.min(drawStart.x, currentMousePos.x) / 1000) * 100}%`,
                            top: `${(Math.min(drawStart.y, currentMousePos.y) / 1000) * 100}%`,
                            width: `${(Math.abs(drawStart.x - currentMousePos.x) / 1000) * 100}%`,
                            height: `${(Math.abs(drawStart.y - currentMousePos.y) / 1000) * 100}%`,
                            borderRadius: '50%',
                          }}
                        />
                      )}
                    </div>

                    {/* ═══════════════════════════════════════════════════════
                        PROFESSIONAL PRINT FOOTER (Section 3)
                        Hidden on screen — only renders during window.print().
                        position: fixed → repeats on every printed page.
                       ═══════════════════════════════════════════════════════ */}
                    {(printingStudent || printingModelAnswer) && (
                      <div className="print-footer print-only">
                        <span className="print-footer__brand">
                          String <strong>Education</strong>
                          {schoolName && <span className="print-footer__sep"> • </span>}
                          {schoolName && <span className="print-footer__school">{schoolName}</span>}
                        </span>
                        <span className="print-footer__page">Page <span className="print-footer__page-num" /></span>
                      </div>
                    )}

                    {(loading || pdfLoading) && (
                      <div className="absolute inset-0 bg-white/60 backdrop-blur-sm flex flex-col items-center justify-center gap-4 z-[100]">
                        <Loader2 className="w-12 h-12 text-string-blue animate-spin" />
                        <p className="font-bold text-string-navy animate-pulse">
                          {pdfLoading ? "Optimizing PDF for interaction..." : "Smart Analysis in Progress..."}
                        </p>
                      </div>
                    )}
                  </div>

                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Floating Finish FAB — appears when student has any interaction in test mode.
          For multi-page PDFs we also scan pageStateCacheRef so the FAB stays
          visible after the user navigates between pages. */}
      <AnimatePresence>
        {isTestMode && !showResults && (() => {
          if (Object.keys(userAnswers).length > 0) return true;
          if (Object.keys(mcSelections).length > 0) return true;
          if (studentConnections.length > 0) return true;
          if (isPdf && totalPages > 1) {
            for (const k of Object.keys(pageStateCacheRef.current)) {
              const c = pageStateCacheRef.current[Number(k)];
              if (!c) continue;
              if (Object.keys(c.userAnswers).length > 0) return true;
              if (Object.keys(c.mcSelections).length > 0) return true;
              if (c.studentConnections.length > 0) return true;
            }
          }
          return false;
        })() && (
          <motion.button
            initial={{ opacity: 0, scale: 0.5, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.5, y: 20 }}
            onClick={handleSubmit}
            className="fixed bottom-8 right-8 z-[100] bg-string-pink text-white font-bold px-7 py-3.5 rounded-2xl shadow-[0_8px_24px_rgba(237,59,145,0.35)] hover:shadow-[0_12px_32px_rgba(237,59,145,0.45)] hover:-translate-y-0.5 active:translate-y-0 active:shadow-lg transition-all duration-200 flex items-center gap-2.5 text-sm no-print"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>Finish</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Results Summary Panel */}
      <AnimatePresence>
        {showResults && score && isTestMode && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="relative z-10 mx-4 mb-4 no-print"
          >
            <div className="glass-panel rounded-2xl p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${score.total > 0 && score.correct / score.total >= 0.7 ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
                  {score.total > 0 && score.correct / score.total >= 0.7 ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <RotateCcw className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <p className="font-bold text-base text-string-navy">
                    {score.total > 0 && score.correct / score.total >= 0.7 ? 'Great job!' : 'Keep practicing!'}
                  </p>
                  <p className="text-sm text-string-navy/50">
                    {score.correct}/{score.total} correct ({score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0}%)
                  </p>
                </div>
              </div>
              <button onClick={handleReset} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-string-blue/8 text-string-blue font-semibold text-sm hover:bg-string-blue/15 transition-colors duration-200">
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="relative z-10 py-3 text-center no-print">
        <p className="text-[9px] font-semibold uppercase tracking-[0.25em] text-string-navy/30">&copy; String Education</p>
      </footer>

      {/* Share Dialog */}
      <AnimatePresence>
        {showShareDialog && savedShareCode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center"
            onClick={() => setShowShareDialog(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white rounded-2xl p-7 max-w-md w-full mx-4 shadow-[0_8px_32px_rgba(9,30,66,0.12),0_2px_8px_rgba(9,30,66,0.06)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3.5 mb-5">
                <div className="w-11 h-11 bg-emerald-50 rounded-xl flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-string-navy">Worksheet Saved!</h3>
                  <p className="text-sm text-string-navy/50">Share this link with your students</p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-2.5 bg-slate-50/80 rounded-xl border border-string-border">
                <Link2 className="w-4 h-4 text-string-blue shrink-0 ml-1" />
                <input
                  readOnly
                  value={`${window.location.origin}?share=${savedShareCode}`}
                  className="flex-1 bg-transparent text-sm text-string-navy font-mono outline-none min-w-0"
                />
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}?share=${savedShareCode}`);
                    setLinkCopied(true);
                    setTimeout(() => setLinkCopied(false), 2000);
                  }}
                  className={`p-2 rounded-xl transition-all duration-200 shrink-0 ${linkCopied ? 'bg-emerald-500 text-white' : 'bg-string-blue text-white hover:bg-string-blue/90 shadow-sm'}`}
                  title="Copy link"
                >
                  {linkCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex gap-3 mt-5">
                <button
                  onClick={() => { setShowShareDialog(false); setView('gallery'); }}
                  className="flex-1 py-2.5 rounded-xl bg-string-blue/8 text-string-blue font-semibold text-sm hover:bg-string-blue/15 transition-colors duration-200"
                >
                  Go to Gallery
                </button>
                <button
                  onClick={() => setShowShareDialog(false)}
                  className="flex-1 string-button-primary py-2.5 text-sm"
                >
                  Keep Editing
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ═══════════════════════════════════════════════════════════
           AI CONFIGURATION MODAL
           ═══════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {aiShowConfig && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
          >
            {/* Backdrop */}
            <div className="absolute inset-0 bg-string-navy/30 backdrop-blur-md" onClick={() => { setAiShowConfig(false); setAiFile(null); setAiFilePreview(null); }} />

            {/* Modal */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="relative bg-white/90 backdrop-blur-2xl border border-white/60 rounded-3xl shadow-[0_24px_80px_rgba(9,30,66,0.15)] w-full max-w-md overflow-hidden"
            >
              {/* Header gradient bar */}
              <div className="h-1.5 bg-gradient-to-r from-violet-500 via-string-pink to-string-blue" />

              <div className="p-8">
                {/* Header */}
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500/20 to-string-pink/10 flex items-center justify-center">
                    <Wand2 className="w-6 h-6 text-violet-500" />
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-string-navy">Configure AI Magic</h3>
                    <p className="text-sm text-string-navy/45">Set up your worksheet generation</p>
                  </div>
                  <button onClick={() => { setAiShowConfig(false); setAiFile(null); setAiFilePreview(null); }} className="ml-auto p-2 rounded-xl hover:bg-slate-100 transition-colors">
                    <X className="w-5 h-5 text-string-navy/40" />
                  </button>
                </div>

                {/* File preview badge */}
                {aiFile && (
                  <div className="flex items-center gap-3 p-3 bg-violet-50/50 rounded-xl border border-violet-200/30 mb-6">
                    <FileText className="w-5 h-5 text-violet-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-string-navy truncate">{aiFile.name}</p>
                      <p className="text-xs text-string-navy/40">{(aiFile.size / 1024).toFixed(1)} KB</p>
                    </div>
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 ml-auto" />
                  </div>
                )}

                {/* Configuration form */}
                <div className="space-y-5">
                  {/* Number of Questions */}
                  <div>
                    <label className="block text-sm font-bold text-string-navy mb-2">How many questions?</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={aiNumQuestions}
                        onChange={(e) => setAiNumQuestions(Math.max(1, Math.min(20, parseInt(e.target.value) || 1)))}
                        className="string-input w-full text-center text-lg font-bold"
                      />
                      <span className="text-sm text-string-navy/40 whitespace-nowrap">1 – 20</span>
                    </div>
                  </div>

                  {/* Total Marks */}
                  <div>
                    <label className="block text-sm font-bold text-string-navy mb-2">Total marks for worksheet</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={aiTotalMarks}
                        onChange={(e) => setAiTotalMarks(Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                        className="string-input w-full text-center text-lg font-bold"
                      />
                      <span className="text-sm text-string-navy/40 whitespace-nowrap">marks</span>
                    </div>
                  </div>

                  {/* Difficulty Level */}
                  <div>
                    <label className="block text-sm font-bold text-string-navy mb-2">Difficulty Level</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['easy', 'medium', 'hard'] as const).map((level) => (
                        <button
                          key={level}
                          onClick={() => setAiDifficulty(level)}
                          className={`py-2.5 px-4 rounded-xl text-sm font-bold transition-all duration-200 ${
                            aiDifficulty === level
                              ? level === 'easy' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25'
                                : level === 'medium' ? 'bg-string-blue text-white shadow-lg shadow-string-blue/25'
                                : 'bg-string-pink text-white shadow-lg shadow-string-pink/25'
                              : 'bg-slate-50 text-string-navy/60 hover:bg-slate-100'
                          }`}
                        >
                          {level.charAt(0).toUpperCase() + level.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Generate button */}
                <button
                  onClick={handleAiGenerate}
                  className="w-full mt-8 py-4 bg-gradient-to-r from-violet-500 to-string-pink text-white font-bold text-base rounded-2xl shadow-lg hover:shadow-[0_12px_40px_rgba(139,92,246,0.35)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 flex items-center justify-center gap-3"
                >
                  <Wand2 className="w-5 h-5" />
                  Generate Magic
                  <Sparkles className="w-5 h-5" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ═══════════════════════════════════════════════════════════
           AI PROCESSING ANIMATION
           ═══════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {aiGenerating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10001] flex items-center justify-center p-4"
          >
            <div className="absolute inset-0 bg-string-navy/40 backdrop-blur-lg" />

            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-white/95 backdrop-blur-2xl rounded-3xl shadow-[0_24px_80px_rgba(9,30,66,0.2)] w-full max-w-sm p-10 text-center"
            >
              {/* Animated magic icon */}
              <div className="relative w-24 h-24 mx-auto mb-6">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-0 rounded-full border-2 border-dashed border-violet-300/40"
                />
                <motion.div
                  animate={{ rotate: -360 }}
                  transition={{ duration: 5, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-2 rounded-full border-2 border-dashed border-string-pink/30"
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <motion.div
                    animate={{ scale: [1, 1.2, 1] }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    <Brain className="w-10 h-10 text-violet-500" />
                  </motion.div>
                </div>
                {/* Floating sparkles */}
                {[0, 1, 2, 3].map((i) => (
                  <motion.div
                    key={i}
                    className="absolute w-2 h-2 rounded-full"
                    style={{
                      background: i % 2 === 0 ? '#ed3b91' : '#08b8fb',
                      top: '50%', left: '50%',
                    }}
                    animate={{
                      x: [0, Math.cos(i * Math.PI / 2) * 45],
                      y: [0, Math.sin(i * Math.PI / 2) * 45],
                      opacity: [0, 1, 0],
                      scale: [0, 1, 0],
                    }}
                    transition={{
                      duration: 1.5,
                      repeat: Infinity,
                      delay: i * 0.3,
                      ease: 'easeOut',
                    }}
                  />
                ))}
              </div>

              <h3 className="text-xl font-extrabold text-string-navy mb-2">AI is working its magic...</h3>
              <p className="text-sm text-string-navy/45 mb-6">Analyzing your content and generating questions</p>

              {/* Progress bar */}
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-gradient-to-r from-violet-500 to-string-pink rounded-full"
                  initial={{ width: '0%' }}
                  animate={{ width: `${Math.min(aiProgress, 100)}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>
              <p className="text-xs text-string-navy/30 mt-2 font-medium">{Math.round(Math.min(aiProgress, 100))}% complete</p>

              {/* Stage labels */}
              <div className="mt-4 flex flex-col gap-1.5">
                <motion.p animate={{ opacity: aiProgress > 10 ? 1 : 0.3 }} className="text-xs text-string-navy/50 flex items-center gap-2 justify-center">
                  {aiProgress > 30 ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Loader2 className="w-3.5 h-3.5 text-violet-400 animate-spin" />}
                  Reading document content
                </motion.p>
                <motion.p animate={{ opacity: aiProgress > 40 ? 1 : 0.3 }} className="text-xs text-string-navy/50 flex items-center gap-2 justify-center">
                  {aiProgress > 70 ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : aiProgress > 40 ? <Loader2 className="w-3.5 h-3.5 text-violet-400 animate-spin" /> : <div className="w-3.5 h-3.5" />}
                  Generating {aiNumQuestions} questions
                </motion.p>
                <motion.p animate={{ opacity: aiProgress > 80 ? 1 : 0.3 }} className="text-xs text-string-navy/50 flex items-center gap-2 justify-center">
                  {aiProgress > 95 ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : aiProgress > 80 ? <Loader2 className="w-3.5 h-3.5 text-violet-400 animate-spin" /> : <div className="w-3.5 h-3.5" />}
                  Building interactive worksheet
                </motion.p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
