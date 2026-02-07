import express from "express";
import cors from "cors";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import Groq from "groq-sdk";
import dotenv from "dotenv";
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, relative, extname } from "path";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "100mb" }));

// ═══════════════════════════════════════════════
// MULTI-PROVIDER LLM CONFIGURATION
// ═══════════════════════════════════════════════
const PROVIDERS = {
  anthropic: {
    name: "Anthropic",
    keyEnv: "ANTHROPIC_API_KEY",
    models: [
      { id: "claude-sonnet-4-20250514", name: "Claude Sonnet 4", maxOutput: 16384 },
      { id: "claude-haiku-4-20250414", name: "Claude Haiku 4", maxOutput: 8192 },
      { id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet", maxOutput: 8192 },
      { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku", maxOutput: 8192 },
    ],
  },
  openai: {
    name: "OpenAI",
    keyEnv: "OPENAI_API_KEY",
    models: [
      { id: "gpt-4o", name: "GPT-4o", maxOutput: 16384 },
      { id: "gpt-4o-mini", name: "GPT-4o Mini", maxOutput: 16384 },
      { id: "gpt-4-turbo", name: "GPT-4 Turbo", maxOutput: 4096 },
      { id: "o3-mini", name: "o3-mini", maxOutput: 16384 },
    ],
  },
  groq: {
    name: "Groq",
    keyEnv: "GROQ_API_KEY",
    models: [
      { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B", maxOutput: 8192 },
      { id: "llama-3.1-8b-instant", name: "Llama 3.1 8B", maxOutput: 8192 },
      { id: "mixtral-8x7b-32768", name: "Mixtral 8x7B", maxOutput: 8192 },
      { id: "gemma2-9b-it", name: "Gemma 2 9B", maxOutput: 8192 },
    ],
  },
};

// Initialize clients for providers that have keys
const clients = {};
if (process.env.ANTHROPIC_API_KEY) {
  clients.anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}
if (process.env.OPENAI_API_KEY) {
  clients.openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}
if (process.env.GROQ_API_KEY) {
  clients.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
}

// Active model — defaults
let activeProvider = Object.keys(clients)[0] || "anthropic";
let activeModel = PROVIDERS[activeProvider]?.models[0]?.id || "claude-sonnet-4-20250514";

function getMaxOutput(provider, model) {
  const m = PROVIDERS[provider]?.models.find(m => m.id === model);
  return m?.maxOutput || 8192;
}

// ─── Agent config (maxTokens set dynamically based on model) ───
function getAgentConfig(provider, model) {
  const maxOut = getMaxOutput(provider, model);
  return {
    1: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "Requirements" },
    2: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "PRD & Tech Spec" },
    3: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "PRD Evaluation" },
    4: { maxTokens: maxOut, chunked: false, label: "Architecture" },
    5: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "Architecture Eval" },
    6: { maxTokens: maxOut, chunked: true, label: "Code Generation" },
    7: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "Execution Validation" },
    8: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "QA Testing" },
    9: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "Documentation" },
    10: { maxTokens: maxOut, chunked: true, label: "UI/UX Design" },
    11: { maxTokens: Math.min(8192, maxOut), chunked: false, label: "UI Testing" },
  };
}

// ═══════════════════════════════════════════════
// 8 CODE GENERATION BATCHES
// ═══════════════════════════════════════════════
const CODE_BATCHES = [
  {
    label: "Batch 1/8: Project Scaffold + Config",
    prompt: `Generate BATCH 1 of 8: Project scaffold, configuration, and environment setup.
Return ONLY this JSON:
{"batchId":1,"projectStructure":{"name":"string","directories":["path/ - description"],"totalFiles":0,"totalLinesOfCode":0},"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}],"dependencies":{"production":{"pkg":"^version"},"development":{"pkg":"^version"}},"scripts":{"dev":"cmd","build":"cmd","test":"cmd","lint":"cmd","migrate":"cmd"}}
Generate: package.json, tsconfig.json, .env.example, docker-compose.yml, Dockerfile, .eslintrc.js, test config. FULL production-ready code.`
  },
  {
    label: "Batch 2/8: Database Models + Migrations",
    prompt: `Generate BATCH 2 of 8: Database models, schemas, migrations, seed data.
Return ONLY JSON: {"batchId":2,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}]}
Generate: DB config, 5-8 models with all fields/types/validations/relationships, migration files, seed data, types file, repository base class. FULL code.`
  },
  {
    label: "Batch 3/8: Core Backend Services",
    prompt: `Generate BATCH 3 of 8: Core backend business logic services.
Return ONLY JSON: {"batchId":3,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}]}
Generate: Auth service, 3 domain services, event/notification service, file upload service. Full implementation with validation, error handling, logging.`
  },
  {
    label: "Batch 4/8: API Layer + Middleware",
    prompt: `Generate BATCH 4 of 8: API routes, controllers, middleware, server entry.
Return ONLY JSON: {"batchId":4,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}]}
Generate: Server entry, auth/error/rate-limit/validation middleware, auth routes, primary resource routes, secondary routes, API response helpers. Full implementations.`
  },
  {
    label: "Batch 5/8: Frontend Core + State",
    prompt: `Generate BATCH 5 of 8: Frontend app core, state management, services.
Return ONLY JSON: {"batchId":5,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}]}
Generate: App.tsx, API client, auth context, state store, custom hooks, types, router, theme config. Full React/TypeScript.`
  },
  {
    label: "Batch 6/8: Frontend Pages + Components",
    prompt: `Generate BATCH 6 of 8: Frontend pages and reusable UI components.
Return ONLY JSON: {"batchId":6,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}]}
Generate: Login, Dashboard, List, Detail, Settings pages + Layout, DataTable, Form, Modal, Toast components. Full JSX with styling.`
  },
  {
    label: "Batch 7/8: Tests",
    prompt: `Generate BATCH 7 of 8: Comprehensive test suites.
Return ONLY JSON: {"batchId":7,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}],"testSummary":{"unitTests":0,"integrationTests":0,"e2eTests":0,"estimatedCoverage":"string"}}
Generate: Auth unit tests (8+), domain service tests (10+), API integration tests (8+), resource tests (10+), DB tests (5+), component tests (5+ each), E2E tests (5+), test helpers.`
  },
  {
    label: "Batch 8/8: DevOps + Docs",
    prompt: `Generate BATCH 8 of 8: CI/CD, Kubernetes, monitoring, documentation.
Return ONLY JSON: {"batchId":8,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full working code"}],"dockerConfig":"Dockerfile content","envVariables":["VAR - description"]}
Generate: GitHub Actions CI/CD, K8s manifests, Terraform, monitoring config, README.md, API docs, CONTRIBUTING.md, nginx config. Production-grade.`
  }
];

