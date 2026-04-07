import { GoogleGenAI, Type } from "@google/genai";

const GEMINI_MODEL = "gemini-3-flash-preview"; // Using latest flash for fast vision analysis

export interface WorksheetElement {
  element_type: "matching" | "multiple_choice" | "fill_in_the_blank" | "true_false";
  coordinates: [number, number, number, number]; // [x, y, w, h] normalized 0-1000
  logic: string;
  Group_ID?: string;
}

export interface WorksheetLayout {
  elements: WorksheetElement[];
  matching?: import('../types').MatchingData;
}

/* ═══════════════════════════════════════════════════════════════
   AI MODE — Generate worksheet questions from uploaded content
   ═══════════════════════════════════════════════════════════════ */

export interface GeneratedQuestion {
  type: 'fill_in_the_blank' | 'multiple_choice' | 'true_false';
  question: string;
  answer: string;           // correct answer
  options?: string[];        // for MC: array of choices (including the correct one)
  mark: number;
}

export interface AIGenerationConfig {
  numQuestions: number;
  totalMarks: number;
  difficulty: 'easy' | 'medium' | 'hard';
}

export async function generateQuestionsFromContent(
  dataUrl: string,
  config: AIGenerationConfig
): Promise<GeneratedQuestion[]> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

  const mimeTypeMatch = dataUrl.match(/^data:(.*);base64,(.*)$/);
  const mimeType = mimeTypeMatch ? mimeTypeMatch[1] : "image/jpeg";
  const base64Data = mimeTypeMatch ? mimeTypeMatch[2] : dataUrl;

  const markPerQuestion = Math.max(1, Math.round(config.totalMarks / config.numQuestions));
  const remainder = config.totalMarks - (markPerQuestion * config.numQuestions);

  const prompt = `
    Role: You are an expert educational worksheet generator for the "String Education" platform.

    TASK: Analyze the uploaded document/image, extract its educational content, and generate EXACTLY ${config.numQuestions} interactive questions based on it.

    DIFFICULTY LEVEL: ${config.difficulty.toUpperCase()}
    - Easy: Basic recall, simple vocabulary, direct fact questions
    - Medium: Comprehension, application, moderate complexity
    - Hard: Analysis, inference, challenging multi-step reasoning

    TOTAL MARKS: ${config.totalMarks} (distribute as ${markPerQuestion} marks per question${remainder !== 0 ? `, give the first question ${markPerQuestion + remainder} marks to total exactly ${config.totalMarks}` : ''})

    QUESTION TYPES TO GENERATE (mix them for variety):
    1. "fill_in_the_blank" — A sentence with a key word removed. "answer" = the correct word.
    2. "multiple_choice" — A question with exactly 4 options. "answer" = the correct option text. "options" = array of 4 strings including the correct one.
    3. "true_false" — A statement. "answer" = "true" or "false".

    RULES:
    - Questions MUST be derived from the actual content in the uploaded file
    - Each question must be clear, educational, and age-appropriate
    - For MC, always provide exactly 4 options with one correct answer
    - Mix question types: roughly 40% fill-in-blank, 40% multiple-choice, 20% true/false
    - The "question" field should be a complete sentence or question
    - For fill-in-blank, use "______" in the question where the answer goes
    - Generate EXACTLY ${config.numQuestions} questions, no more, no less
  `;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                mark: { type: Type.NUMBER },
              },
              required: ["type", "question", "answer", "mark"],
            },
          },
        },
        required: ["questions"],
      },
    },
  });

  const result = JSON.parse(response.text || '{"questions":[]}');
  return (result.questions || []) as GeneratedQuestion[];
}

