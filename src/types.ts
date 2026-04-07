// Matching system types (shared between App.tsx and StudentView.tsx)

export interface MatchingAnchor {
  id: string;
  x: number;   // normalized 0-1000
  y: number;
}

export interface TeacherLine {
  id: string;
  x1: number; y1: number;  // start point (normalized 0-1000)
  x2: number; y2: number;  // end point
  sourceId?: string;        // anchor ID at start
  targetId?: string;        // anchor ID at end
  mark?: number;            // question weight (defaults to 1)
}

export interface MatchingData {
  anchors?: MatchingAnchor[];  // anchor points placed by teacher
  lines: TeacherLine[];        // teacher's answer key connections
}

export interface StudentConnection {
  id: string;
  x1: number; y1: number;
  x2: number; y2: number;
  sourceId?: string;        // anchor ID at start
  targetId?: string;        // anchor ID at end
}

// One persisted page of a multi-page worksheet. The structure mirrors the
// per-page editor state cache so save → load can round-trip cleanly.
// `dimensions` is needed to render the page at the correct aspect ratio
// before the image has finished loading on the student's device.
export interface SavedPage {
  image: string;                       // base64 data URL of the page image
  dimensions: { width: number; height: number };
  elements: any[];                     // InteractiveElement[] (kept loose to avoid circular import)
  matching: MatchingData;
}

// Worksheet layout payload sent to/from the server. `pages` is optional —
// when present the worksheet is multi-page; when absent it's a legacy
// single-page worksheet (back-compat with rows saved before multi-page
// support landed). `printAnswersAllowed` controls whether students see the
// "Print with Answers" button on the shared link (defaults to true when
// missing for back-compat with worksheets saved before this flag landed).
export interface WorksheetLayoutPayload {
  elements: any[];
  matching: MatchingData;
  pages?: SavedPage[];
  printAnswersAllowed?: boolean;
}

// ---- Legacy types (for migration only) ----

interface LegacyMatchingAnchor {
  id: string;
  x: number;
  y: number;
  side: 'pulse' | 'brain';
}

interface LegacyMatchingPair {
  id: string;
  anchorA: string;
  anchorB: string;
}

interface LegacyMatchingConfig {
  anchors: LegacyMatchingAnchor[];
  pairs: LegacyMatchingPair[];
}

// Migrate old matching elements / MatchingConfig → new MatchingData
export function migrateMatchingElements(
  elements: any[],
  existingConfig?: any
): { elements: any[]; matching: MatchingData } {
  const nonMatchingElements = elements.filter(el => el.element_type !== 'matching');

  // Already new format (has lines array)
  if (existingConfig && existingConfig.lines && Array.isArray(existingConfig.lines)) {
    return {
      elements: nonMatchingElements,
      matching: existingConfig as MatchingData,
    };
  }

  // Old MatchingConfig format (anchors + pairs) → convert to new anchors + lines
  if (existingConfig && existingConfig.anchors && existingConfig.anchors.length > 0) {
    const legacy = existingConfig as LegacyMatchingConfig;
    const anchorMap = new Map<string, LegacyMatchingAnchor>();
    legacy.anchors.forEach(a => anchorMap.set(a.id, a));

    // Convert legacy anchors to new MatchingAnchor (drop 'side')
    const newAnchors: MatchingAnchor[] = legacy.anchors.map(a => ({
      id: a.id,
      x: a.x,
      y: a.y,
    }));

    const lines: TeacherLine[] = legacy.pairs.map((pair, idx) => {
      const a = anchorMap.get(pair.anchorA);
      const b = anchorMap.get(pair.anchorB);
      return {
        id: `migrated-line-${idx}`,
        x1: a ? a.x : 0,
        y1: a ? a.y : 0,
        x2: b ? b.x : 0,
        y2: b ? b.y : 0,
        sourceId: pair.anchorA,
        targetId: pair.anchorB,
      };
    });

    return {
      elements: nonMatchingElements,
      matching: { anchors: newAnchors, lines },
    };
  }

  // Old element-based matching (element_type: 'matching' with points)
  const lines: TeacherLine[] = [];
  elements
    .filter(el => el.element_type === 'matching' && el.points)
    .forEach((el, idx) => {
      lines.push({
        id: `migrated-line-${idx}`,
        x1: el.points.x1,
        y1: el.points.y1,
        x2: el.points.x2,
        y2: el.points.y2,
      });
    });

  return {
    elements: nonMatchingElements,
    matching: { lines },
  };
}