// ═══════════════════════════════════════════════
// UI/UX GENERATION BATCHES (Agent 10) — 4 batches
// ═══════════════════════════════════════════════
const UI_BATCHES = [
  {
    label: "UI 1/4: Design System + Theme",
    prompt: `Generate UI BATCH 1 of 4: Design system, theme, global styles, layout primitives.
Return ONLY JSON: {"batchId":1,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full code"}]}
Generate: Theme config (glassmorphism dark theme, neon accents, gradients), global CSS with animations, Layout components (AppShell, Sidebar, Header), typography, responsive hooks.
Make it FUTURISTIC and STUNNING — glass effects, subtle gradients, micro-animations, enterprise grade.`
  },
  {
    label: "UI 2/4: Component Library",
    prompt: `Generate UI BATCH 2 of 4: Complete reusable component library.
Return ONLY JSON: {"batchId":2,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full code"}]}
Generate: Button (variants), Input/Select/DatePicker, Modal/Drawer/Dialog, DataTable (sort/filter/paginate), Card/Badge/Avatar/Skeleton, Toast system, Tabs/Accordion/Stepper.
All with: hover states, focus rings, keyboard nav, aria labels, smooth transitions.`
  },
  {
    label: "UI 3/4: Pages + Views",
    prompt: `Generate UI BATCH 3 of 4: All application pages.
Return ONLY JSON: {"batchId":3,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full code"}]}
Generate: Login/Register (validation, social auth), Dashboard (charts, stats, activity), List page (DataTable, search, filters), Detail/Edit page, Settings page, 404 page.
All must: use design system, have loading/error/empty states, be fully responsive.`
  },
  {
    label: "UI 4/4: Advanced Features",
    prompt: `Generate UI BATCH 4 of 4: Advanced UI features.
Return ONLY JSON: {"batchId":4,"keyFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"full code"}]}
Generate: Command palette (Cmd+K), global search, dark/light theme toggle, drag-and-drop file upload, chart components, notification bell, keyboard shortcuts.
Make everything feel PREMIUM — 60fps animations, instant feedback, no jank.`
  }
];