export async function analyzeWorksheet(dataUrl: string): Promise<WorksheetLayout> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  
  // Extract mime type and base64 data
  const mimeTypeMatch = dataUrl.match(/^data:(.*);base64,(.*)$/);
  const mimeType = mimeTypeMatch ? mimeTypeMatch[1] : "image/jpeg";
  const base64Data = mimeTypeMatch ? mimeTypeMatch[2] : dataUrl;

  const prompt = `
    Role: You are the "String Interactive Canvas Engine." Your job is to process uploaded worksheets and enable the teacher to add interactive layers (LiveWorksheet style).

    ===== MOST IMPORTANT RULE =====
    EACH GROUP OF BRACKETED/PARENTHESIZED OPTIONS IS A SEPARATE, INDEPENDENT GROUP.
    A single sentence may contain MULTIPLE groups (e.g., two sets of parentheses).
    NEVER EVER give two different groups the same Group_ID.
    Options on DIFFERENT lines/sentences MUST have DIFFERENT Group_IDs.
    ===============================

    1. Semantic Grouping & Layout Analysis:
    - Scan the worksheet line by line, top to bottom.
    - Each SET of parenthesized/bracketed options is ONE independent group needing its own Group_ID.
    - If a sentence has TWO sets of brackets, that means TWO Group_IDs for that sentence.
    - Assign Group_IDs sequentially: q1, q2, q3, etc. — one per bracket group, NOT per sentence.

    EXAMPLE - ONE bracket group per sentence (common):
    If you see:
      1. Sara (play – plays – is playing) tennis every Sunday.
      2. They (go – goes – are going) to school by bus.
    You MUST create:
      - Group_ID "q1": 3 elements for "play", "plays", "is playing" (sentence 1)
      - Group_ID "q2": 3 elements for "go", "goes", "are going" (sentence 2)

    EXAMPLE - MULTIPLE bracket groups in ONE sentence:
    If you see:
      1. She (play – plays) guitar and (sing – sings) well.
    You MUST create:
      - Group_ID "q1": 2 elements for "play", "plays" (first bracket group)
      - Group_ID "q2": 2 elements for "sing", "sings" (second bracket group)
    WRONG: Giving all 4 elements the same Group_ID. The student must select one from EACH group.

    EXAMPLE - Standard multiple choice (A/B/C/D format):
    If you see:
      1. What is 2+2?   A) 3   B) 4   C) 5
    Then A, B, C share the SAME Group_ID "q1" because they are choices for ONE question.

    2. Tool Activation:
    - SMART FILL (Text Inputs): Scan for blank lines, underlines (______), or empty boxes.
      CRITICAL: The coordinates [x, y, w, h] must TIGHTLY wrap ONLY the underscore/blank area.
      Do NOT include the surrounding sentence text — only the blank gap itself.
      The width should match only the blank space, and the height should match only the single line height.
      Logic = the correct answer text.
    - SMART SELECTION (Choice Circles): For each option word/phrase, create a SEPARATE multiple_choice element with tight coordinates around that specific word. Logic = "t" if correct, "" if not. All options for the same sentence share ONE Group_ID.
    - SMART MATCHING (Connect Lines): Identify logical pairs on left and right. Provide anchor point coordinates.

    3. Output Requirement:
    Output a JSON structure containing a list of elements, each with:
    {"element_type": "...", "coordinates": [x, y, w, h], "logic": "...", "Group_ID": "..."}

    Coordinates must be [x, y, width, height] normalized to 0-1000.
    "logic" should contain the correct answer (use "t" for correct multiple choice options, "" for incorrect ones).
    Group_ID is REQUIRED for all multiple_choice elements. Each sentence = one unique Group_ID (q1, q2, q3, ...).

    FINAL CHECK: Before outputting, verify that no two sentences share the same Group_ID.
  `;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          elements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                element_type: { type: Type.STRING },
                coordinates: {
                  type: Type.ARRAY,
                  items: { type: Type.NUMBER },
                },
                logic: { type: Type.STRING },
                Group_ID: { type: Type.STRING },
              },
              required: ["element_type", "coordinates", "logic", "Group_ID"],
            },
          },
        },
        required: ["elements"],
      },
    },
  });

  try {
    const result = JSON.parse(response.text || "{}");
    // Post-processing: split any Group_ID whose MC elements span multiple lines
    if (result.elements) {
      console.log('[Gemini] Raw groups before split:',
        [...new Set(result.elements.filter((e: any) => e.element_type === 'multiple_choice').map((e: any) => e.Group_ID))]);
      result.elements = splitMultiLineGroups(result.elements);
      console.log('[Gemini] Groups after split:',
        [...new Set(result.elements.filter((e: any) => e.element_type === 'multiple_choice').map((e: any) => e.Group_ID))]);
    }
    return result as WorksheetLayout;
  } catch (error) {
    console.error("Failed to parse Gemini response:", error);
    throw new Error("Failed to analyze worksheet");
  }
}

