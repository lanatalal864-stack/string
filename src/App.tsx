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
  Printer
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { analyzeWorksheet, WorksheetElement, WorksheetLayout } from './services/geminiService';
import StudentView from './StudentView';
import { renderPdfPage, getPdfPageCount } from './services/pdfService';
import { MatchingAnchor, TeacherLine, MatchingData, StudentConnection, migrateMatchingElements } from './types';

const BG_IMAGE = "https://image2url.com/r2/default/images/1772448644572-afa9f40d-068b-4a36-a1c2-eb5f35ec5cfe.jpg";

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
  const [showResults, setShowResults] = useState(false);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [printingModelAnswer, setPrintingModelAnswer] = useState(false);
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

  const handlePageChange = async (newPage: number) => {
    if (!pdfFile || newPage < 1 || newPage > totalPages || newPage === currentPage) return;
    
    setPdfLoading(true);
    setCurrentPage(newPage);
    setElements([]); // Clear elements for new page
    setUserAnswers({});
    setMcSelections({});
    setStudentConnections([]);
    setShowResults(false);
    setScore(null);
    setHoveredElementId(null);
    setSelectedElementId(null);
    setEditingLogicId(null);
    
    try {
      const pageData = await renderPdfPage(pdfFile, newPage, 3.0);
      setImage(pageData.dataUrl);
      setBase64Image(pageData.dataUrl);
      
      const result = await analyzeWorksheet(pageData.dataUrl);
      processAiResults(result.elements);
    } catch (error) {
      console.error("Page change error:", error);
    } finally {
      setPdfLoading(false);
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
      const res = await fetch('/api/worksheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: currentWorksheetName,
          image: base64Image,
          layout: { elements, matching: matchingData }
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

    // Group multiple choice by Group_ID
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

    // Store submission locally
    const submission: LocalSubmission = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      worksheetId: currentWorksheetId,
      worksheetName: currentWorksheetName,
      studentName: 'Teacher Test',
      answers: { ...userAnswers, ...Object.fromEntries(Object.values(mcSelections).map(elId => [elId, 'selected'])) },
      matchingConnections: [...studentConnections],
      scoreCorrect: correct,
      scoreTotal: total,
      submittedAt: new Date().toISOString(),
      elements: [...elements],
      matchingData: { ...matchingData },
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
  };

  const handlePrintAnswerKey = () => {
    // Save current state
    const savedAnswers = { ...userAnswers };
    const savedMc = { ...mcSelections };
    const savedConnections = [...studentConnections];
    const savedShowResults = showResults;
    const savedScore = score;
    const savedIsTestMode = isTestMode;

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

    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        // Restore state after print dialog closes
        setPrintingModelAnswer(false);
        setUserAnswers(savedAnswers);
        setMcSelections(savedMc);
        setStudentConnections(savedConnections);
        setShowResults(savedShowResults);
        setScore(savedScore);
        setIsTestMode(savedIsTestMode);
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
            className="absolute -top-3 -left-3 z-[100] pointer-events-auto"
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

          return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: '100%' }}>
              {/* T / F button pair */}
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                {(['true', 'false'] as const).map(val => {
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
                })}
              </div>

              {/* Correction icon — flows after the buttons via flexbox, never overlaps (hide during print) */}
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

        {/* Matching is now rendered via anchors/pairs in the canvas layer, not per-element */}
      </div>
    );
  };

  // If opened via share link, render student view
  if (studentShareCode) {
    return <StudentView shareCode={studentShareCode} />;
  }

  return (
    <div className={`min-h-screen relative overflow-hidden flex flex-col ${printingModelAnswer ? 'printing-model-answer' : ''}`}>
      <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat print-bg-hide" style={{ backgroundImage: `url(${BG_IMAGE})` }} />
      <div className="absolute inset-0 z-0 bg-white/10 backdrop-blur-[2px] print-bg-hide" />

      {/* Header */}
      <header className="relative z-50 glass-panel m-4 rounded-2xl p-4 flex items-center justify-between no-print">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => setView('landing')}>
          <div className="w-10 h-10 bg-string-pink rounded-xl flex items-center justify-center shadow-lg shadow-string-pink/30">
            <Sparkles className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-string-navy">String Education</h1>
            <p className="text-xs text-string-navy/60 font-medium uppercase tracking-widest">The Friendly OS</p>
          </div>
        </div>

        {showResults && score && (
          <div className="flex items-center gap-2 px-4 py-2 bg-string-blue/10 rounded-xl border border-string-blue/20">
            <Sparkles className="w-4 h-4 text-string-blue" />
            <span className="font-bold text-string-navy">
              Score: {score.correct}/{score.total} ({Math.round((score.correct / score.total) * 100)}%)
            </span>
          </div>
        )}

        <div className="flex items-center gap-4">
          {view === 'editor' && image && !isTestMode && (
            <div className="flex bg-white/50 p-1 rounded-full border border-white/20">
              <button 
                onClick={() => setActiveTool(activeTool === 'fill' ? 'none' : 'fill')}
                className={`p-2 rounded-full transition-all ${activeTool === 'fill' ? 'bg-string-blue text-white shadow-lg' : 'text-string-navy/60 hover:text-string-navy'}`}
                title="Smart Fill"
              >
                <TypeIcon className="w-5 h-5" />
              </button>
              <button
                onClick={() => setActiveTool(activeTool === 'trueFalse' ? 'none' : 'trueFalse')}
                className={`p-2 rounded-full transition-all ${activeTool === 'trueFalse' ? 'bg-string-blue text-white shadow-lg' : 'text-string-navy/60 hover:text-string-navy'}`}
                title="True / False Toggle"
              >
                <ToggleLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => setActiveTool(activeTool === 'circle' ? 'none' : 'circle')}
                className={`p-2 rounded-full transition-all ${activeTool === 'circle' ? 'bg-string-blue text-white shadow-lg' : 'text-string-navy/60 hover:text-string-navy'}`}
                title="Smart Circle"
              >
                <Circle className="w-5 h-5" />
              </button>
              <button
                onClick={() => setActiveTool(activeTool === 'matching' ? 'none' : 'matching')}
                className={`p-2 rounded-full transition-all ${activeTool === 'matching' ? 'bg-string-blue text-white shadow-lg' : 'text-string-navy/60 hover:text-string-navy'}`}
                title="Smart Matching"
              >
                <Layers className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Matching Sub-toolbar */}
          {view === 'editor' && image && !isTestMode && activeTool === 'matching' && (
            <div className="flex items-center gap-2 bg-white/50 p-2 rounded-full border border-white/20">
              <button
                onClick={() => { setMatchingMode('place'); setIsDrawing(false); setDrawStart(null); setDrawStartAnchorId(null); }}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${matchingMode === 'place' ? 'bg-string-blue text-white shadow-md' : 'text-string-navy/60 hover:text-string-navy'}`}
              >
                Place Anchors
              </button>
              <button
                onClick={() => setMatchingMode('link')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${matchingMode === 'link' ? 'bg-string-blue text-white shadow-md' : 'text-string-navy/60 hover:text-string-navy'}`}
              >
                Link Anchors
              </button>
              {((matchingData.anchors || []).length > 0 || matchingData.lines.length > 0) && (
                <button
                  onClick={() => setMatchingData({ anchors: [], lines: [] })}
                  className="px-3 py-1 rounded-full text-xs font-bold bg-red-500/10 text-red-600 hover:bg-red-500/20 transition-all"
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

      <main className="relative z-10 flex-1 flex flex-col p-4 overflow-hidden">
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <motion.div key="landing" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex-1 flex flex-col items-center justify-center text-center gap-8">
              <div className="max-w-2xl">
                <h2 className="text-5xl font-bold text-string-navy mb-4 leading-tight">Welcome back, <span className="text-string-pink">Teacher!</span></h2>
                <p className="text-xl text-string-navy/60 font-medium">Ready to transform your static worksheets into magical interactive experiences?</p>
              </div>

              <div className="fixed bottom-12 left-12 right-12 flex justify-between items-center">
                <button onClick={() => setView('gallery')} className="string-button-secondary flex items-center gap-3 px-8 py-4 text-lg">
                  <Library className="w-6 h-6" />
                  <span>My Worksheets</span>
                </button>
                <button onClick={() => setView('marks')} className="flex items-center gap-3 px-8 py-4 text-lg font-semibold bg-emerald-500 text-white rounded-full hover:scale-105 active:scale-95 transition-all shadow-lg hover:shadow-emerald-500/40">
                  <Award className="w-6 h-6" />
                  <span>Marks</span>
                </button>
                <button onClick={() => { setView('editor'); setImage(null); setBase64Image(null); setElements([]); }} className="string-button-primary flex items-center gap-3 px-8 py-4 text-lg">
                  <Plus className="w-6 h-6" />
                  <span>Make Your Worksheet</span>
                </button>
              </div>
            </motion.div>
          )}

          {view === 'gallery' && (
            <motion.div key="gallery" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-4 overflow-y-auto">
              {savedWorksheets.length === 0 ? (
                <div className="col-span-full flex flex-col items-center justify-center py-20 gap-4">
                  <Library className="w-16 h-16 text-string-navy/20" />
                  <p className="text-xl font-bold text-string-navy/40">No worksheets saved yet.</p>
                  <button onClick={() => setView('editor')} className="string-button-primary">Create your first one!</button>
                </div>
              ) : (
                savedWorksheets.map(ws => (
                  <div key={ws.id} className="glass-panel rounded-3xl overflow-hidden group hover:scale-[1.02] transition-all duration-300">
                    <div className="aspect-[4/3] relative overflow-hidden bg-slate-100">
                      <img src={ws.image} className="w-full h-full object-cover" alt={ws.name} />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                        <button onClick={() => {
                          setImage(ws.image);
                          setBase64Image(ws.image);
                          const migrated = migrateMatchingElements(
                            ws.layout.elements.map((el: any, i: number) => ({ ...el, id: `saved-${ws.id}-${i}` })),
                            ws.layout.matching
                          );
                          setElements(ensureMcGroupIds(migrated.elements));
                          setMatchingData(migrated.matching);
                          setCurrentWorksheetId(ws.id);
                          setCurrentWorksheetName(ws.name);
                          setView('editor');
                        }} className="p-3 bg-white rounded-full text-string-blue hover:scale-110 transition-transform" title="Edit">
                          <MousePointer2 className="w-6 h-6" />
                        </button>
                        {ws.share_code && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard.writeText(`${window.location.origin}?share=${ws.share_code}`);
                              alert("Share link copied to clipboard!");
                            }}
                            className="p-3 bg-white rounded-full text-string-pink hover:scale-110 transition-transform"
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
                        }} className="p-3 bg-white rounded-full text-emerald-500 hover:scale-110 transition-transform" title="Insights">
                          <BarChart3 className="w-6 h-6" />
                        </button>
                        <button onClick={() => deleteWorksheet(ws.id)} className="p-3 bg-white rounded-full text-red-500 hover:scale-110 transition-transform" title="Delete">
                          <Trash2 className="w-6 h-6" />
                        </button>
                      </div>
                    </div>
                    <div className="p-4 flex justify-between items-center">
                      <div>
                        <h3 className="font-bold text-string-navy">{ws.name}</h3>
                        <p className="text-xs text-string-navy/40">{new Date(ws.created_at).toLocaleDateString()}</p>
                      </div>
                      <div className="px-3 py-1 bg-string-blue/10 rounded-full text-[10px] font-bold text-string-blue uppercase">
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
                    <div className="glass-panel rounded-3xl p-12 text-center">
                      <BarChart3 className="w-16 h-16 text-string-navy/20 mx-auto mb-4" />
                      <p className="text-xl font-bold text-string-navy/40">No submissions yet</p>
                      <p className="text-sm text-string-navy/40 mt-2">Test this worksheet or share it with students to see insights here.</p>
                    </div>
                  ) : (
                    <>
                      {/* Summary Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="glass-panel rounded-2xl p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-10 h-10 bg-string-blue/10 rounded-full flex items-center justify-center">
                              <Users className="w-5 h-5 text-string-blue" />
                            </div>
                            <span className="text-sm font-medium text-string-navy/60 uppercase tracking-wider">Submissions</span>
                          </div>
                          <p className="text-3xl font-bold text-string-navy">{totalSubs}</p>
                        </div>
                        <div className="glass-panel rounded-2xl p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-10 h-10 bg-emerald-100 rounded-full flex items-center justify-center">
                              <TrendingUp className="w-5 h-5 text-emerald-600" />
                            </div>
                            <span className="text-sm font-medium text-string-navy/60 uppercase tracking-wider">Avg Score</span>
                          </div>
                          <p className="text-3xl font-bold text-string-navy">{avgPercent}%</p>
                        </div>
                        <div className="glass-panel rounded-2xl p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-10 h-10 bg-string-pink/10 rounded-full flex items-center justify-center">
                              <Award className="w-5 h-5 text-string-pink" />
                            </div>
                            <span className="text-sm font-medium text-string-navy/60 uppercase tracking-wider">Avg Correct</span>
                          </div>
                          <p className="text-3xl font-bold text-string-navy">
                            {totalSubs > 0 ? (totalCorrect / totalSubs).toFixed(1) : 0}
                            <span className="text-lg text-string-navy/40 ml-1">/ {wsSubmissions[0]?.scoreTotal || 0}</span>
                          </p>
                        </div>
                      </div>

                      {/* Score Distribution */}
                      <div className="glass-panel rounded-2xl p-6">
                        <h3 className="font-bold text-string-navy mb-4 flex items-center gap-2">
                          <BarChart3 className="w-5 h-5 text-string-blue" />
                          Score Distribution
                        </h3>
                        <div className="flex items-end gap-3 h-40">
                          {scoreDistribution.map((bucket, i) => (
                            <div key={i} className="flex-1 flex flex-col items-center gap-2">
                              <span className="text-xs font-bold text-string-navy/60">{bucket.count}</span>
                              <div className="w-full rounded-t-lg transition-all duration-500" style={{
                                height: `${(bucket.count / maxBucket) * 100}%`,
                                minHeight: bucket.count > 0 ? '8px' : '2px',
                                backgroundColor: bucket.color,
                                opacity: bucket.count > 0 ? 1 : 0.2,
                              }} />
                              <span className="text-[10px] font-medium text-string-navy/50 whitespace-nowrap">{bucket.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Hardest Questions */}
                        {elementBreakdown.length > 0 && (
                          <div className="glass-panel rounded-2xl p-6">
                            <h3 className="font-bold text-string-navy mb-4 flex items-center gap-2">
                              <TrendingUp className="w-5 h-5 text-string-pink" />
                              Question Difficulty
                            </h3>
                            <div className="space-y-3">
                              {elementBreakdown.map((item, i) => (
                                <div key={i}>
                                  <div className="flex justify-between items-center mb-1">
                                    <span className="text-xs font-medium text-string-navy/70 truncate max-w-[60%]">{item.label}</span>
                                    <span className={`text-xs font-bold ${item.correctRate >= 70 ? 'text-emerald-600' : item.correctRate >= 40 ? 'text-amber-600' : 'text-red-500'}`}>
                                      {item.correctRate}%
                                    </span>
                                  </div>
                                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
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
                        <div className="glass-panel rounded-2xl p-6">
                          <h3 className="font-bold text-string-navy mb-4 flex items-center gap-2">
                            <Users className="w-5 h-5 text-string-blue" />
                            Recent Submissions
                          </h3>
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {wsSubmissions.slice(0, 20).map((sub) => {
                              const pct = sub.scoreTotal > 0 ? Math.round((sub.scoreCorrect / sub.scoreTotal) * 100) : 0;
                              return (
                                <div key={sub.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 transition-colors">
                                  <div>
                                    <p className="text-sm font-medium text-string-navy">{sub.studentName || 'Anonymous'}</p>
                                    <p className="text-[10px] text-string-navy/40">{new Date(sub.submittedAt).toLocaleString()}</p>
                                  </div>
                                  <div className={`px-2 py-1 rounded-full text-xs font-bold ${
                                    pct >= 70 ? 'bg-emerald-100 text-emerald-700' : pct >= 40 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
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
                  <div className="glass-panel rounded-3xl p-12 text-center">
                    <Loader2 className="w-12 h-12 text-string-blue animate-spin mx-auto mb-4" />
                    <p className="text-string-navy/60">Loading marks...</p>
                  </div>
                ) : serverSubmissions.length === 0 ? (
                  <div className="glass-panel rounded-3xl p-12 text-center">
                    <Award className="w-16 h-16 text-string-navy/20 mx-auto mb-4" />
                    <p className="text-xl font-bold text-string-navy/40">No student submissions yet</p>
                    <p className="text-sm text-string-navy/40 mt-2">Share your worksheets with students to see their marks here.</p>
                  </div>
                ) : (
                  <div className="glass-panel rounded-2xl overflow-hidden">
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
                                <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                                  pct >= 70 ? 'bg-emerald-100 text-emerald-700'
                                  : pct >= 40 ? 'bg-amber-100 text-amber-700'
                                  : 'bg-red-100 text-red-700'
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
            <motion.div key="editor" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="flex-1 flex flex-col items-center overflow-hidden">
              {!image ? (
                <div className="glass-panel max-w-md w-full p-12 rounded-3xl text-center flex flex-col items-center gap-6 mt-20">
                  <div className="w-20 h-20 bg-string-blue/10 rounded-full flex items-center justify-center">
                    <Upload className="w-10 h-10 text-string-blue" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-string-navy mb-2">Upload Worksheet</h2>
                    <p className="text-string-navy/60">PDF, PNG, or JPG supported</p>
                  </div>
                  <label className="string-button-secondary w-full cursor-pointer flex items-center justify-center gap-2">
                    <Upload className="w-5 h-5" />
                    <span>Select File</span>
                    <input type="file" className="hidden" accept="image/*,application/pdf" onChange={handleUpload} />
                  </label>
                </div>
              ) : (
                <div className="w-full h-full flex gap-4 overflow-hidden">
                  {/* PDF Page Selector Sidebar */}
                  {isPdf && !isTestMode && totalPages > 1 && (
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

                  <div className="flex-1 flex flex-col gap-4 overflow-hidden">
                    <div className="flex justify-between items-center glass-panel p-3 rounded-2xl no-print">
                      <div className="flex items-center gap-3">
                        <input 
                          value={currentWorksheetName} 
                          onChange={(e) => setCurrentWorksheetName(e.target.value)}
                          className="bg-transparent font-bold text-string-navy text-lg outline-none border-b border-transparent focus:border-string-blue px-2"
                        />
                        {isPdf && (
                          <div className="flex items-center gap-2 px-3 py-1 bg-string-navy/5 rounded-full text-[10px] font-bold text-string-navy/60">
                            <FileText className="w-3 h-3" />
                            <span>Page {currentPage} of {totalPages}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2">
                      <button 
                        onClick={() => {
                          setIsTestMode(!isTestMode);
                          setShowResults(false);
                          setShowCorrectAnswer(false);
                          setSelectedElementId(null);
                        }}
                        className={`flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm transition-all duration-300
                          ${isTestMode ? 'bg-string-blue text-white shadow-lg' : 'bg-white/50 text-string-navy hover:bg-white'}
                        `}
                      >
                        {isTestMode ? <MousePointer2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                        <span>{isTestMode ? 'Back to Edit' : 'Test Mode'}</span>
                      </button>

                      <div className="w-px h-8 bg-string-navy/10 mx-1" />

                      {isTestMode ? (
                        <>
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
                        </>
                      ) : (
                        <>
                          <button onClick={handleDeleteSession} className="p-2 rounded-full bg-red-50 text-red-500 hover:bg-red-100 transition-colors" title="Delete Session">
                            <Trash2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={handlePrintAnswerKey}
                            className="flex items-center gap-2 py-2 px-4 rounded-xl font-bold text-sm bg-white/50 text-string-navy hover:bg-white transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={elements.length === 0 && matchingData.lines.length === 0}
                            title="Print Answer Key / طباعة نموذج الإجابة"
                          >
                            <Printer className="w-4 h-4" />
                            <span>Print Key</span>
                          </button>
                          <button
                            onClick={saveWorksheet}
                            className="string-button-primary flex items-center gap-2 py-2 px-4 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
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
                    className={`relative flex-1 glass-panel rounded-3xl overflow-hidden shadow-2xl select-none flex items-center justify-center p-8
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
                          className="absolute z-40 pointer-events-auto"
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

                    {(loading || pdfLoading) && (
                      <div className="absolute inset-0 bg-white/60 backdrop-blur-sm flex flex-col items-center justify-center gap-4 z-[100]">
                        <Loader2 className="w-12 h-12 text-string-blue animate-spin" />
                        <p className="font-bold text-string-navy animate-pulse">
                          {pdfLoading ? "Optimizing PDF for interaction..." : "Smart Analysis in Progress..."}
                        </p>
                      </div>
                    )}
                  </div>

                  {!isTestMode && (
                    <div className="bg-white/90 p-3 rounded-2xl border border-string-border flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-string-navy/60 no-print">
                      <div className="flex gap-4">
                        <div className="flex items-center gap-1"><TypeIcon className="w-3 h-3 text-string-blue" /><span>Smart Fill</span></div>
                        <div className="flex items-center gap-1"><ToggleLeft className="w-3 h-3 text-string-blue" /><span>True / False</span></div>
                        <div className="flex items-center gap-1"><Circle className="w-3 h-3 text-string-blue" /><span>Smart Circle</span></div>
                        <div className="flex items-center gap-1"><Layers className="w-3 h-3 text-string-blue" /><span>Smart Matching</span></div>
                      </div>
                      <div className="flex items-center gap-4">
                        {activeTool !== 'none' && (
                          <div className="flex items-center gap-2 text-string-pink">
                            <div className="w-1.5 h-1.5 bg-string-pink rounded-full animate-pulse" />
                            <span>Tool Active: {activeTool}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Floating Finish FAB — appears when student has any interaction in test mode */}
      <AnimatePresence>
        {isTestMode && !showResults && (Object.keys(userAnswers).length > 0 || Object.keys(mcSelections).length > 0 || studentConnections.length > 0) && (
          <motion.button
            initial={{ opacity: 0, scale: 0.5, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.5, y: 20 }}
            onClick={handleSubmit}
            className="fixed bottom-8 right-8 z-[100] bg-string-pink text-white font-bold px-8 py-4 rounded-full shadow-2xl shadow-string-pink/40 hover:scale-105 active:scale-95 transition-transform flex items-center gap-3 text-base no-print"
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
              <button onClick={handleReset} className="string-button-secondary flex items-center gap-2 py-2 px-4 text-sm">
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="relative z-10 p-2 text-center no-print">
        <p className="text-[8px] font-bold uppercase tracking-[0.2em] text-string-navy/40">&copy; String Education</p>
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
              className="bg-white rounded-3xl p-8 max-w-md w-full mx-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6 text-green-600" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-string-navy">Worksheet Saved!</h3>
                  <p className="text-sm text-string-navy/60">Share this link with your students</p>
                </div>
              </div>

              <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <Link2 className="w-4 h-4 text-string-blue shrink-0" />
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
                  className={`p-2 rounded-lg transition-colors shrink-0 ${linkCopied ? 'bg-green-500 text-white' : 'bg-string-blue text-white hover:bg-string-blue/90'}`}
                  title="Copy link"
                >
                  {linkCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => { setShowShareDialog(false); setView('gallery'); }}
                  className="flex-1 string-button-secondary py-2 text-sm"
                >
                  Go to Gallery
                </button>
                <button
                  onClick={() => setShowShareDialog(false)}
                  className="flex-1 string-button-primary py-2 text-sm"
                >
                  Keep Editing
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