// ═══════════════════════════════════════════════
// MULTI-PROVIDER LLM CALL
// ═══════════════════════════════════════════════
async function callLLM(system, prompt, maxTokens, label, provider, model) {
  const p = provider || activeProvider;
  const m = model || activeModel;
  const client = clients[p];

  if (!client) throw new Error(`No API key configured for ${p}. Set ${PROVIDERS[p]?.keyEnv} in .env`);

  // Cap maxTokens to model's limit
  const modelMax = getMaxOutput(p, m);
  const tokens = Math.min(maxTokens, modelMax);

  console.log(`   📡 [${PROVIDERS[p].name}/${m}] ${label} (max: ${tokens} tok)`);

  for (let attempt = 1; attempt <= 5; attempt++) {
    const t0 = Date.now();
    try {
      let text, stopReason, outputTokens;

      if (p === "anthropic") {
        const msg = await client.messages.create({
          model: m, max_tokens: tokens, system,
          messages: [{ role: "user", content: prompt }],
        });
        text = msg.content.map(b => b.type === "text" ? b.text : "").join("");
        stopReason = msg.stop_reason === "end_turn" ? "end_turn" : msg.stop_reason;
        outputTokens = msg.usage?.output_tokens || 0;

      } else if (p === "openai") {
        const msg = await client.chat.completions.create({
          model: m, max_tokens: tokens,
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
        });
        text = msg.choices[0]?.message?.content || "";
        stopReason = msg.choices[0]?.finish_reason === "stop" ? "end_turn" : "max_tokens";
        outputTokens = msg.usage?.completion_tokens || 0;

      } else if (p === "groq") {
        const msg = await client.chat.completions.create({
          model: m, max_tokens: tokens,
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
        });
        text = msg.choices[0]?.message?.content || "";
        stopReason = msg.choices[0]?.finish_reason === "stop" ? "end_turn" : "max_tokens";
        outputTokens = msg.usage?.completion_tokens || 0;

      } else {
        throw new Error(`Unknown provider: ${p}`);
      }

      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`   📊 stop=${stopReason} tokens=${outputTokens} time=${sec}s`);
      console.log(`   📊 head: ${text.slice(0, 120).replace(/\n/g, "\\n")}`);
      console.log(`   📊 tail: ...${text.slice(-100).replace(/\n/g, "\\n")}`);

      return { text, stopReason, outputTokens };

    } catch (err) {
      const isRateLimit = err.status === 429 || err.code === "rate_limit_exceeded" ||
        (err.message && (err.message.includes("rate_limit") || err.message.includes("Rate limit")));
      if (isRateLimit && attempt < 5) {
        const delay = Math.min(15 * Math.pow(2, attempt - 1), 120);
        console.log(`   ⏳ Rate limited — waiting ${delay}s before retry ${attempt + 1}/5...`);
        await new Promise(r => setTimeout(r, delay * 1000));
        continue;
      }
      throw err;
    }
  }
}

// ─── Context compression ───
function compressForAgent(agentId, fullOutput) {
  if (!fullOutput) return "No previous output.";
  if (agentId === 6) {
    return JSON.stringify({
      pattern: fullOutput.systemArchitecture?.pattern,
      components: fullOutput.systemArchitecture?.components?.map(c => `${c.name} (${c.type}: ${c.technology}) — ${c.responsibility}`),
      services: fullOutput.backendArchitecture?.services?.map(s => ({ name: s.name, responsibility: s.responsibility, endpoints: s.endpoints, dependencies: s.dependencies })),
      tables: fullOutput.databaseArchitecture?.tables?.map(t => ({ name: t.name, columns: t.columns, indexes: t.indexes, relationships: t.relationships })),
      security: fullOutput.securityArchitecture,
      frontend: fullOutput.frontendArchitecture,
      scalability: fullOutput.scalabilityDesign,
      middleware: fullOutput.backendArchitecture?.middleware,
      patterns: fullOutput.backendArchitecture?.patterns,
    });
  }
  if (agentId >= 7 && fullOutput.projectStructure) {
    return JSON.stringify({
      projectName: fullOutput.projectStructure?.name,
      directories: fullOutput.projectStructure?.directories,
      totalFiles: fullOutput.projectStructure?.totalFiles,
      totalLinesOfCode: fullOutput.projectStructure?.totalLinesOfCode,
      fileList: fullOutput.keyFiles?.map(f => `${f.path} [${f.language}, ${f.linesOfCode} LOC] — ${f.description}`),
      dependencies: fullOutput.dependencies,
      scripts: fullOutput.scripts,
      envVariables: fullOutput.envVariables,
      testSummary: fullOutput.testSummary,
    });
  }
  const str = JSON.stringify(fullOutput);
  return str.length > 20000 ? str.slice(0, 20000) + "\n...[truncated]" : str;
}

// ─── JSON extraction ───
function extractJSON(text) {
  let s = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
  const i = s.indexOf("{");
  const j = s.lastIndexOf("}");
  if (i !== -1 && j !== -1) s = s.slice(i, j + 1);
  return JSON.parse(s);
}

const SYSTEM_PROMPT = `You are an autonomous multi-agent coding system producing enterprise-grade outputs.

ABSOLUTE RULES:
1. Respond with ONLY a valid JSON object. Start with { and end with }
2. No markdown, no backticks, no preamble, no trailing text
3. All string values in description fields: max 2 sentences
4. Code in "content" fields: FULL production-ready implementation (not abbreviated)
5. Properly escape all special characters in JSON strings
6. Write REAL working code — no TODOs, no placeholders, no "// implement here"`;

// ═══════════════════════════════════════════════
// API: List available models & providers
// ═══════════════════════════════════════════════
app.get("/api/models", (_, res) => {
  const available = {};
  for (const [key, provider] of Object.entries(PROVIDERS)) {
    available[key] = {
      name: provider.name,
      configured: !!clients[key],
      models: provider.models,
    };
  }
  res.json({
    providers: available,
    active: { provider: activeProvider, model: activeModel },
  });
});

// API: Set active model
app.post("/api/models/set", (req, res) => {
  const { provider, model } = req.body;
  if (!PROVIDERS[provider]) return res.status(400).json({ error: `Unknown provider: ${provider}` });
  if (!clients[provider]) return res.status(400).json({ error: `No API key for ${provider}. Set ${PROVIDERS[provider].keyEnv} in .env` });
  if (!PROVIDERS[provider].models.find(m => m.id === model)) return res.status(400).json({ error: `Unknown model: ${model}` });

  activeProvider = provider;
  activeModel = model;
  console.log(`\n🔄 Switched to ${PROVIDERS[provider].name} / ${model} (max: ${getMaxOutput(provider, model)} tokens)`);
  res.json({ provider: activeProvider, model: activeModel, maxOutput: getMaxOutput(provider, model) });
});

