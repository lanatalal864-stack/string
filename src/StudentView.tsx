import React, { useState, useRef, useEffect } from 'react';
import { CheckCircle2, RotateCcw, Sparkles, Loader2, X, Eye, EyeOff, Printer } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WorksheetElement, WorksheetLayout } from './services/geminiService';
import { MatchingAnchor, TeacherLine, MatchingData, StudentConnection, migrateMatchingElements } from './types';

const BG_IMAGE = "https://image2url.com/r2/default/images/1772448644572-afa9f40d-068b-4a36-a1c2-eb5f35ec5cfe.jpg";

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
  const [image, setImage] = useState<string | null>(null);
  const [elements, setElements] = useState<InteractiveElement[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({}); // fill_in_the_blank only
  const [mcSelections, setMcSelections] = useState<Record<string, string>>({}); // Group_ID → selected element ID
  const [studentConnections, setStudentConnections] = useState<StudentConnection[]>([]);
  const [matchingData, setMatchingData] = useState<MatchingData>({ lines: [] });
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{x: number; y: number} | null>(null);
  const [currentMousePos, setCurrentMousePos] = useState<{x: number; y: number} | null>(null);
  const [drawStartAnchorId, setDrawStartAnchorId] = useState<string | null>(null);
  const [hoveredAnchorId, setHoveredAnchorId] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [score, setScore] = useState<{correct: number; total: number} | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imageDimensions, setImageDimensions] = useState({ width: 1, height: 1 });

  // Student name gate + server submission
  const [studentName, setStudentName] = useState('');
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const [worksheetId, setWorksheetId] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [submissionSent, setSubmissionSent] = useState(false);
  const [submissionError, setSubmissionError] = useState(false);
  const [printingModelAnswer, setPrintingModelAnswer] = useState(false);

  const imageRef = useRef<HTMLImageElement>(null);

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

  // Find the nearest anchor circle to a given (x,y) coordinate
  const findNearestAnchor = (x: number, y: number, threshold = 40): MatchingAnchor | null => {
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
        const nearby = result.find(r =>
          r.element_type === 'multiple_choice' && r.Group_ID &&
          Math.abs(r.coordinates[1] - el.coordinates[1]) < Y_THRESHOLD
        );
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
      setImage(data.image);
      const migrated = migrateMatchingElements(
        data.layout.elements.map((el: any, i: number) => ({ ...el, id: `student-${i}` })),
        data.layout.matching
      );
      setElements(ensureMcGroupIds(migrated.elements));
      setMatchingData(migrated.matching);
    } catch {
      setError('This worksheet could not be found. The link may be invalid or expired.');
    } finally {
      setLoading(false);
    }
  };

  const getNormalizedCoords = (e: React.MouseEvent | MouseEvent) => {
    if (!imageRef.current) return { x: 0, y: 0 };
    const rect = imageRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 1000;
    return { x, y };
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (showResults) return;
    if ((matchingData.anchors || []).length === 0) return;
    const { x, y } = getNormalizedCoords(e);

    // Snap-to-anchor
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
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const coords = getNormalizedCoords(e);
    if (isDrawing) {
      setCurrentMousePos(coords);
    }
    // Anchor hover highlight
    if ((matchingData.anchors || []).length > 0 && !showResults) {
      const anchor = findNearestAnchor(coords.x, coords.y);
      setHoveredAnchorId(anchor ? anchor.id : null);
    } else if (hoveredAnchorId) {
      setHoveredAnchorId(null);
    }
  };

  const handleSubmit = () => {
    let correct = 0;
    let total = 0;

    const mcGroups = new Set<string>();
    elements.forEach(el => {
      if (el.element_type === 'multiple_choice' && el.Group_ID) {
        mcGroups.add(el.Group_ID);
      }
    });

    // Score MC groups (weighted)
    mcGroups.forEach(groupId => {
      const groupElements = elements.filter(el => el.Group_ID === groupId);
      const questionMark = groupElements[0]?.mark || 1;
      total += questionMark;
      const selectedId = mcSelections[groupId];
      const correctChoice = groupElements.find(el => el.isCorrect || el.logic.toLowerCase() === 't');

      if (selectedId && correctChoice && selectedId === correctChoice.id) {
        correct += questionMark;
      }
    });

    // Score other elements (weighted)
    elements.forEach(el => {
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

    // Score matching lines (weighted)
    matchingData.lines.forEach(teacherLine => {
      const m = teacherLine.mark || 1;
      total += m;
      const matched = studentConnections.some(conn => linesMatch(conn, teacherLine));
      if (matched) correct += m;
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
    setStudentConnections([]);
    setShowResults(false);
    setShowCorrectAnswer(false);
    setScore(null);
    setIsDrawing(false);
    setDrawStart(null);
    setDrawStartAnchorId(null);
    setCurrentMousePos(null);
    setSubmissionSent(false);
    setSubmissionError(false);
    setStartTime(Date.now());
  };

  const handlePrintModelAnswer = () => {
    // Save current student state
    const savedAnswers = { ...userAnswers };
    const savedMc = { ...mcSelections };
    const savedConnections = [...studentConnections];
    const savedShowResults = showResults;
    const savedScore = score;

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

    // Build correct MC selections: for each group, pick the correct element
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

    // Apply model answers
    setUserAnswers(correctAnswers);
    setMcSelections(correctMc);
    setStudentConnections(correctConnections);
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
        setStudentConnections(savedConnections);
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

          return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: '100%' }}>
              {/* T / F button pair */}
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                {(['true', 'false'] as const).map(val => {
                  const label = val === 'true' ? 'T' : 'F';
                  const isCorrectAnswer = element.logic === val;
                  const isStudentPick = studentAnswer === val;

                  let bg = 'white';
                  let border = '1.5px solid #d1d5db';
                  let textColor = '#091e42';

                  if (showResults && printingModelAnswer) {
                    // Model answer print: correct choice in blue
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

              {/* Correction icon — flows after the buttons via flexbox, never overlaps (hidden during print) */}
              {showResults && !printingModelAnswer && tfStatus !== 'none' && (
                <div className="no-print" style={{ marginLeft: '10px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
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
        <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${BG_IMAGE})` }} />
        <div className="absolute inset-0 z-0 bg-white/10 backdrop-blur-[2px]" />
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
        <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${BG_IMAGE})` }} />
        <div className="absolute inset-0 z-0 bg-white/10 backdrop-blur-[2px]" />
        <div className="relative z-10 flex-1 flex items-center justify-center">
          <div className="glass-panel p-12 rounded-3xl text-center max-w-md">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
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
        <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${BG_IMAGE})` }} />
        <div className="absolute inset-0 z-0 bg-white/10 backdrop-blur-[2px]" />
        <div className="relative z-10 flex-1 flex items-center justify-center">
          <div className="glass-panel p-12 rounded-3xl text-center max-w-md w-full mx-4">
            <div className="w-16 h-16 bg-string-blue/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <Sparkles className="w-8 h-8 text-string-blue" />
            </div>
            <h2 className="text-2xl font-bold text-string-navy mb-2">{worksheetName || 'Worksheet'}</h2>
            <p className="text-string-navy/60 mb-6">Enter your name to begin</p>
            <form onSubmit={(e) => {
              e.preventDefault();
              if (studentName.trim()) {
                setNameSubmitted(true);
                setStartTime(Date.now());
              }
            }}>
              <input
                type="text"
                dir="auto"
                className="string-input w-full text-center text-lg mb-4"
                placeholder="Your name / اسمك"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                autoFocus
              />
              <button
                type="submit"
                disabled={!studentName.trim()}
                className="string-button-primary w-full disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Start Worksheet
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen relative overflow-hidden flex flex-col ${printingModelAnswer ? 'printing-model-answer' : ''}`}>
      <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat print-bg-hide" style={{ backgroundImage: `url(${BG_IMAGE})` }} />
      <div className="absolute inset-0 z-0 bg-white/10 backdrop-blur-[2px] print-bg-hide" />

      {/* Header */}
      <header className="relative z-50 glass-panel m-4 rounded-2xl p-4 flex items-center justify-between no-print">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-string-pink rounded-xl flex items-center justify-center shadow-lg shadow-string-pink/30">
            <Sparkles className="text-white w-6 h-6" />
          </div>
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
          <button onClick={handleReset} className="p-2 rounded-full bg-white/50 text-string-navy hover:bg-white transition-colors" title="Reset Answers">
            <RotateCcw className="w-5 h-5" />
          </button>
          {showResults && matchingData.lines.length > 0 && (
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

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center p-4 overflow-hidden">
        {image && (
          <div
            className="relative flex-1 glass-panel rounded-3xl overflow-hidden shadow-2xl select-none flex items-center justify-center p-8 w-full max-w-5xl cursor-default"
            onClick={handleCanvasClick}
            onMouseMove={handleMouseMove}
          >
            <div className="relative shadow-2xl bg-white" style={{ aspectRatio: `${imageDimensions.width}/${imageDimensions.height}`, height: '100%' }}>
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
                {elements.map(el => renderStudentElement(el))}

                {/* Anchor Circles — visible to student, with invisible 35px hit-box */}
                {(matchingData.anchors || []).map(anchor => {
                  const isHovered = hoveredAnchorId === anchor.id;
                  const isActive = drawStartAnchorId === anchor.id;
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
                        handleCanvasClick(e as any);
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

                {/* Student Connections */}
                <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-25">
                  {studentConnections.map(conn => {
                    const isCorrect = showResults && matchingData.lines.some(tl => linesMatch(conn, tl));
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

                  {/* Full Answer Key: all teacher lines as dashed green (only when "Show Answer" toggled, hidden during model print) */}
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

                {/* Active drawing line */}
                {isDrawing && drawStart && currentMousePos && (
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
        )}
      </main>

      {/* Floating Finish FAB — appears when student has any interaction */}
      <AnimatePresence>
        {!showResults && (Object.keys(userAnswers).length > 0 || Object.keys(mcSelections).length > 0 || studentConnections.length > 0) && (
          <motion.button
            initial={{ opacity: 0, scale: 0.5, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.5, y: 20 }}
            onClick={handleSubmit}
            className="fixed bottom-8 right-8 z-[100] bg-string-pink text-white font-bold px-8 py-4 rounded-full shadow-2xl shadow-string-pink/40 hover:scale-105 active:scale-95 transition-transform flex items-center gap-3 text-base"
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
            <div className="glass-panel rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center ${score.total > 0 && score.correct / score.total >= 0.7 ? 'bg-green-100' : 'bg-orange-100'}`}>
                  {score.total > 0 && score.correct / score.total >= 0.7 ? (
                    <CheckCircle2 className="w-6 h-6 text-green-600" />
                  ) : (
                    <RotateCcw className="w-6 h-6 text-orange-600" />
                  )}
                </div>
                <div>
                  <p className="font-bold text-lg text-string-navy">
                    {score.total > 0 && score.correct / score.total >= 0.7 ? 'Great job!' : 'Keep practicing!'}
                  </p>
                  <p className="text-sm text-string-navy/60">
                    You scored {score.correct} out of {score.total} ({score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0}%)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {submissionSent && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 border border-green-200 rounded-full"
                  >
                    <CheckCircle2 className="w-4 h-4 text-green-600" />
                    <span className="text-xs font-semibold text-green-700">Saved to teacher</span>
                  </motion.div>
                )}
                {submissionError && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 rounded-full"
                  >
                    <X className="w-4 h-4 text-red-500" />
                    <span className="text-xs font-semibold text-red-600">Submit failed</span>
                  </motion.div>
                )}
                <button
                  onClick={handlePrintModelAnswer}
                  className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-white/50 text-string-navy hover:bg-white transition-all"
                  title="Print Model Answer / طباعة نموذج الإجابة"
                >
                  <Printer className="w-4 h-4" />
                  <span>Model Answer</span>
                </button>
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

      {/* Print header — only visible during model answer print */}
      {printingModelAnswer && (
        <div className="print-header-only" style={{ display: 'none' }}>
          <div style={{ textAlign: 'center', padding: '8px 0', borderBottom: '1px solid #e2e8f0', marginBottom: '8px' }}>
            <span style={{ fontWeight: 700, fontSize: '14px', color: '#091e42' }}>{worksheetName}</span>
            <span style={{ margin: '0 12px', color: '#94a3b8' }}>|</span>
            <span style={{ fontSize: '12px', color: '#08b8fb', fontWeight: 600 }}>Model Answer / نموذج الإجابة</span>
          </div>
        </div>
      )}
    </div>
  );
}
