import React, { useState, useRef, useEffect } from 'react';
import { CheckCircle2, RotateCcw, Sparkles, Loader2, X, Eye, EyeOff, Printer } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WorksheetElement } from './services/geminiService';
import { MatchingAnchor, TeacherLine, MatchingData, StudentConnection, migrateMatchingElements } from './types';

// One renderable page in the student view. For legacy single-page
// worksheets `pages` collapses to a single entry; for multi-page PDFs
// it carries every sheet so the student can scroll through them all.
interface StudentPage {
  pageNum: number;            // 1-based page index
  image: string;              // base64 data URL
  dimensions: { width: number; height: number };
  elements: InteractiveElement[];
  matching: MatchingData;
}

/* ── Floating educational doodle shapes (shared design system) ── */
const DOODLE_SHAPES = [
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(30 12 12)"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7V5h12v2"/><path d="M9 5v14"/><path d="M14 19h7"/><path d="M17.5 13l3.5 6"/><path d="M17.5 13L14 19"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>,
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/></svg>,
];
const SHAPE_COLORS = [
  'rgba(237, 59, 145, 0.07)', 'rgba(8, 184, 251, 0.07)',
  'rgba(9, 30, 66, 0.04)',    'rgba(16, 185, 129, 0.06)',
  'rgba(237, 59, 145, 0.05)', 'rgba(8, 184, 251, 0.05)',
];
const FLOATING_SHAPES = Array.from({ length: 18 }, (_, i) => ({
  shapeIdx: i % DOODLE_SHAPES.length,
  colorIdx: i % SHAPE_COLORS.length,
  size: 18 + (i * 7) % 22,
  left: ((i * 37 + 13) % 96) + 2,
  startY: 100 + (i * 23) % 40,
  duration: 25 + (i * 11) % 35,
  delay: (i * 3.7) % 20,
}));