// ═══════════════════════════════════════════════
// MAIN AGENT ENDPOINT
// ═══════════════════════════════════════════════
app.post("/api/agent", async (req, res) => {
  const { system, prompt, agentId, prevOutput, provider: reqProvider, model: reqModel } = req.body;
  const provider = reqProvider || activeProvider;
  const model = reqModel || activeModel;
  const config = getAgentConfig(provider, model)[agentId];

  console.log(`\n${"═".repeat(70)}`);
  console.log(`🤖 Agent ${agentId}: ${config.label} [${PROVIDERS[provider]?.name}/${model}]${config.chunked ? " [CHUNKED]" : ""}`);

  try {
    if (!config.chunked) {
      const { text, stopReason, outputTokens } = await callLLM(
        system || SYSTEM_PROMPT, prompt, config.maxTokens, config.label, provider, model
      );
      if (stopReason === "max_tokens") {
        console.error(`   ❌ TRUNCATED at ${outputTokens}/${config.maxTokens}`);
        return res.status(422).json({ error: `Truncated at ${outputTokens} tokens.`, stopReason, rawTail: text.slice(-500) });
      }
      const parsed = extractJSON(text);
      console.log(`   ✅ Quality: ${parsed.qualityScore || "N/A"}%`);
      return res.json(parsed);
    }

    // ═══ Chunked generation (Agent 6 or Agent 10) ═══
    const maxOut = getMaxOutput(provider, model);
    const batches = agentId === 10 ? UI_BATCHES : CODE_BATCHES;
    const totalCapacity = batches.length * maxOut;
    console.log(`   📦 ${batches.length} batches × ${maxOut} = ~${totalCapacity} token capacity`);

    const archContext = compressForAgent(agentId, prevOutput);
    const merged = {
      projectStructure: null, keyFiles: [], dependencies: { production: {}, development: {} },
      scripts: {}, dockerConfig: "", envVariables: [], testSummary: null, qualityScore: 0, _batchStats: [],
    };
    const scores = [];
    let totalOutputTokens = 0;

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      console.log(`\n   ┌── ${batch.label} ──`);
      const filesSoFar = merged.keyFiles.map(f => f.path);

      const batchPrompt = `You are Agent 6: Code Generation Agent.

PROJECT ARCHITECTURE:
${archContext}

${filesSoFar.length > 0
  ? `FILES ALREADY GENERATED (${filesSoFar.length}):\n${filesSoFar.join("\n")}\n\nDo NOT regenerate these.`
  : "This is the first batch."}

${batch.prompt}

CRITICAL: Write FULL, COMPLETE, WORKING code. No abbreviations, no stubs. Start with {.`;

      let done = false;
      for (let attempt = 1; attempt <= 3 && !done; attempt++) {
        try {
          const { text, stopReason, outputTokens } = await callLLM(
            SYSTEM_PROMPT, batchPrompt, maxOut, `${batch.label} #${attempt}`, provider, model
          );
          totalOutputTokens += outputTokens;
          if (stopReason === "max_tokens") {
            console.warn(`   ⚠️ Batch ${i+1} truncated (attempt ${attempt}/3)`);
            const salvaged = tryRepairJSON(text);
            if (salvaged) { mergeBatch(merged, salvaged, scores); done = true; }
            continue;
          }
          const result = extractJSON(text);
          mergeBatch(merged, result, scores);
          merged._batchStats.push({ batch: i+1, files: result.keyFiles?.length || 0, tokens: outputTokens });
          console.log(`   └── ✅ +${result.keyFiles?.length || 0} files (${outputTokens} tokens)`);
          done = true;
        } catch (err) {
          console.error(`   ❌ Batch ${i+1} attempt ${attempt}: ${err.message}`);
          if (attempt >= 3) console.error(`   ⚠️ Skipping batch ${i+1}`);
        }
      }
    }

    merged.qualityScore = scores.length ? Math.round(scores.reduce((a, b) => a + b) / scores.length) : 90;
    if (merged.projectStructure) {
      merged.projectStructure.totalFiles = merged.keyFiles.length;
      merged.projectStructure.totalLinesOfCode = merged.keyFiles.reduce((s, f) => s + (f.linesOfCode || 0), 0);
    }
    console.log(`\n   ✅ CODE GEN COMPLETE: ${merged.keyFiles.length} files, ${totalOutputTokens} tokens`);
    return res.json(merged);

  } catch (err) {
    console.error(`   ❌ Fatal: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════
// FIX ENDPOINT
// ═══════════════════════════════════════════════
app.post("/api/agent/fix", async (req, res) => {
  const { agentId, existingOutput, feedback, provider: reqProvider, model: reqModel } = req.body;
  const provider = reqProvider || activeProvider;
  const model = reqModel || activeModel;
  const maxOut = getMaxOutput(provider, model);

  console.log(`\n${"═".repeat(70)}`);
  console.log(`🔧 Agent ${agentId}: TARGETED FIX [${PROVIDERS[provider]?.name}/${model}]`);

  try {
    if (agentId === 6) {
      const fileList = (existingOutput?.keyFiles || []).map(f => `${f.path} [${f.language}, ${f.linesOfCode} LOC]`).join("\n");
      const feedbackStr = Array.isArray(feedback)
        ? feedback.map((f, i) => `${i+1}. ${typeof f === 'string' ? f : JSON.stringify(f)}`).join("\n")
        : JSON.stringify(feedback, null, 2);

      const fixPrompt = `You are Agent 6: Code FIX Agent. Fix SPECIFIC issues in EXISTING codebase.
DO NOT regenerate everything. ONLY output files that need changes.

EXISTING FILES:\n${fileList}

ISSUES TO FIX:\n${feedbackStr}

Respond with ONLY JSON:
{"fixedFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"COMPLETE updated file"}],"newFiles":[{"path":"string","description":"string","language":"string","linesOfCode":0,"content":"complete content"}],"fixSummary":["changes"],"qualityScore":0}
Start with {.`;

      const { text, stopReason } = await callLLM(SYSTEM_PROMPT, fixPrompt, maxOut, "Code Fix", provider, model);
      if (stopReason === "max_tokens") {
        const salvaged = tryRepairJSON(text);
        if (salvaged) return res.json(applyFixes(existingOutput, salvaged));
        return res.status(422).json({ error: "Fix response truncated" });
      }
      return res.json(applyFixes(existingOutput, extractJSON(text)));
    }

    // Agents 2, 4: Targeted revision
    const revisionPrompt = `You are Agent ${agentId}: REVISION mode.
Your PREVIOUS output:\n${JSON.stringify(existingOutput, null, 2)}

EVALUATOR FEEDBACK — address each item:\n${JSON.stringify(feedback, null, 2)}

Revise to address ALL feedback. Keep what was good. Return COMPLETE revised JSON. Start with {.`;

    const agentConfig = getAgentConfig(provider, model)[agentId];
    const { text, stopReason } = await callLLM(SYSTEM_PROMPT, revisionPrompt, agentConfig.maxTokens, `Agent ${agentId} Revision`, provider, model);
    if (stopReason === "max_tokens") return res.status(422).json({ error: "Revision truncated" });
    const revised = extractJSON(text);
    console.log(`   ✅ Revised — quality: ${revised.qualityScore || "N/A"}%`);
    return res.json(revised);

  } catch (err) {
    console.error(`   ❌ Fix error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// ─── Helpers ───
function mergeBatch(merged, result, scores) {
  if (result.projectStructure) merged.projectStructure = result.projectStructure;
  if (result.keyFiles?.length) merged.keyFiles.push(...result.keyFiles);
  if (result.dependencies?.production) merged.dependencies.production = { ...merged.dependencies.production, ...result.dependencies.production };
  if (result.dependencies?.development) merged.dependencies.development = { ...merged.dependencies.development, ...result.dependencies.development };
  if (result.scripts) merged.scripts = { ...merged.scripts, ...result.scripts };
  if (result.dockerConfig) merged.dockerConfig = result.dockerConfig;
  if (result.envVariables?.length) merged.envVariables.push(...result.envVariables);
  if (result.testSummary) merged.testSummary = result.testSummary;
  if (result.qualityScore) scores.push(result.qualityScore);
}

function tryRepairJSON(text) {
  try {
    let s = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
    const firstBrace = s.indexOf("{");
    if (firstBrace === -1) return null;
    s = s.slice(firstBrace);
    let opens = { "{": 0, "[": 0 };
    let inString = false, escaped = false;
    for (const ch of s) {
      if (escaped) { escaped = false; continue; }
      if (ch === "\\") { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === "{") opens["{"]++; if (ch === "}") opens["{"]--;
      if (ch === "[") opens["["]++; if (ch === "]") opens["["]--;
    }
    s = s.replace(/,\s*"[^"]*$/, "").replace(/,\s*$/, "").replace(/:\s*"[^"]*$/, ': ""');
    for (let i = 0; i < opens["["]; i++) s += "]";
    for (let i = 0; i < opens["{"]; i++) s += "}";
    return JSON.parse(s);
  } catch { return null; }
}

function applyFixes(existingOutput, fixResult) {
  const patched = JSON.parse(JSON.stringify(existingOutput));
  if (fixResult.fixedFiles?.length) {
    for (const fix of fixResult.fixedFiles) {
      const idx = patched.keyFiles.findIndex(f => f.path === fix.path);
      if (idx !== -1) { patched.keyFiles[idx] = { ...patched.keyFiles[idx], ...fix }; }
      else {
        const fuzzy = patched.keyFiles.findIndex(f => f.path.endsWith(fix.path.split("/").pop()) || fix.path.endsWith(f.path.split("/").pop()));
        if (fuzzy !== -1) patched.keyFiles[fuzzy] = { ...patched.keyFiles[fuzzy], ...fix };
        else patched.keyFiles.push(fix);
      }
    }
  }
  if (fixResult.newFiles?.length) {
    for (const nf of fixResult.newFiles) {
      if (!patched.keyFiles.some(f => f.path === nf.path)) patched.keyFiles.push(nf);
    }
  }
  if (patched.projectStructure) {
    patched.projectStructure.totalFiles = patched.keyFiles.length;
    patched.projectStructure.totalLinesOfCode = patched.keyFiles.reduce((s, f) => s + (f.linesOfCode || 0), 0);
  }
  patched.qualityScore = fixResult.qualityScore || patched.qualityScore;
  patched._fixSummary = fixResult.fixSummary;
  return patched;
}

// ─── Health ───
app.get("/api/health", (_, res) => {
  const configured = Object.entries(clients).map(([k]) => PROVIDERS[k].name);
  res.json({ status: "ok", activeProvider, activeModel, configuredProviders: configured });
});

// ═══════════════════════════════════════════════
// HISTORY — in-memory storage of pipeline runs
// ═══════════════════════════════════════════════
const history = []; // Array of { id, timestamp, input, techStack, agentOutputs, provider, model }

app.get("/api/history", (_, res) => {
  res.json(history.map(h => ({
    id: h.id, timestamp: h.timestamp, input: h.input,
    projectName: h.agentOutputs?.[1]?.projectName || h.agentOutputs?.[6]?.projectStructure?.name || "Untitled",
    provider: h.provider, model: h.model,
    files: h.agentOutputs?.[6]?.keyFiles?.length || 0,
    loc: h.agentOutputs?.[6]?.projectStructure?.totalLinesOfCode || 0,
    imported: h.imported || false,
  })));
});

app.get("/api/history/:id", (req, res) => {
  const entry = history.find(h => h.id === req.params.id);
  if (!entry) return res.status(404).json({ error: "Not found" });
  res.json(entry);
});

app.post("/api/history", (req, res) => {
  const { input, techStack, agentOutputs, provider, model } = req.body;
  const entry = {
    id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    input, techStack, agentOutputs, provider, model,
    chatHistory: [], imported: false,
  };
  history.unshift(entry);
  if (history.length > 50) history.pop();
  console.log(`💾 Saved pipeline run: ${entry.id}`);
  res.json({ id: entry.id });
});

// ═══════════════════════════════════════════════
// IMPORT — import external project as ZIP or local path
// ═══════════════════════════════════════════════
const LANG_MAP = {
  ".js": "JavaScript", ".jsx": "JSX", ".ts": "TypeScript", ".tsx": "TSX",
  ".py": "Python", ".go": "Go", ".rs": "Rust", ".java": "Java", ".rb": "Ruby",
  ".css": "CSS", ".scss": "SCSS", ".html": "HTML", ".json": "JSON", ".yaml": "YAML",
  ".yml": "YAML", ".md": "Markdown", ".sql": "SQL", ".sh": "Shell", ".toml": "TOML",
  ".xml": "XML", ".env": "Environment", ".dockerfile": "Docker", ".tf": "Terraform",
};
const IGNORE_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", "__pycache__", ".venv", "venv", ".idea", ".vscode", "coverage", ".cache"]);
const IGNORE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".woff", ".woff2", ".ttf", ".eot", ".mp4", ".mp3", ".zip", ".tar", ".gz", ".lock"]);

function scanDirectory(dirPath, basePath) {
  const files = [];
  try {
    const entries = readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".env.example") continue;
      if (IGNORE_DIRS.has(entry.name)) continue;
      const fullPath = join(dirPath, entry.name);
      if (entry.isDirectory()) {
        files.push(...scanDirectory(fullPath, basePath));
      } else {
        const ext = extname(entry.name).toLowerCase();
        if (IGNORE_EXTS.has(ext)) continue;
        const stat = statSync(fullPath);
        if (stat.size > 500000) continue; // skip files > 500KB
        try {
          const content = readFileSync(fullPath, "utf-8");
          const relPath = relative(basePath, fullPath);
          files.push({
            path: relPath,
            description: `Imported from ${relPath}`,
            language: LANG_MAP[ext] || ext.slice(1).toUpperCase() || "Text",
            linesOfCode: content.split("\n").length,
            content,
          });
        } catch {} // skip binary files that fail utf-8 read
      }
    }
  } catch (err) {
    console.error(`   ❌ Scan error: ${err.message}`);
  }
  return files;
}

