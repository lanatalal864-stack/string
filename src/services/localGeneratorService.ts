/* ═══════════════════════════════════════════════════════════════
   LOCAL WORKSHEET GENERATOR — No external APIs required
   Parses extracted text and generates interactive questions
   entirely in the browser.
   ═══════════════════════════════════════════════════════════════ */

export interface MatchingPair {
  /** Stable ID — used to verify the student's connection regardless of
   *  the visual position of the right-hand item. Optional for backwards
   *  compat with templates that omit it; assignPairIds() fills it in. */
  id?: string;
  sideA: string;
  sideB: string;
}

export interface LocalGeneratedQuestion {
  type: 'fill_in_the_blank' | 'multiple_choice' | 'true_false' | 'matching';
  question: string;
  answer: string;
  options?: string[];
  /** Matching pairs (for type === 'matching') */
  pairs?: MatchingPair[];
  /** Display order of pair IDs in the RIGHT column (sideB).
   *  When set, the right column is rendered in this shuffled order so the
   *  student must actively match — items don't appear opposite their answer. */
  shuffledOrder?: string[];
  /** Keywords used for AI auto-grading of short-answer questions */
  keywords?: string[];
  mark: number;
  difficulty?: 'easy' | 'medium' | 'hard';
}

/* ═══════════════════════════════════════════════════════════════
   FISHER-YATES SHUFFLE — for the matching question right column
   ═══════════════════════════════════════════════════════════════ */

/** Generic Fisher-Yates (Knuth) shuffle. Returns a new array; never mutates
 *  the input. Time O(n), unbiased uniform permutation. */