function AnimatedBackground({ mode }: { mode?: 'fixed' | 'absolute' }) {
  const pos = mode === 'absolute' ? 'absolute' : 'fixed';
  return (
    <div className={`${pos} inset-0 z-0 overflow-hidden print-bg-hide`} aria-hidden="true">
      <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-white to-blue-50/30" />
      <div className="absolute top-0 right-0 w-[600px] h-[600px] rounded-full bg-string-pink/[0.03] blur-3xl" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] rounded-full bg-string-blue/[0.04] blur-3xl" />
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

interface InteractiveElement extends WorksheetElement {
  id: string;
  isCorrect?: boolean;
  Group_ID?: string;
  shape?: 'rect' | 'circle';
  mark?: number;  // question weight (defaults to 1)
}

interface StudentViewProps {
  shareCode: string;
}

export default function StudentView({ shareCode }: StudentViewProps) {
  const [worksheetName, setWorksheetName] = useState('');
  // Pages: source of truth. Single-page worksheets collapse to one entry.
  const [pages, setPages] = useState<StudentPage[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({}); // fill_in_the_blank only
  const [mcSelections, setMcSelections] = useState<Record<string, string>>({}); // Group_ID → selected element ID
  // Per-page student connections — keyed by 1-based page number
  const [studentConnectionsByPage, setStudentConnectionsByPage] = useState<Record<number, StudentConnection[]>>({});
  // Per-page natural image dimensions, captured after each <img> loads
  const [imageDimensionsByPage, setImageDimensionsByPage] = useState<Record<number, { width: number; height: number }>>({});
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{x: number; y: number} | null>(null);
  // Page that the in-progress connection belongs to (anchors can only pair within one page)
  const [drawingPageNum, setDrawingPageNum] = useState<number | null>(null);
  const [currentMousePos, setCurrentMousePos] = useState<{x: number; y: number} | null>(null);
  const [drawStartAnchorId, setDrawStartAnchorId] = useState<string | null>(null);
  const [hoveredAnchorId, setHoveredAnchorId] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [score, setScore] = useState<{correct: number; total: number} | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Student name gate + server submission
  const [studentName, setStudentName] = useState('');
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const [worksheetId, setWorksheetId] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [submissionSent, setSubmissionSent] = useState(false);
  const [submissionError, setSubmissionError] = useState(false);
  const [printingModelAnswer, setPrintingModelAnswer] = useState(false);
  // Blank-print mode (Print Worksheet) — student wants a clean copy to fill in
  const [printingStudent, setPrintingStudent] = useState(false);
  // Permission flag from teacher: when false, the "Print with Answers" button
  // is hidden from students. Defaults to true for legacy worksheets.
  const [printAnswersAllowed, setPrintAnswersAllowed] = useState<boolean>(true);

  // Per-page <img> refs so getNormalizedCoords can map mouse → image space per page
  const pageImageRefs = useRef<Map<number, HTMLImageElement | null>>(new Map());

  // Aggregated helpers used by header / FAB / submit logic
  const hasAnyMatching: boolean = pages.some((p: StudentPage) => p.matching.lines.length > 0);
  let totalConnectionCount = 0;
  for (const k of Object.keys(studentConnectionsByPage)) {
    totalConnectionCount += (studentConnectionsByPage[Number(k)] || []).length;
  }

  useEffect(() => {
    fetchWorksheet();
  }, [shareCode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDrawing) {
          setIsDrawing(false);
          setDrawStart(null);
          setCurrentMousePos(null);
          setDrawStartAnchorId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawing]);

  // Find the nearest anchor circle to a given (x,y) coordinate within a single page
  const findNearestAnchor = (
    matching: MatchingData,
    x: number,
    y: number,
    threshold = 40,
  ): MatchingAnchor | null => {
    const anchors = matching.anchors || [];
    let best: { anchor: MatchingAnchor; dist: number } | null = null;
    for (const anchor of anchors) {
      const d = Math.sqrt((x - anchor.x) ** 2 + (y - anchor.y) ** 2);
      if (d < threshold && (!best || d < best.dist)) {
        best = { anchor, dist: d };
      }
    }
    return best ? best.anchor : null;
  };

  // ID-based line matching with coordinate fallback
  const linesMatch = (student: StudentConnection, teacher: TeacherLine, threshold = 30): boolean => {
    if (student.sourceId && student.targetId && teacher.sourceId && teacher.targetId) {
      const idMatch1 = student.sourceId === teacher.sourceId && student.targetId === teacher.targetId;
      const idMatch2 = student.sourceId === teacher.targetId && student.targetId === teacher.sourceId;
      return idMatch1 || idMatch2;
    }
    const dist = (ax: number, ay: number, bx: number, by: number) =>
      Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
    const match1 = dist(student.x1, student.y1, teacher.x1, teacher.y1) < threshold
                 && dist(student.x2, student.y2, teacher.x2, teacher.y2) < threshold;
    const match2 = dist(student.x1, student.y1, teacher.x2, teacher.y2) < threshold
                 && dist(student.x2, student.y2, teacher.x1, teacher.y1) < threshold;
    return match1 || match2;
  };

  // Ensure every MC element has a Group_ID (safety net for old saved worksheets)
  const ensureMcGroupIds = (els: InteractiveElement[]): InteractiveElement[] => {
    const Y_THRESHOLD = 15;
    const result: InteractiveElement[] = [];
    for (const el of els) {
      if (el.element_type === 'multiple_choice' && !el.Group_ID) {
        const [elX, elY, elW] = el.coordinates;
        const nearby = result.find(r => {
          if (r.element_type !== 'multiple_choice' || !r.Group_ID) return false;
          const yClose = Math.abs(r.coordinates[1] - elY) < Y_THRESHOLD;
          if (!yClose) return false;
          // Also check X proximity — options in the same group are adjacent
          const rRight = r.coordinates[0] + r.coordinates[2];
          const gap = Math.abs(elX - rRight);
          const rCenterX = r.coordinates[0] + r.coordinates[2] / 2;
          const elCenterX = elX + elW / 2;
          const centerDist = Math.abs(rCenterX - elCenterX);
          return gap < 80 || centerDist < 120;
        });
        result.push({ ...el, Group_ID: nearby?.Group_ID || `row-${el.id}` });
      } else {
        result.push(el);
      }
    }
    return result;
  };

  const fetchWorksheet = async () => {
    try {
      const res = await fetch(`/api/worksheets/share/${shareCode}`);
      if (!res.ok) throw new Error('not found');
      const data = await res.json();
      setWorksheetName(data.name);
      setWorksheetId(data.id);
      // Teacher permission flag — defaults to true for legacy worksheets
      setPrintAnswersAllowed(data.layout?.printAnswersAllowed !== false);

      // Build a per-page list. Element / Group IDs are namespaced by page so
      // they cannot collide across pages, even on legacy worksheets.
      const buildPage = (
        rawElements: any[],
        rawMatching: any,
        image: string,
        dimensions: { width: number; height: number },
        pageNum: number,
      ): StudentPage => {
        const withIds = (rawElements || []).map((el: any, i: number) => ({
          ...el,
          id: `student-p${pageNum}-${i}`,
        }));
        const migrated = migrateMatchingElements(withIds, rawMatching);
        const namespaced = migrated.elements.map((el: any) => ({
          ...el,
          Group_ID: el.Group_ID ? `p${pageNum}-${el.Group_ID}` : el.Group_ID,
        }));
        return {
          pageNum,
          image,
          dimensions,
          elements: ensureMcGroupIds(namespaced),
          matching: migrated.matching,
        };
      };

      const savedPages = data.layout?.pages;
      if (Array.isArray(savedPages) && savedPages.length > 0) {
        // Multi-page worksheet (or any worksheet saved with the new schema)
        const loaded: StudentPage[] = savedPages.map((pg: any, idx: number) =>
          buildPage(
            pg.elements || [],
            pg.matching,
            pg.image,
            pg.dimensions || { width: 1, height: 1 },
            idx + 1,
          )
        );
        setPages(loaded);
      } else {
        // Legacy single-page worksheet — fall back to top-level image/elements
        setPages([
          buildPage(
            data.layout.elements,
            data.layout.matching,
            data.image,
            { width: 1, height: 1 },
            1,
          ),
        ]);
      }
    } catch {
      setError('This worksheet could not be found. The link may be invalid or expired.');
    } finally {
      setLoading(false);
    }
  };

  const getNormalizedCoords = (e: React.MouseEvent | MouseEvent, pageNum: number) => {
    const img = pageImageRefs.current.get(pageNum);
    if (!img) return { x: 0, y: 0 };
    const rect = img.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 1000;
    return { x, y };
  };

  const handleCanvasClick = (e: React.MouseEvent, page: StudentPage) => {
    if (showResults) return;
    if ((page.matching.anchors || []).length === 0) return;
    const { x, y } = getNormalizedCoords(e, page.pageNum);

    // Snap-to-anchor (within this page only)
    const anchor = findNearestAnchor(page.matching, x, y);
    if (!anchor) return; // must click on an anchor

    // First click — or click started on a different page → restart
    if (!drawStart || drawingPageNum !== page.pageNum) {
      setDrawStart({ x: anchor.x, y: anchor.y });
      setDrawStartAnchorId(anchor.id);
      setDrawingPageNum(page.pageNum);
      setIsDrawing(true);
      setCurrentMousePos({ x: anchor.x, y: anchor.y });
      return;
    }

    // Same dot clicked again → cancel selection
    if (anchor.id === drawStartAnchorId) {
      setDrawStart(null);
      setIsDrawing(false);
      setCurrentMousePos(null);
      setDrawStartAnchorId(null);
      setDrawingPageNum(null);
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
    // Different column → draw connection on this page
    const newConn: StudentConnection = {
      id: `conn-${Date.now()}`,
      x1: drawStart.x, y1: drawStart.y,
      x2: anchor.x, y2: anchor.y,
      sourceId: drawStartAnchorId || undefined,
      targetId: anchor.id,
    };
    setStudentConnectionsByPage(prev => ({
      ...prev,
      [page.pageNum]: [...(prev[page.pageNum] || []), newConn],
    }));
    setDrawStart(null);
    setIsDrawing(false);
    setCurrentMousePos(null);
    setDrawStartAnchorId(null);
    setDrawingPageNum(null);
  };

  const handleMouseMove = (e: React.MouseEvent, page: StudentPage) => {
    const coords = getNormalizedCoords(e, page.pageNum);
    if (isDrawing && drawingPageNum === page.pageNum) {
      setCurrentMousePos(coords);
    }
    // Anchor hover highlight (scoped to this page's anchors)
    if ((page.matching.anchors || []).length > 0 && !showResults) {
      const anchor = findNearestAnchor(page.matching, coords.x, coords.y);
      setHoveredAnchorId(anchor ? anchor.id : null);
    } else if (hoveredAnchorId) {
      setHoveredAnchorId(null);
    }
  };

  const handleSubmit = () => {
    let correct = 0;
    let total = 0;

    // Aggregate scoring across every page
    pages.forEach(page => {
      const pageConns = studentConnectionsByPage[page.pageNum] || [];

      // MC groups (weighted) — Group_IDs are namespaced per page so they don't collide
      const mcGroups = new Set<string>();
      page.elements.forEach(el => {
        if (el.element_type === 'multiple_choice' && el.Group_ID) {
          mcGroups.add(el.Group_ID);
        }
      });
      mcGroups.forEach(groupId => {
        const groupElements = page.elements.filter(el => el.Group_ID === groupId);
        const questionMark = groupElements[0]?.mark || 1;
        total += questionMark;
        const selectedId = mcSelections[groupId];
        const correctChoice = groupElements.find(
          el => el.isCorrect || el.logic.toLowerCase() === 't'
        );
        if (selectedId && correctChoice && selectedId === correctChoice.id) {
          correct += questionMark;
        }
      });

      // Other elements (weighted)
      page.elements.forEach(el => {
        if (el.element_type === 'fill_in_the_blank') {
          const m = el.mark || 1;
          total += m;
          const studentVal = userAnswers[el.id]?.trim().toLowerCase();
          const correctVal = el.logic.trim().toLowerCase();
          if (studentVal === correctVal) correct += m;
        }
        if (el.element_type === 'true_false' && el.logic) {
          const m = el.mark || 1;
          total += m;
          if (userAnswers[el.id] === el.logic) correct += m;
        }
      });

      // Matching lines (weighted) — only checked against this page's connections
      page.matching.lines.forEach(teacherLine => {
        const m = teacherLine.mark || 1;
        total += m;
        const matched = pageConns.some(conn => linesMatch(conn, teacherLine));
        if (matched) correct += m;
      });
    });

    setScore({ correct, total });
    setShowResults(true);

    // Save submission to localStorage (works without backend)
    if (!submissionSent) {
      const timeSpent = startTime ? Math.round((Date.now() - startTime) / 1000) : null;
      setSubmissionError(false);
      try {
        const record = {
          id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          student_name: studentName,
          worksheet_name: worksheetName,
          worksheet_id: worksheetId,
          score_correct: correct,
          score_total: total,
          time_spent: timeSpent,
          submitted_at: new Date().toISOString(),
        };
        const existing = JSON.parse(localStorage.getItem('string_submissions') || '[]');
        existing.push(record);
        localStorage.setItem('string_submissions', JSON.stringify(existing));
        setSubmissionSent(true);
      } catch (err) {
        console.error('Submit failed:', err);
        setSubmissionError(true);
      }
    }
  };

  const handleReset = () => {
    setUserAnswers({});
    setMcSelections({});
    setStudentConnectionsByPage({});
    setShowResults(false);
    setShowCorrectAnswer(false);
    setScore(null);
    setIsDrawing(false);
    setDrawStart(null);
    setDrawStartAnchorId(null);
    setDrawingPageNum(null);
    setCurrentMousePos(null);
    setSubmissionSent(false);
    setSubmissionError(false);
    setStartTime(Date.now());
  };

  // Print a clean, blank copy of the worksheet for offline practice. The
  // multi-page <section> block (rendered below) handles the actual layout —
  // we just flip the print mode flag so CSS hides student inputs/answers.
  const handlePrintBlank = () => {
    setPrintingStudent(true);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        setPrintingStudent(false);
      }, 100);
    });
  };

  const handlePrintModelAnswer = () => {
    // Save current student state (deep copy the per-page connection map)
    const savedAnswers = { ...userAnswers };
    const savedMc = { ...mcSelections };
    const savedConnections: Record<number, StudentConnection[]> = {};
    Object.keys(studentConnectionsByPage).forEach(k => {
      const arr = studentConnectionsByPage[Number(k)] || [];
      savedConnections[Number(k)] = [...arr];
    });
    const savedShowResults = showResults;
    const savedScore = score;

    // Build the correct answer state for every page in one pass
    const correctAnswers: Record<string, string> = {};
    const correctMc: Record<string, string> = {};
    const correctConnsByPage: Record<number, StudentConnection[]> = {};

    pages.forEach(page => {
      // fill_in_the_blank + true_false: collect correct values
      page.elements.forEach(el => {
        if (el.element_type === 'fill_in_the_blank') {
          correctAnswers[el.id] = el.logic;
        }
        if (el.element_type === 'true_false' && el.logic) {
          correctAnswers[el.id] = el.logic;
        }
      });

      // MC: pick the correct option for each group on this page
      const mcGroups = new Set<string>();
      page.elements.forEach(el => {
        if (el.element_type === 'multiple_choice' && el.Group_ID) mcGroups.add(el.Group_ID);
      });
      mcGroups.forEach(groupId => {
        const correctEl = page.elements.find(
          el => el.Group_ID === groupId && (el.isCorrect || el.logic.toLowerCase() === 't')
        );
        if (correctEl) correctMc[groupId] = correctEl.id;
      });

      // Matching connections: build a synthetic student-style connection from each teacher line
      correctConnsByPage[page.pageNum] = page.matching.lines.map(tl => ({
        id: `model-${tl.id}`,
        x1: tl.x1, y1: tl.y1, x2: tl.x2, y2: tl.y2,
        sourceId: tl.sourceId, targetId: tl.targetId,
      }));
    });

    // Apply model answers
    setUserAnswers(correctAnswers);
    setMcSelections(correctMc);
    setStudentConnectionsByPage(correctConnsByPage);
    setShowResults(true);
    setScore(null); // hide score badge during print
    setPrintingModelAnswer(true);

    // Wait for React to render, then print, then restore
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        // Restore student state after print dialog closes
        setPrintingModelAnswer(false);
        setUserAnswers(savedAnswers);
        setMcSelections(savedMc);
        setStudentConnectionsByPage(savedConnections);
        setShowResults(savedShowResults);
        setScore(savedScore);
      }, 100);
    });
  };

  const renderStudentElement = (element: InteractiveElement) => {
    const [x, y, w, h] = element.coordinates;
    const left = `${(x / 1000) * 100}%`;
    const top = `${(y / 1000) * 100}%`;
    const width = `${(w / 1000) * 100}%`;
    const height = `${(h / 1000) * 100}%`;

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
        const studentAnswer = userAnswers[element.id];
        if (studentAnswer) {
          status = studentAnswer === element.logic ? 'correct' : 'incorrect';
        }
      }
    }

    return (
      <div
        key={element.id}
        className="absolute group pointer-events-auto z-10"
        style={{ left, top, width, height, overflow: 'visible' }}
      >
        {element.element_type === 'fill_in_the_blank' && (
          <div className="w-full h-full relative z-20">
            <input
              type="text"
              className="fill-input-field"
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
                  : 'none',
                ...(showResults && printingModelAnswer ? { color: '#08b8fb', fontWeight: 700 } : {}),
                ...(showResults && !printingModelAnswer && status === 'correct' ? { color: '#22c55e' } : {}),
                ...(showResults && !printingModelAnswer && status === 'incorrect' ? { color: '#ef4444' } : {}),
              }}
              placeholder=""
              value={userAnswers[element.id] || ''}
              onChange={(e) => {
                if (showResults) return;
                setUserAnswers(prev => ({ ...prev, [element.id]: e.target.value }));
              }}
              disabled={showResults}
            />
            {/* Correct: green tick inside the box (hide during model answer print) */}
            {showResults && !printingModelAnswer && status === 'correct' && (
              <div className="absolute z-30 pointer-events-none no-print"
                style={{ right: '-2px', top: '-10px' }}
              >
                <CheckCircle2 className="w-4 h-4 text-[#22c55e] drop-shadow-sm" />
              </div>
            )}
            {/* Incorrect: red X inside the box (hide during model answer print) */}
            {showResults && !printingModelAnswer && status === 'incorrect' && (
              <div className="absolute z-30 pointer-events-none no-print"
                style={{ right: '-2px', top: '-10px' }}
              >
                <X className="w-4 h-4 text-[#ef4444] drop-shadow-sm" />
              </div>
            )}
          </div>
        )}
        {/* Correct answer — pinned to right margin of the worksheet row (hide during model answer print) */}
        {element.element_type === 'fill_in_the_blank' && showResults && !printingModelAnswer && status === 'incorrect' && (
          <div className="absolute z-[60] pointer-events-none whitespace-nowrap no-print"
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
              e.stopPropagation();
              if (effectiveGroupId) {
                setMcSelections(prev => {
                  if (prev[effectiveGroupId] === element.id) {
                    const next = { ...prev };
                    delete next[effectiveGroupId];
                    return next;
                  }
                  return { ...prev, [effectiveGroupId]: element.id };
                });
              }
            }}
            className={`w-full h-full border-2 transition-all duration-300 flex items-center justify-center
              ${showResults ? 'cursor-default' : 'cursor-pointer'}
              ${isSelectedByStudent && !showResults ? 'border-[#08b8fb] bg-[#08b8fb]/10 shadow-[0_0_8px_rgba(8,184,251,0.3)]' : (!showResults ? 'border-string-blue/20 bg-transparent hover:bg-white/10' : 'border-string-blue/20 bg-transparent')}
              ${showResults && !printingModelAnswer && status === 'correct' ? 'border-[#22c55e] bg-[#22c55e]/10 shadow-[0_0_12px_rgba(34,197,94,0.3)]' : ''}
              ${showResults && !printingModelAnswer && status === 'incorrect' ? 'border-[#ef4444] bg-[#ef4444]/10 shadow-[0_0_12px_rgba(239,68,68,0.3)]' : ''}
              ${showResults && !printingModelAnswer && status === 'reveal' ? 'border-[#22c55e] bg-[#22c55e]/15 shadow-[0_0_12px_rgba(34,197,94,0.4)] border-dashed' : ''}
              ${showResults && printingModelAnswer && status === 'correct' ? 'border-[#08b8fb] bg-[#08b8fb]/15 shadow-none' : ''}
            `}
            style={{ borderRadius: element.shape === 'circle' ? '50%' : '0.5rem' }}
          >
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

          /* Container extends from bounding-box left edge to image right margin.
             Spacer fills the original sentence width so T/F buttons land in trailing whitespace. */
          const rightEdge = 1000 - x;
          const containerPct = rightEdge > 0 ? ((rightEdge / w) * 100) : 100;
          const spacerPct   = rightEdge > 0 ? ((w / rightEdge) * 100) : 100;

          return (
            <div style={{ display: 'flex', alignItems: 'center', width: `${containerPct}%`, height: '100%', background: 'transparent' }}>
              {/* Spacer fills the original sentence width — T/F buttons follow in the whitespace */}
              <div style={{ flexShrink: 0, width: `${spacerPct}%` }} />

              {/* T/F buttons: inline-flex, appear right after the sentence period */}
              <div className="tf-pair" style={{ display: 'inline-flex', gap: '4px', alignItems: 'center', whiteSpace: 'nowrap', flexShrink: 0, marginLeft: '6px' }}>
                {(['true', 'false'] as const).map(val => {
                  const label = val === 'true' ? 'T' : 'F';
                  const isCorrectAnswer = element.logic === val;
                  const isStudentPick = studentAnswer === val;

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
                  }

                  return (
                    <button
                      key={val}
                      className="tf-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (showResults) return;
                        setUserAnswers(prev => ({
                          ...prev,
                          [element.id]: prev[element.id] === val ? '' : val
                        }));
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
                })}
              </div>

              {/* Correction icon (hidden during print) */}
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
      </div>
    );
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden flex flex-col">
        <AnimatedBackground mode="absolute" />
        <div className="relative z-10 flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-12 h-12 text-string-blue animate-spin" />
            <p className="font-bold text-string-navy animate-pulse">Loading your worksheet...</p>
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen relative overflow-hidden flex flex-col">
        <AnimatedBackground mode="absolute" />
        <div className="relative z-10 flex-1 flex items-center justify-center">
          <div className="glass-panel p-12 text-center max-w-md">
            <div className="w-14 h-14 bg-red-50 rounded-xl flex items-center justify-center mx-auto mb-4">
              <X className="w-8 h-8 text-red-500" />
            </div>
            <h2 className="text-2xl font-bold text-string-navy mb-2">Worksheet Not Found</h2>
            <p className="text-string-navy/60">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  // Name entry gate — must enter name before seeing the worksheet
  if (!nameSubmitted) {
    return (
      <div className="min-h-screen relative overflow-hidden flex flex-col">
        <AnimatedBackground mode="absolute" />
        <div className="relative z-10 flex-1 flex items-center justify-center px-4">
          <div className="bg-white/80 backdrop-blur-xl border border-white/40 shadow-[0_8px_40px_rgba(9,30,66,0.08),0_2px_12px_rgba(9,30,66,0.04)] rounded-2xl text-center w-full max-w-sm p-10">

            {/* Icon */}
            <div className="w-14 h-14 bg-string-pink/8 rounded-2xl flex items-center justify-center mx-auto mb-5">
              <Sparkles className="w-7 h-7 text-string-pink" />
            </div>

            {/* Title */}
            <h2 className="text-xl font-bold text-string-navy mb-1.5 leading-tight max-w-full break-words text-center">{worksheetName || 'Worksheet'}</h2>

            {/* Subtitle */}
            <p className="text-sm text-string-navy/45 font-medium mb-8">Enter your name to begin</p>

            <form onSubmit={(e) => {
              e.preventDefault();
              if (studentName.trim()) {
                setNameSubmitted(true);
                setStartTime(Date.now());
              }
            }}>
              {/* Name input */}
              <input
                type="text"
                dir="auto"
                className="w-full text-center text-base font-medium text-string-navy rounded-2xl border border-string-border bg-white/90 px-5 py-3.5 outline-none transition-all duration-200 focus:border-string-blue focus:ring-4 focus:ring-string-blue/10 focus:shadow-[0_0_0_4px_rgba(8,184,251,0.06)] placeholder:text-string-navy/30 placeholder:font-normal mb-5"
                placeholder="Your name / اسمك"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                autoFocus
              />

              {/* Submit button */}
              <button
                type="submit"
                disabled={!studentName.trim()}
                className="w-full bg-string-pink text-white font-semibold text-sm px-6 py-3.5 rounded-2xl shadow-[0_4px_16px_rgba(237,59,145,0.25)] hover:shadow-[0_8px_24px_rgba(237,59,145,0.35)] hover:-translate-y-0.5 active:translate-y-0 active:shadow-md transition-all duration-200 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-[0_4px_16px_rgba(237,59,145,0.25)]"
              >
                Start Worksheet
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ── Print mode root class ──
  // Mirrors App.tsx so CSS rules can target the same hooks. When students
  // hit "Print with Answers" we want answer highlights visible; when they
  // hit "Print Worksheet" we want a clean, blank copy.
  const printModeClass = printingModelAnswer
    ? 'print-mode-answers'
    : printingStudent
      ? 'print-mode-blank'
      : '';

  // Multi-page print path is active whenever the student kicks off any
  // print job. The block below renders one A4 <section> per page using
  // the same .print-pdf-multipage CSS as the teacher's editor.
  const isPrintingMultiPage = printingStudent || printingModelAnswer;

  // Title-cleaning mirror of App.tsx. Strips "AI Generated" so neither the
  // student version nor the answer key leaks the AI scaffolding.
  const cleanedWorksheetTitle = (() => {
    const cleaned = (worksheetName || '')
      .replace(/\bAI[\s-]?Generated\b/gi, '')
      .replace(/\bGenerated by AI\b/gi, '')
      .replace(/\bAI\s+Worksheet\b/gi, 'Student Worksheet')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned || 'Student Worksheet';
  })();

  // Render a single element in the static print layout (no event handlers,
  // no animations — just absolutely-positioned spans/divs that the print
  // engine can paginate cleanly).
  const renderStaticPrintElement = (
    element: InteractiveElement,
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
      const value = isAnswerKey ? element.logic : '';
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
      const value = isAnswerKey ? element.logic : '';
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

  return (
    <div className={`min-h-screen relative overflow-hidden flex flex-col ${printingModelAnswer ? 'printing-model-answer' : ''} ${isPrintingMultiPage ? 'printing-all-pages' : ''} ${printModeClass}`}>
      <AnimatedBackground mode="absolute" />

      {/* Header */}
      <header className="relative z-50 glass-panel m-4 rounded-2xl p-4 flex items-center justify-between no-print">
        <div className="flex items-center gap-3 group">
          <img
            src="/string-logo.png"
            alt="String Education logo"
            className="h-12 w-auto max-w-[120px] object-contain select-none transition-transform duration-200 group-hover:scale-[1.04]"
            draggable={false}
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-string-navy">String Education</h1>
            <p className="text-xs text-string-navy/60 font-medium uppercase tracking-widest">{worksheetName}</p>
          </div>
        </div>

        {showResults && score && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex items-center gap-2 px-4 py-2 bg-string-blue/10 rounded-xl border border-string-blue/20"
          >
            <Sparkles className="w-4 h-4 text-string-blue" />
            <span className="font-bold text-string-navy">
              Score: {score.correct}/{score.total} ({score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0}%)
            </span>
          </motion.div>
        )}

        <div className="flex items-center gap-2">
          {/* Print Worksheet (blank) — always available so students can
              grab a clean copy whenever they want. */}
          <button
            onClick={handlePrintBlank}
            className="flex items-center gap-2 py-2 px-3 rounded-xl font-bold text-xs bg-white/50 text-string-navy hover:bg-white transition-all"
            title="Print Worksheet / طباعة الورقة"
          >
            <Printer className="w-4 h-4" />
            <span>Print Worksheet</span>
          </button>
          {/* Print with Answers — gated on the teacher's permission flag. */}
          {printAnswersAllowed && (
            <button
              onClick={handlePrintModelAnswer}
              className="flex items-center gap-2 py-2 px-3 rounded-xl font-bold text-xs bg-string-blue/10 text-string-blue hover:bg-string-blue/15 transition-all"
              title="Print with Answers / طباعة مع الإجابات"
            >
              <Printer className="w-4 h-4" />
              <span>Print with Answers</span>
            </button>
          )}
          <button onClick={handleReset} className="p-2 rounded-full bg-white/50 text-string-navy hover:bg-white transition-colors" title="Reset Answers">
            <RotateCcw className="w-5 h-5" />
          </button>
          {showResults && hasAnyMatching && printAnswersAllowed && (
            <button
              onClick={() => setShowCorrectAnswer(prev => !prev)}
              className={`flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm transition-all duration-300
                ${showCorrectAnswer ? 'bg-[#22c55e] text-white shadow-lg shadow-green-500/30' : 'bg-white/50 text-string-navy hover:bg-white'}
              `}
              title={showCorrectAnswer ? 'Hide Correct Answer' : 'Show Correct Answer'}
            >
              {showCorrectAnswer ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{showCorrectAnswer ? 'Hide Answer' : 'Show Answer'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content — vertical scroll across every page */}
      <main className="relative z-10 flex-1 flex flex-col items-center p-4 overflow-y-auto overflow-x-hidden">
        {pages.length > 0 && (
          <div className="w-full max-w-5xl flex flex-col items-center gap-6 pb-24">
            {pages.map(page => {
              const dim = imageDimensionsByPage[page.pageNum] || page.dimensions || { width: 1, height: 1 };
              const conns = studentConnectionsByPage[page.pageNum] || [];
              const isMultiPage = pages.length > 1;
              return (
                <div
                  key={page.pageNum}
                  className="relative glass-panel overflow-hidden shadow-2xl select-none flex items-center justify-center p-8 w-full cursor-default page-container"
                  onClick={(e) => handleCanvasClick(e, page)}
                  onMouseMove={(e) => handleMouseMove(e, page)}
                >
                  {isMultiPage && (
                    <div className="absolute top-3 left-3 z-40 px-3 py-1 bg-white/85 backdrop-blur rounded-full text-xs font-bold text-string-navy/70 shadow-sm no-print">
                      Page {page.pageNum} / {pages.length}
                    </div>
                  )}
                  <div
                    className="relative shadow-2xl bg-white w-full"
                    style={{ aspectRatio: `${dim.width}/${dim.height}` }}
                  >
                    <img
                      ref={(el) => { pageImageRefs.current.set(page.pageNum, el); }}
                      src={page.image}
                      alt={`Worksheet page ${page.pageNum}`}
                      className="w-full h-full object-contain pointer-events-none"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setImageDimensionsByPage(prev => ({
                          ...prev,
                          [page.pageNum]: { width: img.naturalWidth, height: img.naturalHeight },
                        }));
                      }}
                    />

                    {/* Interactive Layer */}
                    <div className="absolute inset-0 pointer-events-none">
                      {page.elements.map(el => renderStudentElement(el))}

                      {/* Anchor Circles — visible to student, with invisible 35px hit-box */}
                      {(page.matching.anchors || []).map(anchor => {
                        const isHovered = hoveredAnchorId === anchor.id && drawingPageNum === null;
                        const isActive = drawStartAnchorId === anchor.id && drawingPageNum === page.pageNum;
                        return (
                          <div
                            key={anchor.id}
                            className="absolute pointer-events-auto z-30"
                            style={{
                              left: `${(anchor.x / 1000) * 100}%`,
                              top: `${(anchor.y / 1000) * 100}%`,
                              width: '70px',
                              height: '70px',
                              transform: 'translate(-50%, -50%)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCanvasClick(e as any, page);
                            }}
                            onMouseEnter={() => setHoveredAnchorId(anchor.id)}
                            onMouseLeave={() => setHoveredAnchorId(null)}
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
                              }}
                            />
                          </div>
                        );
                      })}

                      {/* Student Connections (this page only) */}
                      <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-25">
                        {conns.map(conn => {
                          const isCorrect = showResults && page.matching.lines.some(tl => linesMatch(conn, tl));
                          let color = '#08b8fb';
                          if (showResults && printingModelAnswer) color = '#08b8fb'; // blue for model answer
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

                        {/* Auto-Correction: dashed green for each unmatched teacher line (hidden during model print) */}
                        {showResults && !printingModelAnswer && (() => {
                          let corrIdx = 0;
                          return page.matching.lines.map(tl => {
                            const matched = conns.some(c => linesMatch(c, tl));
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

                        {/* Full Answer Key: all teacher lines as dashed green (only when "Show Answer" toggled, hidden during model print) */}
                        {showResults && !printingModelAnswer && showCorrectAnswer && (() => {
                          return page.matching.lines.map(tl => {
                            const alreadyShown = !conns.some(c => linesMatch(c, tl));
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

                      {/* Student Connection Delete Buttons (this page only) */}
                      {!showResults && conns.map(conn => (
                        <button
                          key={`del-${conn.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setStudentConnectionsByPage(prev => ({
                              ...prev,
                              [page.pageNum]: (prev[page.pageNum] || []).filter(c => c.id !== conn.id),
                            }));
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

                      {/* Active drawing line — only on the page where the drag started */}
                      {isDrawing && drawingPageNum === page.pageNum && drawStart && currentMousePos && (
                        <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-50">
                          <line
                            x1={`${(drawStart.x / 1000) * 100}%`} y1={`${(drawStart.y / 1000) * 100}%`}
                            x2={`${(currentMousePos.x / 1000) * 100}%`} y2={`${(currentMousePos.y / 1000) * 100}%`}
                            stroke="#08b8fb" strokeWidth="4" strokeDasharray="8,8" strokeLinecap="round" className="animate-pulse"
                          />
                        </svg>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Finish FAB — appears when student has any interaction */}
      <AnimatePresence>
        {!showResults && (Object.keys(userAnswers).length > 0 || Object.keys(mcSelections).length > 0 || totalConnectionCount > 0) && (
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

      {/* Results Panel */}
      <AnimatePresence>
        {showResults && score && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="relative z-10 mx-4 mb-4 no-print"
          >
            <div className="glass-panel p-5 flex items-center justify-between gap-4">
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
              <div className="flex items-center gap-3">
                {submissionSent && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg"
                  >
                    <CheckCircle2 className="w-4 h-4 text-green-600" />
                    <span className="text-xs font-semibold text-green-700">Saved to teacher</span>
                  </motion.div>
                )}
                {submissionError && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 rounded-lg"
                  >
                    <X className="w-4 h-4 text-red-500" />
                    <span className="text-xs font-semibold text-red-600">Submit failed</span>
                  </motion.div>
                )}
                <button
                  onClick={handlePrintBlank}
                  className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-white/50 text-string-navy hover:bg-white transition-all"
                  title="Print Worksheet / طباعة الورقة"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Worksheet</span>
                </button>
                {/* Model Answer print is gated on the teacher's permission flag.
                    If the teacher has not enabled "Show Correct Answers" for
                    this link, the student never sees this button. */}
                {printAnswersAllowed && (
                  <button
                    onClick={handlePrintModelAnswer}
                    className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-string-blue/10 text-string-blue hover:bg-string-blue/15 transition-all"
                    title="Print Model Answer / طباعة نموذج الإجابة"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Model Answer</span>
                  </button>
                )}
                <button onClick={handleReset} className="string-button-secondary flex items-center gap-2 py-2 px-4 text-sm">
                  <RotateCcw className="w-4 h-4" />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="relative z-10 p-2 text-center no-print">
        <p className="text-[8px] font-bold uppercase tracking-[0.2em] text-string-navy/40">&copy; String Education</p>
      </footer>

      {/* ═══════════════════════════════════════════════════════════
          MULTI-PAGE PRINT — one A4 section per worksheet page.
          Renders only while a print job is in flight. Mirrors the
          .print-pdf-multipage block in App.tsx so the same CSS rules
          (page borders, headers, footers) apply automatically.
          ═══════════════════════════════════════════════════════════ */}
      {/* Strip the browser's built-in print URL/timestamp/page-counter
          headers by zeroing the @page margin while a student print is
          in flight. The page border, mini-header and per-page footer
          all live INSIDE .print-pdf-page so this is safe. */}
      {isPrintingMultiPage && (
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

      {isPrintingMultiPage && pages.length > 0 && (
        <div className="print-pdf-multipage print-only" aria-hidden="true">
          {pages.map((page: StudentPage) => {
            const isFirstPage = page.pageNum === 1;
            const isAnswerKey = printingModelAnswer;
            const modelLines: TeacherLine[] = isAnswerKey ? page.matching.lines : [];
            return (
              <section key={`print-page-${page.pageNum}`} className="print-pdf-page">
                {/* Continuous A4 border — re-emitted per page so the
                    print engine draws a frame around every sheet. */}
                <div className="print-pdf-page__border" aria-hidden="true" />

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
                        </div>
                      </div>
                      <span
                        className={`print-pdf-page__badge ${
                          isAnswerKey ? 'is-key' : 'is-student'
                        }`}
                      >
                        {isAnswerKey ? 'Answer Key' : 'Student Version'}
                      </span>
                    </div>
                    <h1 className="print-pdf-page__title">{cleanedWorksheetTitle}</h1>
                    <div className="print-pdf-page__fields">
                      <div className="print-pdf-page__field">
                        <span className="print-pdf-page__field-label">Name</span>
                        <span className="print-pdf-page__field-line">
                          {studentName || ''}
                        </span>
                      </div>
                      <div className="print-pdf-page__field is-short">
                        <span className="print-pdf-page__field-label">Class</span>
                        <span className="print-pdf-page__field-line" />
                      </div>
                      <div className="print-pdf-page__field is-short">
                        <span className="print-pdf-page__field-label">Date</span>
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
                    aspectRatio: `${page.dimensions.width}/${page.dimensions.height}`,
                  }}
                >
                  <img
                    src={page.image}
                    alt={`Page ${page.pageNum}`}
                    className="print-pdf-page__image"
                  />
                  <div className="print-pdf-page__overlay">
                    {page.elements.map((el: InteractiveElement) =>
                      renderStaticPrintElement(el, isAnswerKey),
                    )}

                    {/* Matching anchors */}
                    {(page.matching.anchors || []).map((a: MatchingAnchor) => (
                      <div
                        key={`anchor-${page.pageNum}-${a.id}`}
                        className="print-pdf-page__anchor"
                        style={{
                          left: `${(a.x / 1000) * 100}%`,
                          top: `${(a.y / 1000) * 100}%`,
                        }}
                      />
                    ))}

                    {/* Matching lines (answer key only) */}
                    {modelLines.length > 0 && (
                      <svg
                        className="print-pdf-page__match-svg"
                        viewBox="0 0 1000 1000"
                        preserveAspectRatio="none"
                      >
                        {modelLines.map((line) => (
                          <line
                            key={`m-${page.pageNum}-${line.id}`}
                            x1={line.x1}
                            y1={line.y1}
                            x2={line.x2}
                            y2={line.y2}
                            stroke="#08b8fb"
                            strokeWidth="3"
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
                    Page {page.pageNum} of {pages.length}
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