// Import from local path
app.post("/api/import/path", (req, res) => {
  const { projectPath, projectName } = req.body;
  if (!projectPath || !existsSync(projectPath)) {
    return res.status(400).json({ error: `Path not found: ${projectPath}` });
  }

  console.log(`📂 Importing project from: ${projectPath}`);
  const files = scanDirectory(projectPath, projectPath);
  if (files.length === 0) {
    return res.status(400).json({ error: "No readable source files found in directory" });
  }

  const totalLoc = files.reduce((s, f) => s + f.linesOfCode, 0);
  const name = projectName || projectPath.split("/").pop() || "imported-project";

  const entry = {
    id: `import_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    input: `Imported from ${projectPath}`,
    techStack: {},
    agentOutputs: {
      6: {
        projectStructure: { name, totalFiles: files.length, totalLinesOfCode: totalLoc },
        keyFiles: files,
        dependencies: {}, scripts: {}, qualityScore: 0,
      }
    },
    provider: activeProvider, model: activeModel,
    chatHistory: [], imported: true, importPath: projectPath,
  };

  history.unshift(entry);
  if (history.length > 50) history.pop();
  console.log(`   ✅ Imported ${files.length} files, ${totalLoc} LOC`);
  res.json({ id: entry.id, files: files.length, loc: totalLoc });
});

// Import from uploaded ZIP
app.post("/api/import/zip", async (req, res) => {
  const { zipBase64, projectName } = req.body;
  if (!zipBase64) return res.status(400).json({ error: "No ZIP data provided" });

  try {
    // We'll use the built-in zlib and a simple ZIP parser
    // Actually, let the client parse the ZIP (using JSZip in browser) and send files array
    return res.status(400).json({ error: "Use /api/import/files endpoint — client should parse ZIP and send files array" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Import from pre-parsed files (client sends array of {path, content, language})
app.post("/api/import/files", (req, res) => {
  const { files, projectName } = req.body;
  if (!files?.length) return res.status(400).json({ error: "No files provided" });

  const keyFiles = files.map(f => ({
    path: f.path,
    description: `Imported: ${f.path}`,
    language: f.language || LANG_MAP[extname(f.path).toLowerCase()] || "Text",
    linesOfCode: f.linesOfCode || (f.content || "").split("\n").length,
    content: f.content || "",
  }));

  const totalLoc = keyFiles.reduce((s, f) => s + f.linesOfCode, 0);
  const name = projectName || "imported-project";

  const entry = {
    id: `import_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    input: `Imported: ${name} (${keyFiles.length} files)`,
    techStack: {},
    agentOutputs: {
      6: {
        projectStructure: { name, totalFiles: keyFiles.length, totalLinesOfCode: totalLoc },
        keyFiles,
        dependencies: {}, scripts: {}, qualityScore: 0,
      }
    },
    provider: activeProvider, model: activeModel,
    chatHistory: [], imported: true,
  };

  history.unshift(entry);
  if (history.length > 50) history.pop();
  console.log(`📦 Imported ${keyFiles.length} files from ZIP, ${totalLoc} LOC`);
  res.json({ id: entry.id, files: keyFiles.length, loc: totalLoc });
});

