import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("worksheets.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS worksheets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    image TEXT,
    layout TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// Migration: Add share_code column
try {
  db.exec(`ALTER TABLE worksheets ADD COLUMN share_code TEXT`);
} catch (e) {
  // Column already exists
}
try {
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_share_code ON worksheets(share_code)`);
} catch (e) {
  // Index already exists
}

// Submissions table
db.exec(`
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    worksheet_id INTEGER NOT NULL,
    student_name TEXT,
    answers TEXT NOT NULL,
    score_correct INTEGER NOT NULL,
    score_total INTEGER NOT NULL,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (worksheet_id) REFERENCES worksheets(id) ON DELETE CASCADE
  )
`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_submissions_worksheet ON submissions(worksheet_id)`);

// Migration: Add time_spent column to submissions
try {
  db.exec(`ALTER TABLE submissions ADD COLUMN time_spent INTEGER`);
} catch (e) {
  // Column already exists
}

function generateShareCode(length: number = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  // API Routes
  app.get("/api/worksheets", (req, res) => {
    const rows = db.prepare("SELECT * FROM worksheets ORDER BY created_at DESC").all();
    res.json(rows.map(row => ({
      ...row,
      layout: JSON.parse(row.layout as string)
    })));
  });

  app.get("/api/worksheets/share/:code", (req, res) => {
    const row = db.prepare("SELECT * FROM worksheets WHERE share_code = ?").get(req.params.code) as any;
    if (!row) {
      return res.status(404).json({ error: "Worksheet not found" });
    }
    res.json({
      ...row,
      layout: JSON.parse(row.layout as string)
    });
  });

  app.post("/api/worksheets", (req, res) => {
    const { name, image, layout } = req.body;

    let shareCode: string = '';
    for (let i = 0; i < 10; i++) {
      shareCode = generateShareCode();
      const existing = db.prepare("SELECT id FROM worksheets WHERE share_code = ?").get(shareCode);
      if (!existing) break;
    }

    const info = db.prepare("INSERT INTO worksheets (name, image, layout, share_code) VALUES (?, ?, ?, ?)")
      .run(name, image, JSON.stringify(layout), shareCode);
    res.json({ id: info.lastInsertRowid, share_code: shareCode });
  });

  app.delete("/api/worksheets/:id", (req, res) => {
    db.prepare("DELETE FROM worksheets WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // Submissions API
  app.post("/api/submissions", (req, res) => {
    const { worksheet_id, student_name, answers, score_correct, score_total, time_spent } = req.body;
    if (!worksheet_id || !answers || score_correct === undefined || score_total === undefined) {
      return res.status(400).json({ error: "Missing required fields" });
    }
    const info = db.prepare(
      "INSERT INTO submissions (worksheet_id, student_name, answers, score_correct, score_total, time_spent) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(worksheet_id, student_name || null, JSON.stringify(answers), score_correct, score_total, time_spent || null);
    res.json({ id: info.lastInsertRowid });
  });

  app.get("/api/worksheets/:id/submissions", (req, res) => {
    const rows = db.prepare(
      "SELECT * FROM submissions WHERE worksheet_id = ? ORDER BY submitted_at DESC"
    ).all(parseInt(req.params.id));
    res.json(rows.map((row: any) => ({
      ...row,
      answers: JSON.parse(row.answers)
    })));
  });

  // All submissions with worksheet name (for Marks dashboard)
  app.get("/api/submissions", (req, res) => {
    const rows = db.prepare(`
      SELECT s.id, s.worksheet_id, w.name AS worksheet_name,
             s.student_name, s.score_correct, s.score_total,
             s.time_spent, s.submitted_at
      FROM submissions s
      LEFT JOIN worksheets w ON s.worksheet_id = w.id
      ORDER BY s.submitted_at DESC
    `).all();
    res.json(rows);
  });

  app.get("/api/worksheets/:id/insights", (req, res) => {
    const worksheetId = parseInt(req.params.id);
    const worksheet = db.prepare("SELECT layout FROM worksheets WHERE id = ?").get(worksheetId) as any;
    if (!worksheet) return res.status(404).json({ error: "Worksheet not found" });

    const layout = JSON.parse(worksheet.layout);
    const submissions = db.prepare(
      "SELECT answers, score_correct, score_total FROM submissions WHERE worksheet_id = ?"
    ).all(worksheetId) as any[];

    const totalSubmissions = submissions.length;
    if (totalSubmissions === 0) {
      return res.json({ totalSubmissions: 0, averageScore: 0, averagePercent: 0, scoreDistribution: [], elementBreakdown: [] });
    }

    const totalCorrect = submissions.reduce((sum: number, s: any) => sum + s.score_correct, 0);
    const totalPossible = submissions.reduce((sum: number, s: any) => sum + s.score_total, 0);
    const averagePercent = totalPossible > 0 ? Math.round((totalCorrect / totalPossible) * 100) : 0;

    // Score distribution buckets
    const buckets = [0, 0, 0, 0, 0];
    submissions.forEach((s: any) => {
      const pct = s.score_total > 0 ? (s.score_correct / s.score_total) * 100 : 0;
      const idx = Math.min(Math.floor(pct / 20), 4);
      buckets[idx]++;
    });
    const scoreDistribution = [
      { label: '0-20%', count: buckets[0] },
      { label: '21-40%', count: buckets[1] },
      { label: '41-60%', count: buckets[2] },
      { label: '61-80%', count: buckets[3] },
      { label: '81-100%', count: buckets[4] },
    ];

    // Per-element breakdown
    const elementBreakdown: { label: string; correctRate: number }[] = [];
    const elements = layout.elements || [];

    // MC groups
    const mcGroups = new Set<string>();
    elements.forEach((el: any) => {
      if (el.element_type === 'multiple_choice' && el.Group_ID) mcGroups.add(el.Group_ID);
    });
    mcGroups.forEach(groupId => {
      let groupCorrect = 0;
      const groupElements = elements.filter((el: any) => el.Group_ID === groupId);
      const correctEl = groupElements.find((el: any) => el.logic?.toLowerCase() === 't');
      submissions.forEach((s: any) => {
        const answers = typeof s.answers === 'string' ? JSON.parse(s.answers) : s.answers;
        const mc = answers.multipleChoice || {};
        // Check if student selected the correct element
        if (correctEl) {
          const correctIdx = elements.indexOf(correctEl);
          const elId = `student-${correctIdx}`;
          const savedId = `saved-${worksheetId}-${correctIdx}`;
          if (mc[elId] === 'selected' || mc[savedId] === 'selected') groupCorrect++;
        }
      });
      elementBreakdown.push({
        label: `MC: ${groupId}`,
        correctRate: Math.round((groupCorrect / totalSubmissions) * 100)
      });
    });

    // Fill in blank
    elements.forEach((el: any, i: number) => {
      if (el.element_type === 'fill_in_the_blank') {
        let correct = 0;
        submissions.forEach((s: any) => {
          const answers = typeof s.answers === 'string' ? JSON.parse(s.answers) : s.answers;
          const fb = answers.fillBlanks || {};
          const studentId = `student-${i}`;
          const savedId = `saved-${worksheetId}-${i}`;
          const val = (fb[studentId] || fb[savedId] || '').trim().toLowerCase();
          if (val === el.logic.trim().toLowerCase()) correct++;
        });
        elementBreakdown.push({
          label: `Fill: "${el.logic.substring(0, 15)}"`,
          correctRate: Math.round((correct / totalSubmissions) * 100)
        });
      }
    });

    // Matching pairs
    const matching = layout.matching;
    if (matching && matching.pairs) {
      matching.pairs.forEach((pair: any, i: number) => {
        let correct = 0;
        submissions.forEach((s: any) => {
          const answers = typeof s.answers === 'string' ? JSON.parse(s.answers) : s.answers;
          const conns = answers.matchingConnections || [];
          const found = conns.some((c: any) =>
            (c.startAnchorId === pair.anchorA && c.endAnchorId === pair.anchorB) ||
            (c.startAnchorId === pair.anchorB && c.endAnchorId === pair.anchorA)
          );
          if (found) correct++;
        });
        elementBreakdown.push({
          label: `Match #${i + 1}`,
          correctRate: Math.round((correct / totalSubmissions) * 100)
        });
      });
    }

    res.json({
      totalSubmissions,
      averageScore: (totalCorrect / totalSubmissions).toFixed(1),
      averagePercent,
      scoreDistribution,
      elementBreakdown: elementBreakdown.sort((a, b) => a.correctRate - b.correctRate)
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