/**
 * Safety net: Split MC groups that span multiple lines OR contain multiple
 * distinct bracket groups on the same line.
 *
 * Step 1: Split by Y-coordinate (different lines → different groups)
 * Step 2: Within each Y-line cluster, split by X-gap (large horizontal gap
 *         between options → separate bracket groups on the same sentence)
 */
function splitMultiLineGroups(elements: WorksheetElement[]): WorksheetElement[] {
  const Y_THRESHOLD = 12; // Options within 12 units of cluster anchor = same line
  const X_GAP_THRESHOLD = 60; // Horizontal gap > 60 units between sorted options = separate group

  // Collect MC elements by Group_ID
  const groupMap = new Map<string, WorksheetElement[]>();
  elements.forEach(el => {
    if (el.element_type === 'multiple_choice' && el.Group_ID) {
      const arr = groupMap.get(el.Group_ID) || [];
      arr.push(el);
      groupMap.set(el.Group_ID, arr);
    }
  });

  let subGroupCounter = 0;
  const remapping = new Map<WorksheetElement, string>();

  groupMap.forEach((groupEls, groupId) => {
    if (groupEls.length <= 1) return;

    // Step 1: Cluster by Y-coordinate
    const sortedByY = [...groupEls].sort((a, b) => a.coordinates[1] - b.coordinates[1]);
    const yClusters: WorksheetElement[][] = [];
    let currentCluster: WorksheetElement[] = [sortedByY[0]];
    let clusterAnchorY = sortedByY[0].coordinates[1];

    for (let i = 1; i < sortedByY.length; i++) {
      const currY = sortedByY[i].coordinates[1];
      if (Math.abs(currY - clusterAnchorY) <= Y_THRESHOLD) {
        currentCluster.push(sortedByY[i]);
      } else {
        yClusters.push(currentCluster);
        currentCluster = [sortedByY[i]];
        clusterAnchorY = currY;
      }
    }
    yClusters.push(currentCluster);

    // Step 2: Within each Y-cluster, split by X-gap
    const finalClusters: WorksheetElement[][] = [];
    for (const yCluster of yClusters) {
      if (yCluster.length <= 1) {
        finalClusters.push(yCluster);
        continue;
      }
      // Sort by X within this line
      const sortedByX = [...yCluster].sort((a, b) => a.coordinates[0] - b.coordinates[0]);
      let xCluster: WorksheetElement[] = [sortedByX[0]];

      for (let i = 1; i < sortedByX.length; i++) {
        const prevRight = sortedByX[i - 1].coordinates[0] + sortedByX[i - 1].coordinates[2];
        const currLeft = sortedByX[i].coordinates[0];
        const gap = currLeft - prevRight;
        if (gap > X_GAP_THRESHOLD) {
          // Large gap — separate bracket group
          finalClusters.push(xCluster);
          xCluster = [sortedByX[i]];
        } else {
          xCluster.push(sortedByX[i]);
        }
      }
      finalClusters.push(xCluster);
    }

    // If only 1 final cluster, no split needed
    if (finalClusters.length <= 1) return;

    console.log(`[SplitGroups] Group "${groupId}" → ${finalClusters.length} sub-groups`);
    finalClusters.forEach((cluster, idx) => {
      const newGroupId = idx === 0 ? groupId : `${groupId}_g${++subGroupCounter}`;
      cluster.forEach(el => remapping.set(el, newGroupId));
    });
  });

  // Apply remapping
  if (remapping.size === 0) return elements;

  return elements.map(el => {
    const newGroupId = remapping.get(el);
    if (newGroupId) {
      return { ...el, Group_ID: newGroupId };
    }
    return el;
  });
}