// ═══════════════════════════════════════════════
// CHAT — per-codebase conversation with LLM
// ═══════════════════════════════════════════════
app.post("/api/chat", async (req, res) => {
  const { historyId, message, chatHistory: clientHistory, provider: reqP, model: reqM } = req.body;
  const provider = reqP || activeProvider;
  const model = reqM || activeModel;

  let codeContext = "";
  const entry = historyId ? history.find(h => h.id === historyId) : null;
  if (entry?.agentOutputs?.[6]?.keyFiles) {
    const files = entry.agentOutputs[6].keyFiles;
    codeContext = `\nCODEBASE (${files.length} files):\n` +
      files.map(f => `--- ${f.path} (${f.language}, ${f.linesOfCode} LOC) ---\n${f.content || f.description}`).join("\n\n");
  }

  const systemPrompt = `You are a senior software engineer assistant with access to a codebase. Answer questions, explain code, suggest improvements, and help debug.
${codeContext ? codeContext.slice(0, 80000) : "No codebase loaded."}
Reference specific files and line numbers. Be concise.`;

  try {
    const { text } = await callLLM(systemPrompt, message,
      Math.min(4096, getMaxOutput(provider, model)), "Chat", provider, model);

    if (entry) {
      entry.chatHistory.push({ role: "user", content: message, timestamp: new Date().toISOString() });
      entry.chatHistory.push({ role: "assistant", content: text, timestamp: new Date().toISOString() });
    }
    res.json({ response: text });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════
// CHAT-DRIVEN CODE EDIT — targeted changes only
// ═══════════════════════════════════════════════
app.post("/api/chat/edit", async (req, res) => {
  const { historyId, instruction, provider: reqP, model: reqM } = req.body;
  const provider = reqP || activeProvider;
  const model = reqM || activeModel;

  const entry = historyId ? history.find(h => h.id === historyId) : null;
  if (!entry?.agentOutputs?.[6]?.keyFiles) {
    return res.status(400).json({ error: "No codebase found for this project" });
  }

  const files = entry.agentOutputs[6].keyFiles;
  // Include actual content of relevant files for better targeted edits
  const fileContext = files.map(f =>
    `--- ${f.path} (${f.language}, ${f.linesOfCode} LOC) ---\n${(f.content || "").slice(0, 3000)}`
  ).join("\n\n").slice(0, 60000);

  const editPrompt = `You are a surgical code editor. Make ONLY the necessary changes — do NOT rewrite files that don't need changes.

EXISTING CODEBASE:
${fileContext}

USER REQUEST: ${instruction}

RULES:
1. Only touch files that MUST change to fulfill the request
2. For each changed file, return the COMPLETE updated content
3. If new files are needed, add them
4. If files should be deleted, list them
5. Do NOT regenerate unchanged files

Return ONLY JSON:
{"editedFiles":[{"path":"exact/path/from/above","content":"COMPLETE updated file content","description":"what changed"}],"newFiles":[{"path":"new/path","content":"complete content","language":"string","linesOfCode":0,"description":"why needed"}],"deletedFiles":["paths to remove"],"summary":"1-2 sentence description of all changes"}
Start with {.`;

  try {
    const maxOut = getMaxOutput(provider, model);
    const { text, stopReason } = await callLLM(SYSTEM_PROMPT, editPrompt, maxOut, "Chat Edit", provider, model);

    let result;
    if (stopReason === "max_tokens") {
      result = tryRepairJSON(text);
      if (!result) return res.status(422).json({ error: "Edit response truncated" });
    } else {
      result = extractJSON(text);
    }

    // Apply edits
    const a6 = entry.agentOutputs[6];
    const changes = { edited: 0, added: 0, deleted: 0 };

    if (result.editedFiles) {
      for (const ef of result.editedFiles) {
        const idx = a6.keyFiles.findIndex(f => f.path === ef.path);
        if (idx !== -1) {
          a6.keyFiles[idx].content = ef.content;
          a6.keyFiles[idx].description = ef.description || a6.keyFiles[idx].description;
          a6.keyFiles[idx].linesOfCode = (ef.content || "").split("\n").length;
          changes.edited++;
        } else {
          // Path might differ slightly — fuzzy match
          const fuzzy = a6.keyFiles.findIndex(f => f.path.endsWith(ef.path.split("/").pop()));
          if (fuzzy !== -1) {
            a6.keyFiles[fuzzy].content = ef.content;
            a6.keyFiles[fuzzy].linesOfCode = (ef.content || "").split("\n").length;
            changes.edited++;
          } else {
            // Treat as new file
            a6.keyFiles.push({ ...ef, linesOfCode: (ef.content || "").split("\n").length, language: ef.language || "TypeScript" });
            changes.added++;
          }
        }
      }
    }
    if (result.newFiles) {
      for (const nf of result.newFiles) {
        if (!a6.keyFiles.some(f => f.path === nf.path)) {
          a6.keyFiles.push({ ...nf, linesOfCode: nf.linesOfCode || (nf.content || "").split("\n").length });
          changes.added++;
        }
      }
    }
    if (result.deletedFiles) {
      const before = a6.keyFiles.length;
      a6.keyFiles = a6.keyFiles.filter(f => !result.deletedFiles.includes(f.path));
      changes.deleted = before - a6.keyFiles.length;
    }

    if (a6.projectStructure) {
      a6.projectStructure.totalFiles = a6.keyFiles.length;
      a6.projectStructure.totalLinesOfCode = a6.keyFiles.reduce((s, f) => s + (f.linesOfCode || 0), 0);
    }

    // If imported project has a local path, write changes back to disk
    if (entry.importPath) {
      const { writeFileSync, mkdirSync } = await import("fs");
      const { dirname } = await import("path");
      let written = 0;
      for (const ef of (result.editedFiles || [])) {
        try {
          const fullPath = join(entry.importPath, ef.path);
          mkdirSync(dirname(fullPath), { recursive: true });
          writeFileSync(fullPath, ef.content, "utf-8");
          written++;
        } catch (e) { console.error(`   ⚠️ Write failed: ${ef.path}: ${e.message}`); }
      }
      for (const nf of (result.newFiles || [])) {
        try {
          const fullPath = join(entry.importPath, nf.path);
          mkdirSync(dirname(fullPath), { recursive: true });
          writeFileSync(fullPath, nf.content, "utf-8");
          written++;
        } catch (e) { console.error(`   ⚠️ Write failed: ${nf.path}: ${e.message}`); }
      }
      if (written > 0) console.log(`   💾 Wrote ${written} files back to ${entry.importPath}`);
    }

    const summary = `${result.summary || "Code updated"}. Edited ${changes.edited}, added ${changes.added}, deleted ${changes.deleted} files.`;
    entry.chatHistory.push({ role: "user", content: `[EDIT] ${instruction}`, timestamp: new Date().toISOString() });
    entry.chatHistory.push({ role: "assistant", content: `✅ ${summary}`, timestamp: new Date().toISOString() });

    res.json({ result, changes, summary, updatedFiles: a6.keyFiles.length, updatedLoc: a6.projectStructure?.totalLinesOfCode, writtenToDisk: !!entry.importPath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n⚡ Multi-Agent API — http://localhost:${PORT}`);
  console.log(`   Configured providers:`);
  for (const [key, provider] of Object.entries(PROVIDERS)) {
    const ok = !!clients[key];
    console.log(`     ${ok ? "✅" : "❌"} ${provider.name}: ${ok ? "ready" : `missing ${provider.keyEnv}`}`);
  }
  console.log(`   Active: ${PROVIDERS[activeProvider]?.name} / ${activeModel}`);
  console.log();
});