export function fisherYatesShuffle<T>(arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Ensure every pair has a stable, unique ID. Mutates a copy and returns it. */
export function assignPairIds(pairs: MatchingPair[], seed = ''): MatchingPair[] {
  const stamp = Date.now().toString(36);
  return pairs.map((p, i) => ({
    ...p,
    id: p.id || `pair-${seed || stamp}-${i}`,
  }));
}

/** Build a shuffled order of pair IDs for the RIGHT column display.
 *  Guarantees that NO right-hand item lines up directly opposite its
 *  correct left-hand counterpart (when len ≥ 2). Re-rolls up to a few
 *  times — falls back to a single swap if the shuffle keeps producing
 *  the identity permutation. */
export function buildShuffledRightOrder(pairs: MatchingPair[]): string[] {
  const ids = pairs.map(p => p.id!).filter(Boolean);
  if (ids.length < 2) return ids;

  const isIdentity = (order: string[]) => order.every((id, i) => id === ids[i]);

  for (let attempt = 0; attempt < 8; attempt++) {
    const shuffled = fisherYatesShuffle(ids);
    if (!isIdentity(shuffled)) return shuffled;
  }
  // Fallback — swap the first two so we never return identity
  const fallback = ids.slice();
  [fallback[0], fallback[1]] = [fallback[1], fallback[0]];
  return fallback;
}

export interface LocalGenerationConfig {
  numQuestions: number;
  totalMarks: number;
  difficulty: 'easy' | 'medium' | 'hard';
}

/* ── Utility helpers ── */

/** Clean up a sentence: trim, capitalize, ensure it ends with punctuation. */
function cleanSentence(s: string): string {
  let t = s.trim().replace(/\s+/g, ' ');
  if (!t) return t;
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (!/[.?!]$/.test(t)) t += '.';
  return t;
}

/** Split raw text into meaningful sentences. */
function splitIntoSentences(text: string): string[] {
  // Split on period/question-mark/exclamation followed by space or newline
  const raw = text
    .replace(/\n+/g, ' ')
    .split(/(?<=[.?!])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 20 && s.split(' ').length >= 4);
  return raw;
}

/** Pick the most "important" word in a sentence for blanking out. */
function pickKeyWord(sentence: string): string | null {
  // Skip common stop-words and very short words
  const stopWords = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'shall', 'can', 'need', 'dare', 'ought',
    'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from',
    'as', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
    'between', 'out', 'off', 'over', 'under', 'again', 'further', 'then',
    'once', 'here', 'there', 'when', 'where', 'why', 'how', 'all', 'each',
    'every', 'both', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
    'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just',
    'because', 'but', 'and', 'or', 'if', 'while', 'that', 'this', 'these',
    'those', 'it', 'its', 'he', 'she', 'they', 'them', 'his', 'her',
    'their', 'we', 'our', 'you', 'your', 'i', 'my', 'me', 'which', 'who',
    'whom', 'what', 'also', 'about', 'up', 'down', 'much', 'many',
  ]);

  const words = sentence
    .replace(/[^a-zA-Z\s'-]/g, '')
    .split(/\s+/)
    .filter(w => w.length >= 4 && !stopWords.has(w.toLowerCase()));

  if (words.length === 0) return null;

  // Prefer longer, less common words — take from the middle-to-end of the sentence
  // (subject/key-info tends to appear there)
  const candidates = words.filter(w => w.length >= 5);
  const pool = candidates.length > 0 ? candidates : words;

  // Pick from the second half of candidates for more meaningful words
  const idx = Math.min(Math.floor(pool.length * 0.6), pool.length - 1);
  return pool[idx];
}

/** Generate a wrong but plausible option by shuffling/modifying text. */
function generateDistractors(answer: string, allWords: string[]): string[] {
  const distractors: string[] = [];
  const usedLower = new Set([answer.toLowerCase()]);

  // Strategy 1: Pick words of similar length from the text
  const similarWords = allWords
    .filter(w =>
      w.length >= 3 &&
      Math.abs(w.length - answer.length) <= 3 &&
      !usedLower.has(w.toLowerCase()) &&
      w.toLowerCase() !== answer.toLowerCase()
    );

  // Shuffle
  for (let i = similarWords.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [similarWords[i], similarWords[j]] = [similarWords[j], similarWords[i]];
  }

  for (const w of similarWords) {
    if (distractors.length >= 3) break;
    if (!usedLower.has(w.toLowerCase())) {
      distractors.push(w);
      usedLower.add(w.toLowerCase());
    }
  }

  // Strategy 2: If not enough, generate simple variants
  const fallbacks = ['None of the above', 'All of the above', 'Cannot be determined'];
  for (const fb of fallbacks) {
    if (distractors.length >= 3) break;
    if (!usedLower.has(fb.toLowerCase())) {
      distractors.push(fb);
      usedLower.add(fb.toLowerCase());
    }
  }

  return distractors.slice(0, 3);
}

/** Shuffle an array in place (Fisher-Yates). */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ═══════════════════════════════════════════════════════════════
   MAIN GENERATION FUNCTION
   ═══════════════════════════════════════════════════════════════ */

export function generateQuestionsLocally(
  rawText: string,
  config: LocalGenerationConfig,
  onProgress?: (pct: number) => void
): LocalGeneratedQuestion[] {
  const { numQuestions, totalMarks, difficulty } = config;

  // 1. Parse text into sentences
  const sentences = splitIntoSentences(rawText);
  if (sentences.length === 0) {
    throw new Error('Could not extract enough text to generate questions. Please upload a document with more readable content.');
  }

  // Collect a vocabulary pool for distractors
  const allWords = rawText
    .replace(/[^a-zA-Z\s'-]/g, '')
    .split(/\s+/)
    .filter(w => w.length >= 4);
  const uniqueWords = [...new Set(allWords.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))];

  // 2. Distribute marks
  const baseMarks = Math.floor(totalMarks / numQuestions);
  let remainder = totalMarks - baseMarks * numQuestions;

  // 3. Decide question type distribution based on difficulty
  //    Easy: more fill-in-blank (simple recall)
  //    Medium: balanced mix
  //    Hard: more MC and T/F (reasoning)
  const typeDistribution: Array<'fill_in_the_blank' | 'multiple_choice' | 'true_false'> = [];
  for (let i = 0; i < numQuestions; i++) {
    const r = i % 5; // cycle through patterns
    if (difficulty === 'easy') {
      typeDistribution.push(r < 3 ? 'fill_in_the_blank' : r < 4 ? 'multiple_choice' : 'true_false');
    } else if (difficulty === 'medium') {
      typeDistribution.push(r < 2 ? 'fill_in_the_blank' : r < 4 ? 'multiple_choice' : 'true_false');
    } else {
      typeDistribution.push(r < 1 ? 'fill_in_the_blank' : r < 3 ? 'multiple_choice' : 'true_false');
    }
  }

  // 4. Generate questions
  const questions: LocalGeneratedQuestion[] = [];
  const usedSentenceIdxs = new Set<number>();

  for (let qi = 0; qi < numQuestions; qi++) {
    onProgress?.(Math.round(((qi + 1) / numQuestions) * 100));

    const mark = baseMarks + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;

    const qType = typeDistribution[qi];

    // Pick a sentence (prefer unused ones, cycle if needed)
    let sentIdx = -1;
    for (let attempt = 0; attempt < sentences.length; attempt++) {
      const candidate = (qi * 3 + attempt) % sentences.length;
      if (!usedSentenceIdxs.has(candidate)) {
        sentIdx = candidate;
        usedSentenceIdxs.add(candidate);
        break;
      }
    }
    if (sentIdx === -1) {
      // All used — pick round-robin
      sentIdx = qi % sentences.length;
    }

    const sentence = cleanSentence(sentences[sentIdx]);

    if (qType === 'fill_in_the_blank') {
      const keyWord = pickKeyWord(sentence);
      if (keyWord) {
        // Replace the keyword with a blank
        const blanked = sentence.replace(
          new RegExp(`\\b${keyWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
          '______'
        );
        questions.push({
          type: 'fill_in_the_blank',
          question: blanked,
          answer: keyWord,
          mark,
        });
      } else {
        // Fallback: make it a true/false
        questions.push({
          type: 'true_false',
          question: sentence,
          answer: 'true',
          mark,
        });
      }
    } else if (qType === 'multiple_choice') {
      const keyWord = pickKeyWord(sentence);
      if (keyWord) {
        const blanked = sentence.replace(
          new RegExp(`\\b${keyWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
          '______'
        );
        const distractors = generateDistractors(keyWord, uniqueWords);
        const options = shuffle([keyWord, ...distractors]);
        questions.push({
          type: 'multiple_choice',
          question: `Fill in the blank: ${blanked}`,
          answer: keyWord,
          options,
          mark,
        });
      } else {
        // Fallback: true/false
        questions.push({
          type: 'true_false',
          question: sentence,
          answer: 'true',
          mark,
        });
      }
    } else {
      // true_false — the sentence is presented as a statement
      questions.push({
        type: 'true_false',
        question: sentence,
        answer: 'true', // Since it's from the actual text, it's true
        mark,
      });
    }
  }

  return questions;
}
