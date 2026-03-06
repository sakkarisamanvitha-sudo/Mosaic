import express from "express";
import { createServer as createViteServer } from "vite";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_FILE = path.join(__dirname, "mosaic.db");
const db = new Database(DB_FILE);

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    assessment_id TEXT,
    candidate_name TEXT NOT NULL,
    candidate_email TEXT NOT NULL,
    role_title TEXT NOT NULL,
    answers TEXT NOT NULL,
    evaluation TEXT,
    comment TEXT,
    status TEXT DEFAULT 'pending',
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed dummy data if empty
const submissionCount = db.prepare("SELECT COUNT(*) as count FROM submissions").get() as { count: number };
if (submissionCount.count === 0) {
  const insertSub = db.prepare(`
    INSERT INTO submissions (id, candidate_name, candidate_email, role_title, answers, evaluation, comment, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const dummySubmissions = [
    {
      id: "sub1",
      candidate_name: "Aarav Mehta",
      candidate_email: "aarav.mehta@example.com",
      role_title: "Associate Brand Manager",
      answers: JSON.stringify({ q0: "Sample answer" }),
      evaluation: JSON.stringify({
        total_score: 91,
        ai_detection_score: 12,
        strengths: ["Strategic thinking", "Market awareness"],
        weaknesses: ["Technical depth"],
        recommendation: "Strong Hire",
        reasoning: "Aarav demonstrates exceptional understanding of brand positioning.",
        question_scores: { q0: { score: 4, confidence: 95, evidence: "Direct match" } }
      }),
      comment: "Excellent candidate.",
      status: "evaluated"
    },
    {
      id: "sub2",
      candidate_name: "Priya Nair",
      candidate_email: "priya.nair@example.com",
      role_title: "Associate Brand Manager",
      answers: JSON.stringify({ q0: "Sample answer" }),
      evaluation: JSON.stringify({
        total_score: 83,
        ai_detection_score: 25,
        strengths: ["Execution focus"],
        weaknesses: ["Strategic nuance"],
        recommendation: "Hire",
        reasoning: "Priya is a solid professional with good execution skills.",
        question_scores: { q0: { score: 3, confidence: 88, evidence: "Meets expectations" } }
      }),
      comment: "",
      status: "evaluated"
    }
  ];

  for (const sub of dummySubmissions) {
    insertSub.run(sub.id, sub.candidate_name, sub.candidate_email, sub.role_title, sub.answers, sub.evaluation, sub.comment, sub.status);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Get assessment by ID
  app.get("/api/assessments/:id", (req, res) => {
    const row = db.prepare("SELECT data FROM assessments WHERE id = ?").get(req.params.id) as { data: string } | undefined;
    if (row) {
      res.json(JSON.parse(row.data));
    } else {
      res.status(404).json({ error: "Assessment not found" });
    }
  });

  // Save assessment
  app.post("/api/assessments", (req, res) => {
    const { assessment } = req.body;
    const id = Math.random().toString(36).substring(2, 8);
    db.prepare("INSERT INTO assessments (id, data) VALUES (?, ?)").run(id, JSON.stringify(assessment));
    res.json({ id });
  });

  // Get all submissions
  app.get("/api/submissions", (req, res) => {
    const rows = db.prepare("SELECT * FROM submissions ORDER BY timestamp DESC").all() as any[];
    const submissions = rows.map(row => ({
      ...row,
      answers: JSON.parse(row.answers),
      evaluation: row.evaluation ? JSON.parse(row.evaluation) : null
    }));
    res.json(submissions);
  });

  // Save submission
  app.post("/api/submissions", (req, res) => {
    const { submission } = req.body;
    const id = Math.random().toString(36).substring(2, 10);
    db.prepare(`
      INSERT INTO submissions (id, assessment_id, candidate_name, candidate_email, role_title, answers, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      submission.assessment_id,
      submission.candidate_name,
      submission.candidate_email,
      submission.role_title,
      JSON.stringify(submission.answers),
      'pending'
    );
    
    const newSubmission = db.prepare("SELECT * FROM submissions WHERE id = ?").get(id) as any;
    res.json({
      ...newSubmission,
      answers: JSON.parse(newSubmission.answers)
    });
  });

  // Update submission
  app.put("/api/submissions/:id", (req, res) => {
    const { evaluation, comment, status } = req.body;
    
    if (evaluation) {
      db.prepare("UPDATE submissions SET evaluation = ?, status = 'evaluated' WHERE id = ?").run(JSON.stringify(evaluation), req.params.id);
    }
    if (comment !== undefined) {
      db.prepare("UPDATE submissions SET comment = ? WHERE id = ?").run(comment, req.params.id);
    }
    if (status) {
      db.prepare("UPDATE submissions SET status = ? WHERE id = ?").run(status, req.params.id);
    }

    const updated = db.prepare("SELECT * FROM submissions WHERE id = ?").get(req.params.id) as any;
    if (updated) {
      res.json({
        ...updated,
        answers: JSON.parse(updated.answers),
        evaluation: updated.evaluation ? JSON.parse(updated.evaluation) : null
      });
    } else {
      res.status(404).json({ error: "Submission not found" });
    }
  });

  // Delete submission
  app.delete("/api/submissions/:id", (req, res) => {
    db.prepare("DELETE FROM submissions WHERE id = ?").run(req.params.id);
    res.json({ success: true });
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
