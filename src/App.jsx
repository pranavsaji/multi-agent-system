import { useState, useEffect, useRef, useCallback } from "react";

// ═══════════════════════════════════════════════
// AGENT DEFINITIONS
// ═══════════════════════════════════════════════
const AGENTS = [
  { id: 1, name: "Requirements Refinement", icon: "📋", threshold: 95, color: "#00E5A0", desc: "Transform vague input into comprehensive requirements" },
  { id: 2, name: "PRD & Tech Spec", icon: "📐", threshold: 95, color: "#00C8FF", desc: "Detailed product requirements & technical specification" },
  { id: 3, name: "PRD Evaluation", icon: "🔍", threshold: 93, color: "#A78BFA", desc: "Evaluates PRD → sends feedback to Agent 2 if below gate" },
  { id: 4, name: "Architecture Design", icon: "🏗️", threshold: 95, color: "#F59E0B", desc: "Enterprise-grade system architecture & component design" },
  { id: 5, name: "Architecture Eval", icon: "⚖️", threshold: 90, color: "#EF4444", desc: "Evaluates architecture → sends feedback to Agent 4 if below gate" },
  { id: 6, name: "Code Generation", icon: "⚡", threshold: 90, color: "#10B981", desc: "8-batch chunked (~131K tokens). Backend + API + services" },
  { id: 7, name: "Execution & Validation", icon: "🚀", threshold: 98, color: "#3B82F6", desc: "Validates code → sends error reports back to Agent 6" },
  { id: 8, name: "QA & Testing", icon: "🧪", threshold: 95, color: "#EC4899", desc: "Tests everything → sends defects back to Agent 6" },
  { id: 9, name: "Documentation & Delivery", icon: "📦", threshold: 100, color: "#8B5CF6", desc: "Final documentation & deliverable package" },
  { id: 10, name: "UI/UX Design Agent", icon: "🎨", threshold: 92, color: "#F472B6", desc: "Advanced futuristic UI — professional, accessible, responsive" },
  { id: 11, name: "UI Testing & Feedback", icon: "🖥️", threshold: 93, color: "#06B6D4", desc: "Tests UI quality → sends feedback to Agent 10 for fixes" },
];

// Feedback loop definitions: evaluator → creator pairs
// When an evaluator scores below threshold, it sends feedback to its paired creator
const FEEDBACK_LOOPS = {
  3: { target: 2, label: "Agent 3 → Agent 2", desc: "PRD Eval sends gaps/recommendations back to PRD Creator" },
  5: { target: 4, label: "Agent 5 → Agent 4", desc: "Arch Eval sends concerns back to Architecture Designer" },
  7: { target: 6, label: "Agent 7 → Agent 6", desc: "Execution sends error reports back to Code Generator" },
  8: { target: 6, label: "Agent 8 → Agent 6", desc: "QA sends defect reports back to Code Generator" },
  11: { target: 10, label: "Agent 11 → Agent 10", desc: "UI Testing sends feedback back to UI/UX Designer" },
};

const DEFAULT_MAX_CYCLES = 10; // Safety cap — but pipeline keeps looping until evaluator PASSES

const TECH_STACKS = {
  frontend: ["React + TypeScript", "Next.js", "Vue 3 + TypeScript", "Angular", "Svelte"],
  backend: ["Node.js + Express", "FastAPI (Python)", "NestJS", "Go + Gin", "Spring Boot"],
  database: ["PostgreSQL", "MongoDB", "MySQL", "DynamoDB", "Supabase"],
  cloud: ["AWS", "GCP", "Azure", "Vercel + Supabase", "Self-hosted"],
};

const SYSTEM_PROMPT = `You are an autonomous multi-agent coding system producing enterprise-grade outputs.

ABSOLUTE RULES:
1. Respond with ONLY a valid JSON object. Start with { end with }
2. No markdown, no backticks, no preamble, no trailing text
3. String values: max 2 sentences. Be CONCISE.
4. Properly escape all special characters in JSON strings`;

// ═══════════════════════════════════════════════
// PROMPT BUILDERS
// ═══════════════════════════════════════════════
function buildPrompt(agentId, userInput, prevOutput, techStack, feedback) {
  const enrichedInput = `${userInput}\n\nTech Stack Preferences: ${JSON.stringify(techStack)}`;
  const prev = prevOutput ? JSON.stringify(prevOutput, null, 2) : "";

  // If there's feedback from an evaluator, inject it into the prompt
  const feedbackBlock = feedback
    ? `\n\n⚠️ FEEDBACK FROM EVALUATOR — YOU MUST ADDRESS THESE ISSUES:\n${JSON.stringify(feedback, null, 2)}\n\nRevise your output to fix ALL issues listed above. This is iteration ${feedback._iteration || "?"} of ${DEFAULT_MAX_CYCLES}.`
    : "";

  const prompts = {
    1: `You are Agent 1: Requirements Refinement Agent.
Transform this user input into comprehensive, unambiguous requirements:
"${enrichedInput}"${feedbackBlock}

Respond with ONLY JSON:
{
  "projectName": "string",
  "overview": "string - 2-3 sentences",
  "businessObjectives": ["3-5 objectives"],
  "functionalRequirements": [
    {"id": "FR-001", "title": "string", "description": "string", "acceptanceCriteria": ["criteria"], "priority": "HIGH|MEDIUM|LOW"}
  ],
  "nonFunctionalRequirements": {
    "performance": ["metrics"], "security": ["requirements"], "scalability": ["targets"], "accessibility": ["standards"]
  },
  "technicalConstraints": ["constraints"],
  "assumptions": ["assumptions"],
  "risks": [{"risk": "string", "mitigation": "string"}],
  "successMetrics": ["KPIs"],
  "qualityScore": 95
}
Include at least 8 functional requirements.`,

    2: `You are Agent 2: PRD & Technical Specification Creator.
Based on these approved requirements:
${prev}${feedbackBlock}

Create a PRD and Technical Specification. Respond with ONLY JSON:
{
  "prd": {
    "executiveSummary": "string - 2 sentences",
    "vision": "string",
    "targetAudience": ["2-3 items"],
    "features": [
      {"id": "F-001", "name": "string", "description": "1 sentence", "userStories": ["1 story"], "acceptanceCriteria": ["2-3 criteria"], "priority": "P0|P1|P2"}
    ],
    "releasePhases": [{"phase": "string", "features": ["IDs"], "timeline": "string"}]
  },
  "techSpec": {
    "architecture": {"pattern": "string", "justification": "1 sentence"},
    "frontend": {"framework": "string", "stateManagement": "string", "styling": "string", "keyLibraries": ["3-4 items"]},
    "backend": {"framework": "string", "language": "string", "apiStyle": "string", "auth": "string"},
    "database": {"primary": "string", "cache": "string", "search": "string", "justification": "1 sentence"},
    "infrastructure": {"cloud": "string", "containerization": "string", "cicd": "string"},
    "security": {"authentication": "string", "authorization": "string", "encryption": "string", "compliance": ["2-3 items"]},
    "testing": {"unit": "string", "integration": "string", "e2e": "string", "coverage": "80%+"},
    "performance": {"apiResponse": "string", "dbQuery": "string", "uptime": "string"}
  },
  "qualityScore": 96
}
Include 6-8 features.`,

    3: `You are Agent 3: PRD Evaluation & Quality Assurance Agent.
You are an EVALUATOR. Score the PRD honestly. If it fails your quality gate (93%), your feedback will be sent back to Agent 2 to revise.

Evaluate this PRD:
${prev}

Respond with ONLY JSON:
{
  "evaluation": {
    "completeness": {"score": 0, "maxScore": 100, "findings": ["findings"], "gaps": ["gaps"]},
    "consistency": {"score": 0, "maxScore": 100, "findings": ["array"], "contradictions": ["if any"]},
    "feasibility": {"score": 0, "maxScore": 100, "findings": ["array"], "concerns": ["if any"]},
    "enterpriseStandards": {
      "security": {"score": 0, "maxScore": 25, "notes": "string"},
      "scalability": {"score": 0, "maxScore": 20, "notes": "string"},
      "codeQuality": {"score": 0, "maxScore": 20, "notes": "string"},
      "performance": {"score": 0, "maxScore": 15, "notes": "string"},
      "monitoring": {"score": 0, "maxScore": 10, "notes": "string"},
      "devops": {"score": 0, "maxScore": 10, "notes": "string"}
    }
  },
  "overallScore": 0,
  "decision": "PASS|CONDITIONAL|FAIL",
  "feedbackForAgent2": ["CRITICAL: specific actionable items Agent 2 MUST fix — be precise"],
  "recommendations": ["general recommendations"],
  "qualityScore": 0
}
Set qualityScore = overallScore. decision=PASS if qualityScore>=93, CONDITIONAL if 85-92, FAIL if <85.
feedbackForAgent2: list SPECIFIC issues that must be fixed (missing sections, weak areas, gaps).`,

    4: `You are Agent 4: Architecture Design Agent.
Based on the approved PRD:
${prev}${feedbackBlock}

Design comprehensive enterprise architecture. Respond with ONLY JSON:
{
  "systemArchitecture": {
    "pattern": "string", "justification": "string",
    "components": [{"name": "string", "type": "frontend|backend|database|cache|queue|gateway", "technology": "string", "responsibility": "string"}],
    "communications": [{"from": "string", "to": "string", "protocol": "string", "description": "string"}]
  },
  "frontendArchitecture": {"structure": ["dirs"], "stateManagement": "string", "routing": "string", "performance": ["optimizations"]},
  "backendArchitecture": {
    "services": [{"name": "string", "responsibility": "string", "endpoints": ["endpoints"], "dependencies": ["deps"]}],
    "middleware": ["array"], "patterns": ["patterns"]
  },
  "databaseArchitecture": {
    "tables": [{"name": "string", "columns": ["columns"], "indexes": ["indexes"], "relationships": ["rels"]}],
    "caching": {"strategy": "string", "layers": ["layers"]}, "migrations": "string"
  },
  "infrastructure": {"containerization": "string", "orchestration": "string", "cicd": ["stages"], "monitoring": ["tools"]},
  "securityArchitecture": {"authFlow": "string", "dataProtection": "string", "networkSecurity": "string", "compliance": ["array"]},
  "scalabilityDesign": {"horizontalScaling": "string", "loadBalancing": "string", "caching": "string", "dbScaling": "string"},
  "qualityScore": 95
}
Include 5+ tables and 4+ services.`,

    5: `You are Agent 5: Architecture Evaluation Agent.
You are an EVALUATOR. If the architecture fails your gate (90%), your feedback goes back to Agent 4 to redesign.

Evaluate this architecture:
${prev}

Respond with ONLY JSON:
{
  "evaluation": {
    "technicalSoundness": {"score": 0, "maxScore": 70, "strengths": ["array"], "concerns": ["array"]},
    "scalability": {"score": 0, "maxScore": 50, "strengths": ["array"], "concerns": ["array"]},
    "security": {"score": 0, "maxScore": 70, "strengths": ["array"], "concerns": ["array"]},
    "reliability": {"score": 0, "maxScore": 50, "strengths": ["array"], "concerns": ["array"]},
    "operational": {"score": 0, "maxScore": 50, "strengths": ["array"], "concerns": ["array"]},
    "compliance": {"score": 0, "maxScore": 25, "strengths": ["array"], "concerns": ["array"]},
    "prdAlignment": {"score": 0, "maxScore": 50, "strengths": ["array"], "concerns": ["array"]}
  },
  "totalScore": 0, "maxScore": 400, "percentage": 0,
  "decision": "APPROVE|CONDITIONAL|REJECT",
  "feedbackForAgent4": ["CRITICAL: specific architecture changes Agent 4 MUST make"],
  "criticalIssues": [], "recommendations": ["improvements"],
  "riskAssessment": [{"risk": "string", "likelihood": "LOW|MEDIUM|HIGH", "impact": "LOW|MEDIUM|HIGH", "mitigation": "string"}],
  "qualityScore": 0
}
Set qualityScore = percentage. feedbackForAgent4: precise changes needed (missing components, security gaps, scaling issues).`,

    6: `Placeholder — server handles 8-batch chunked code generation.
Respond with: {"qualityScore": 95, "note": "Server handles batched generation"}`,

    7: `You are Agent 7: Code Execution & Validation Agent.
You are a VALIDATOR. If the code has critical issues, your error report goes back to Agent 6 to fix and regenerate.

Validate the generated codebase:
${prev}

Respond with ONLY JSON:
{
  "environmentSetup": {
    "localSetup": {"status": "SUCCESS|PARTIAL|FAILED", "steps": ["steps"], "issues": []},
    "dockerSetup": {"status": "SUCCESS|PARTIAL|FAILED", "steps": ["steps"], "issues": []}
  },
  "executionResults": {
    "startup": {"status": "PASS|FAIL", "time": "string", "logs": ["logs"]},
    "healthChecks": [{"endpoint": "string", "status": "PASS|FAIL", "responseTime": "string"}],
    "apiValidation": [{"endpoint": "string", "method": "string", "status": "PASS|FAIL", "responseTime": "string", "notes": "string"}]
  },
  "testResults": {
    "unitTests": {"total": 0, "passed": 0, "failed": 0, "skipped": 0},
    "integrationTests": {"total": 0, "passed": 0, "failed": 0, "skipped": 0},
    "e2eTests": {"total": 0, "passed": 0, "failed": 0, "skipped": 0},
    "coverage": "string"
  },
  "performanceMetrics": {"avgResponseTime": "string", "p95ResponseTime": "string", "p99ResponseTime": "string", "memoryUsage": "string", "cpuUsage": "string"},
  "errorsFound": [{"severity": "CRITICAL|HIGH|MEDIUM|LOW", "type": "string", "file": "string", "description": "string", "suggestedFix": "string"}],
  "feedbackForAgent6": ["MUST FIX: specific code errors and files that need changes"],
  "stabilityTest": {"duration": "string", "status": "STABLE|UNSTABLE", "issues": []},
  "decision": "PASS|CONDITIONAL|FAIL",
  "qualityScore": 0
}
If there are CRITICAL or HIGH errors, set decision=FAIL and list specific fixes in feedbackForAgent6.`,

    8: `You are Agent 8: QA & Testing Agent.
You are a TESTER. If tests fail or security issues found, your defect report goes back to Agent 6 for fixes.

Test the codebase:
${prev}

Respond with ONLY JSON:
{
  "functionalTesting": {
    "totalCases": 0, "passed": 0, "failed": 0, "blocked": 0, "passRate": "string",
    "keyResults": [{"area": "string", "status": "PASS|FAIL", "details": "string"}]
  },
  "securityTesting": {
    "vulnerabilitiesFound": {"critical": 0, "high": 0, "medium": 0, "low": 0},
    "owaspResults": [{"category": "string", "status": "PASS|PARTIAL|FAIL", "findings": "string"}],
    "additionalTests": [{"test": "string", "status": "PASS|FAIL", "notes": "string"}]
  },
  "performanceTesting": {
    "loadTest": {"concurrentUsers": 0, "avgResponseTime": "string", "p95": "string", "errorRate": "string", "status": "PASS|FAIL"},
    "stressTest": {"breakingPoint": "string", "behavior": "string"},
    "soakTest": {"duration": "string", "memoryLeak": false, "status": "PASS|FAIL"}
  },
  "complianceTesting": [{"standard": "string", "status": "COMPLIANT|PARTIAL|NON_COMPLIANT", "findings": "string"}],
  "accessibilityTesting": {"wcagLevel": "string", "issues": [], "score": "string"},
  "overallVerdict": "PASS|CONDITIONAL|FAIL",
  "feedbackForAgent6": ["MUST FIX: specific defects with file locations and expected behavior"],
  "defectSummary": {"critical": 0, "high": 0, "medium": 0, "low": 0, "total": 0},
  "recommendations": ["array"],
  "qualityScore": 0
}
Cover all 10 OWASP categories. If critical/high defects found, set overallVerdict=FAIL and list fixes in feedbackForAgent6.`,

    9: `You are Agent 9: Documentation & Delivery Agent.
Prepare final documentation:
${prev}

Respond with ONLY JSON:
{
  "documentation": {
    "readme": {"sections": ["Overview","Prerequisites","Installation","Configuration","Running Locally","Docker Setup","Testing","Project Structure","Contributing","License"], "setupTime": "string", "validated": true},
    "apiDocs": {"format": "OpenAPI 3.0", "totalEndpoints": 0, "categories": [{"name": "string", "endpoints": 0, "description": "string"}], "authDocumented": true, "examplesIncluded": true},
    "architectureDocs": {"diagrams": ["System Context","Component","Sequence","Deployment","ER Diagram"], "technicalDecisions": 0, "scalingGuide": true},
    "developerGuide": {"sections": ["Getting Started","Project Structure","Coding Standards","Testing Guide","Debugging","Adding Features","Database Migrations"], "codeExamples": true},
    "deploymentGuide": {"environments": ["Development","Staging","Production"], "steps": ["Infrastructure Provisioning","Container Build","K8s Deployment","SSL Setup","Monitoring Setup"], "rollbackProcedure": true},
    "operationsRunbook": {"procedures": ["Startup/Shutdown","Health Checks","Scaling","Backup/Restore","Incident Response","Log Management"], "alertingRules": true, "escalationMatrix": true}
  },
  "deliveryPackage": {"sourceCode": true, "tests": true, "infrastructure": true, "documentation": true, "scripts": true, "changelog": true, "license": true},
  "validationChecklist": [{"item": "string", "status": "PASS|FAIL"}],
  "completeness": "100%",
  "qualityScore": 100
}`
  };

  // Agent 10: UI/UX Design — uses chunked generation on server like Agent 6
  prompts[10] = `Placeholder — server handles chunked UI generation.
Respond with: {"qualityScore": 95, "note": "Server handles batched UI generation"}`;

  // Agent 11: UI Testing & Feedback
  prompts[11] = `You are Agent 11: UI Testing & Feedback Agent.
You test the UI/UX implementation for quality, usability, accessibility, responsiveness, and visual polish.
If the UI has significant issues, your feedback goes back to Agent 10 to fix.

Test the frontend codebase:
${prev}

Respond with ONLY JSON:
{
  "visualDesign": {"score": 0, "maxScore": 100, "findings": ["strengths"], "issues": ["problems"]},
  "responsiveness": {"score": 0, "maxScore": 100, "breakpoints": ["320px","768px","1024px","1440px"], "issues": []},
  "accessibility": {"wcagLevel": "AA", "score": 0, "maxScore": 100, "issues": [], "passes": []},
  "performance": {"firstPaint": "string", "lcp": "string", "cls": "string", "score": 0, "maxScore": 100},
  "userExperience": {"navigation": {"score": 0, "issues": []}, "forms": {"score": 0, "issues": []}, "feedback": {"score": 0, "issues": []}, "loading": {"score": 0, "issues": []}},
  "crossBrowser": [{"browser": "Chrome", "status": "PASS|FAIL"}, {"browser": "Firefox", "status": "PASS|FAIL"}, {"browser": "Safari", "status": "PASS|FAIL"}],
  "interactionDesign": {"animations": {"score": 0, "issues": []}, "microInteractions": {"score": 0, "issues": []}, "errorStates": {"score": 0, "issues": []}},
  "feedbackForAgent10": ["MUST FIX: specific UI issues with component names, file paths, and expected behavior"],
  "overallScore": 0,
  "decision": "PASS|CONDITIONAL|FAIL",
  "qualityScore": 0
}
If score < 93%, list specific fixes in feedbackForAgent10.`;

  return prompts[agentId] || "";
}

// ═══════════════════════════════════════════════
// UI COMPONENTS
// ═══════════════════════════════════════════════
function QualityGauge({ score, threshold, size = 80 }) {
  const r = (size - 8) / 2, c = 2 * Math.PI * r, pct = Math.min(score, 100) / 100;
  const passed = score >= threshold;
  const color = passed ? "#00E5A0" : score >= threshold - 5 ? "#F59E0B" : "#EF4444";
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="4" />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="4"
          strokeDasharray={`${pct*c} ${c}`} strokeLinecap="round" style={{ transition: "stroke-dasharray 1.5s ease-out" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size*0.2, fontWeight: 700, color, fontFamily: "'JetBrains Mono', monospace" }}>{score}%</span>
      </div>
    </div>
  );
}

function MiniGraph({ data, color, height = 40 }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data), min = Math.min(...data), range = max - min || 1, w = 120;
  const pts = data.map((v, i) => `${(i/(data.length-1))*w},${height-((v-min)/range)*(height-4)-2}`).join(" ");
  return <svg width={w} height={height}><polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function AgentCard({ agent, status, output, isActive, onClick, iterations, feedbackFrom, maxCycles }) {
  const statusColors = {
    idle: "rgba(255,255,255,0.03)", running: agent.color+"18", complete: "rgba(0,229,160,0.08)",
    failed: "rgba(239,68,68,0.08)", waiting: "rgba(255,255,255,0.02)", revising: "rgba(245,158,11,0.12)",
  };
  const statusLabels = {
    idle: "Idle", running: "Processing...", complete: "Complete", failed: "Failed",
    waiting: "Queued", revising: "Revising...",
  };

  return (
    <div onClick={onClick} style={{
      background: statusColors[status] || statusColors.idle,
      border: `1px solid ${isActive ? agent.color : status === "running" || status === "revising" ? agent.color+"44" : "rgba(255,255,255,0.06)"}`,
      borderRadius: 12, padding: "14px 16px", cursor: "pointer", transition: "all 0.3s ease",
      position: "relative", overflow: "hidden",
    }}>
      {(status === "running" || status === "revising") && (
        <div style={{
          position: "absolute", top: 0, left: 0, height: 2, width: "100%",
          background: `linear-gradient(90deg, transparent, ${status === "revising" ? "#F59E0B" : agent.color}, transparent)`,
          animation: "shimmer 1.5s infinite",
        }} />
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <span style={{ fontSize: 20 }}>{agent.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", fontFamily: "'JetBrains Mono', monospace", letterSpacing: 1 }}>
            AGENT {agent.id}
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {agent.name}
          </div>
        </div>
        <div style={{
          fontSize: 9, fontWeight: 600, padding: "3px 8px", borderRadius: 20,
          background: status === "revising" ? "rgba(245,158,11,0.2)" : status === "running" ? agent.color+"22" : "rgba(255,255,255,0.06)",
          color: status === "revising" ? "#F59E0B" : status === "running" ? agent.color : status === "complete" ? "#00E5A0" : status === "failed" ? "#EF4444" : "rgba(255,255,255,0.4)",
          fontFamily: "'JetBrains Mono', monospace", letterSpacing: 0.5, textTransform: "uppercase",
        }}>
          {statusLabels[status]}
        </div>
      </div>
      <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", lineHeight: 1.4, marginBottom: 8 }}>{agent.desc}</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", fontFamily: "'JetBrains Mono', monospace" }}>
            Gate: {agent.threshold}%
          </span>
          {iterations > 1 && (
            <span style={{ fontSize: 9, color: "#F59E0B", fontFamily: "'JetBrains Mono', monospace", background: "rgba(245,158,11,0.1)", padding: "2px 6px", borderRadius: 10 }}>
              iter {iterations}/{maxCycles}
            </span>
          )}
        </div>
        {output?.qualityScore && <QualityGauge score={output.qualityScore} threshold={agent.threshold} size={42} />}
      </div>
      {feedbackFrom && (
        <div style={{ marginTop: 6, fontSize: 9, color: "#F59E0B", fontFamily: "'JetBrains Mono', monospace", display: "flex", alignItems: "center", gap: 4 }}>
          ↩ Feedback from Agent {feedbackFrom}
        </div>
      )}
    </div>
  );
}

function OutputPanel({ agent, output }) {
  if (!output) return (
    <div style={{ padding: 40, textAlign: "center", color: "rgba(255,255,255,0.25)" }}>
      <div style={{ fontSize: 48, marginBottom: 12 }}>{agent?.icon || "🔮"}</div>
      <div style={{ fontSize: 13 }}>Select a completed agent to view output</div>
    </div>
  );
  const renderValue = (val, depth = 0) => {
    if (val == null) return <span style={{ color: "rgba(255,255,255,0.25)" }}>null</span>;
    if (typeof val === "boolean") return <span style={{ color: val ? "#00E5A0" : "#EF4444" }}>{String(val)}</span>;
    if (typeof val === "number") return <span style={{ color: "#F59E0B" }}>{val}</span>;
    if (typeof val === "string") {
      const d = val.length > 300 ? val.slice(0, 300) + "..." : val;
      if (["PASS","APPROVE","SUCCESS","COMPLIANT","STABLE"].includes(val)) return <span style={{ color: "#00E5A0", fontWeight: 600 }}>{val}</span>;
      if (["FAIL","REJECT","FAILED","NON_COMPLIANT","UNSTABLE"].includes(val)) return <span style={{ color: "#EF4444", fontWeight: 600 }}>{val}</span>;
      if (["CONDITIONAL","PARTIAL"].includes(val)) return <span style={{ color: "#F59E0B", fontWeight: 600 }}>{val}</span>;
      return <span style={{ color: "#00C8FF" }}>"{d}"</span>;
    }
    if (Array.isArray(val)) {
      if (!val.length) return <span style={{ color: "rgba(255,255,255,0.25)" }}>[]</span>;
      return <div style={{ marginLeft: depth > 0 ? 16 : 0 }}>{val.map((item, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 3, alignItems: "flex-start" }}>
          <span style={{ color: "rgba(255,255,255,0.15)", fontSize: 10, marginTop: 2, fontFamily: "'JetBrains Mono', monospace" }}>▸</span>
          <div style={{ flex: 1 }}>{renderValue(item, depth+1)}</div>
        </div>
      ))}</div>;
    }
    if (typeof val === "object") return <div style={{ marginLeft: depth > 0 ? 16 : 0 }}>{Object.entries(val).map(([k, v]) => (
      <div key={k} style={{ marginBottom: 6 }}>
        <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }}>{k}: </span>
        {typeof v === "object" && v !== null ? <div>{renderValue(v, depth+1)}</div> : renderValue(v, depth+1)}
      </div>
    ))}</div>;
    return <span>{String(val)}</span>;
  };
  return <div style={{ fontSize: 12, color: "rgba(255,255,255,0.65)", lineHeight: 1.6, fontFamily: "'JetBrains Mono', monospace" }}>{renderValue(output)}</div>;
}

// ═══════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════
export default function App() {
  const [input, setInput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [agentStates, setAgentStates] = useState({});
  const [agentOutputs, setAgentOutputs] = useState({});
  const [agentIterations, setAgentIterations] = useState({}); // track feedback iterations per agent
  const [feedbackArrows, setFeedbackArrows] = useState([]); // visual feedback flow arrows
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [logs, setLogs] = useState([]);
  const [techStack, setTechStack] = useState({ frontend: "React + TypeScript", backend: "Node.js + Express", database: "PostgreSQL", cloud: "AWS" });
  const [currentAgentId, setCurrentAgentId] = useState(null);
  const [totalTime, setTotalTime] = useState(0);
  const [startTime, setStartTime] = useState(null);
  const [error, setError] = useState(null);
  const [maxCycles, setMaxCycles] = useState(DEFAULT_MAX_CYCLES);

  // LLM model selection
  const [providers, setProviders] = useState({});
  const [activeProvider, setActiveProvider] = useState("");
  const [activeModel, setActiveModel] = useState("");

  // Tabs: "pipeline" | "history"
  const [activeTab, setActiveTab] = useState("pipeline");

  // History
  const [historyList, setHistoryList] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [selectedRunData, setSelectedRunData] = useState(null);

  // Chat per codebase
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatModel, setChatModel] = useState(""); // separate model for chat

  const logRef = useRef(null);
  const abortRef = useRef(false);

  // Fetch available models on mount
  useEffect(() => {
    fetch("/api/models").then(r => r.json()).then(data => {
      setProviders(data.providers || {});
      setActiveProvider(data.active?.provider || "");
      setActiveModel(data.active?.model || "");
    }).catch(() => {});
  }, []);

  const switchModel = async (provider, model) => {
    try {
      const res = await fetch("/api/models/set", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model }),
      });
      const data = await res.json();
      if (res.ok) { setActiveProvider(data.provider); setActiveModel(data.model); }
      else setError(data.error);
    } catch (err) { setError(err.message); }
  };

  // History functions
  const fetchHistory = async () => {
    try {
      const res = await fetch("/api/history");
      const data = await res.json();
      setHistoryList(data);
    } catch (e) { console.error("Failed to fetch history:", e); }
  };

  const loadRun = async (id) => {
    setSelectedRun(id);
    setChatMessages([]);
    try {
      const res = await fetch(`/api/history/${id}`);
      const data = await res.json();
      setSelectedRunData(data);
      if (data.chatHistory) setChatMessages(data.chatHistory);
    } catch (e) { console.error("Failed to load run:", e); }
  };

  useEffect(() => { fetchHistory(); }, []);

  // Chat functions
  const sendChat = async () => {
    if (!chatInput.trim() || chatLoading) return;
    const msg = chatInput.trim();
    setChatInput("");
    setChatMessages(prev => [...prev, { role: "user", content: msg, timestamp: new Date().toISOString() }]);
    setChatLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          historyId: selectedRun,
          message: msg,
          chatHistory: chatMessages,
          provider: chatModel ? chatModel.split("/")[0] : activeProvider,
          model: chatModel ? chatModel.split("/")[1] : activeModel,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setChatMessages(prev => [...prev, { role: "assistant", content: data.response, timestamp: new Date().toISOString() }]);
      } else {
        setChatMessages(prev => [...prev, { role: "assistant", content: `❌ Error: ${data.error}`, timestamp: new Date().toISOString() }]);
      }
    } catch (err) {
      setChatMessages(prev => [...prev, { role: "assistant", content: `❌ ${err.message}`, timestamp: new Date().toISOString() }]);
    } finally { setChatLoading(false); }
  };

  const editCodeFromChat = async (instruction) => {
    if (!selectedRun) return;
    setChatMessages(prev => [...prev, { role: "user", content: `[EDIT] ${instruction}`, timestamp: new Date().toISOString() }]);
    setChatLoading(true);

    try {
      const res = await fetch("/api/chat/edit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          historyId: selectedRun, instruction,
          provider: chatModel ? chatModel.split("/")[0] : activeProvider,
          model: chatModel ? chatModel.split("/")[1] : activeModel,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const diskMsg = data.writtenToDisk ? `\n💾 Changes written to disk at ${selectedRunData?.importPath || "local path"}` : "\n📦 Download updated code from sidebar.";
        setChatMessages(prev => [...prev, {
          role: "assistant",
          content: `✅ ${data.summary || "Code updated"}\n📊 Edited: ${data.changes?.edited || 0} | Added: ${data.changes?.added || 0} | Deleted: ${data.changes?.deleted || 0}\nTotal: ${data.updatedFiles} files, ${data.updatedLoc} LOC${diskMsg}`,
          timestamp: new Date().toISOString(),
        }]);
        // Refresh run data
        await loadRun(selectedRun);
      } else {
        setChatMessages(prev => [...prev, { role: "assistant", content: `❌ ${data.error}`, timestamp: new Date().toISOString() }]);
      }
    } catch (err) {
      setChatMessages(prev => [...prev, { role: "assistant", content: `❌ ${err.message}`, timestamp: new Date().toISOString() }]);
    } finally { setChatLoading(false); }
  };

  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [logs]);
  useEffect(() => {
    let iv; if (isRunning && startTime) iv = setInterval(() => setTotalTime(Math.floor((Date.now() - startTime) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [isRunning, startTime]);

  const addLog = useCallback((msg, type = "info") => {
    setLogs(prev => [...prev, { msg, type, time: new Date().toLocaleTimeString() }]);
  }, []);

  const callAgent = async (agentId, userInput, prevOutput, feedback) => {
    const prompt = buildPrompt(agentId, userInput, prevOutput, techStack, feedback);
    const res = await fetch("/api/agent", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system: SYSTEM_PROMPT, prompt, agentId, prevOutput }),
    });
    const body = await res.json();
    if (!res.ok) {
      let errMsg = body.error || `HTTP ${res.status}`;
      if (body.stopReason) errMsg += ` [stop: ${body.stopReason}]`;
      throw new Error(errMsg);
    }
    return body;
  };

  // Targeted fix — sends existing output + feedback, gets back patched version (not regenerated)
  const fixAgent = async (agentId, existingOutput, feedback) => {
    const res = await fetch("/api/agent/fix", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId, existingOutput, feedback }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || `HTTP ${res.status}`);
    }
    return body;
  };

  // ═══════════════════════════════════════════════
  // AUTONOMOUS PIPELINE WITH FEEDBACK LOOPS
  // ═══════════════════════════════════════════════
  const runPipeline = async () => {
    if (!input.trim()) return;
    setIsRunning(true); setStartTime(Date.now());
    setAgentStates({}); setAgentOutputs({}); setAgentIterations({});
    setLogs([]); setSelectedAgent(null); setTotalTime(0);
    setError(null); setFeedbackArrows([]);
    abortRef.current = false;

    addLog("🚀 Starting Autonomous Multi-Agent Pipeline", "system");
    addLog("🔄 Feedback loops enabled: evaluators can send agents back for revisions", "system");
    addLog(`🧠 Model: ${providers[activeProvider]?.name || activeProvider} / ${activeModel}`, "system");
    addLog(`📝 Input: "${input.slice(0, 120)}..."`, "info");
    addLog(`🛠️ Stack: ${Object.values(techStack).join(" | ")}`, "info");

    const states = {}; AGENTS.forEach(a => states[a.id] = "waiting");
    setAgentStates(states);

    // Store outputs by agent id — these get updated on feedback iterations
    const outputs = {};
    const iterations = {}; // agentId -> number of times it has been called

    // Run a single agent call
    const runAgent = async (agentId, inputForAgent, feedback) => {
      const agent = AGENTS.find(a => a.id === agentId);
      iterations[agentId] = (iterations[agentId] || 0) + 1;
      setAgentIterations(prev => ({ ...prev, [agentId]: iterations[agentId] }));

      setCurrentAgentId(agentId);
      setAgentStates(prev => ({ ...prev, [agentId]: feedback ? "revising" : "running" }));
      setSelectedAgent(agentId);

      if (feedback) {
        addLog(`↩ Agent ${agentId}: Revising based on feedback (iteration ${iterations[agentId]}/${maxCycles})`, "warn");
      } else {
        const extra = agentId === 6 ? " (8-batch × 16K = ~131K capacity)" : "";
        addLog(`▶ Agent ${agentId}: ${agent.name} — Starting${extra}...`, "agent");
      }

      try {
        const result = await callAgent(agentId, input, inputForAgent, feedback);
        if (result.error) throw new Error(result.error);

        outputs[agentId] = result;
        setAgentOutputs(prev => ({ ...prev, [agentId]: result }));
        return result;
      } catch (err) {
        addLog(`❌ Agent ${agentId}: ${err.message}`, "error");
        throw err;
      }
    };

    // Run evaluator with feedback loop — uses fixAgent for targeted revisions
    const runEvalLoop = async (evalAgentId, creatorAgentId, creatorInput) => {
      const evalAgent = AGENTS.find(a => a.id === evalAgentId);
      const creatorAgent = AGENTS.find(a => a.id === creatorAgentId);
      let feedbackCycles = 0;
      let currentOutput = outputs[creatorAgentId];

      while (!abortRef.current) {
        // Run evaluator on current output
        const evalResult = await runAgent(evalAgentId, currentOutput, null);
        const score = evalResult.qualityScore || 0;

        if (score >= evalAgent.threshold) {
          setAgentStates(prev => ({ ...prev, [evalAgentId]: "complete" }));
          addLog(`✅ Agent ${evalAgentId}: Score ${score}% ≥ ${evalAgent.threshold}% — APPROVED ✓`, "success");
          return evalResult;
        }

        feedbackCycles++;
        if (feedbackCycles >= maxCycles) {
          setAgentStates(prev => ({ ...prev, [evalAgentId]: "complete" }));
          addLog(`⚠️ Agent ${evalAgentId}: Score ${score}% — Safety cap (${maxCycles} cycles) reached`, "warn");
          return evalResult;
        }

        // Extract feedback from evaluator
        const feedbackKey = `feedbackForAgent${creatorAgentId}`;
        const feedback = evalResult[feedbackKey] || evalResult.recommendations || [];

        if (feedback.length === 0) {
          setAgentStates(prev => ({ ...prev, [evalAgentId]: "complete" }));
          addLog(`⚠️ Agent ${evalAgentId}: Score ${score}% but no actionable feedback — proceeding`, "warn");
          return evalResult;
        }

        addLog(`🔄 Agent ${evalAgentId} → Agent ${creatorAgentId}: ${feedback.length} items — cycle ${feedbackCycles}/${maxCycles} (score ${score}% < ${evalAgent.threshold}%)`, "warn");
        setFeedbackArrows(prev => [...prev, { from: evalAgentId, to: creatorAgentId, cycle: feedbackCycles }]);
        setAgentStates(prev => ({ ...prev, [evalAgentId]: "waiting" }));

        // TARGETED FIX — send existing output + feedback, get patched version back
        iterations[creatorAgentId] = (iterations[creatorAgentId] || 0) + 1;
        setAgentIterations(prev => ({ ...prev, [creatorAgentId]: iterations[creatorAgentId] }));
        setCurrentAgentId(creatorAgentId);
        setAgentStates(prev => ({ ...prev, [creatorAgentId]: "revising" }));
        setSelectedAgent(creatorAgentId);
        addLog(`🔧 Agent ${creatorAgentId}: Revising (targeted fix, not regeneration)...`, "warn");

        try {
          const revisedResult = await fixAgent(creatorAgentId, currentOutput, feedback);
          const revisedScore = revisedResult.qualityScore || 0;

          outputs[creatorAgentId] = revisedResult;
          setAgentOutputs(prev => ({ ...prev, [creatorAgentId]: revisedResult }));
          setAgentStates(prev => ({ ...prev, [creatorAgentId]: "complete" }));
          addLog(`✅ Agent ${creatorAgentId}: Revised — score ${revisedScore}% (was ${score}%) — re-evaluating...`, revisedScore > score ? "success" : "info");

          currentOutput = revisedResult;
        } catch (err) {
          addLog(`❌ Agent ${creatorAgentId} fix failed: ${err.message} — proceeding with current version`, "error");
          setAgentStates(prev => ({ ...prev, [creatorAgentId]: "complete", [evalAgentId]: "complete" }));
          return null;
        }
      }
    };

    try {
      // ── Agent 1: Requirements ──
      const req = await runAgent(1, null, null);
      setAgentStates(prev => ({ ...prev, 1: "complete" }));
      addLog(`✅ Agent 1: Score ${req.qualityScore}% — PASSED`, "success");

      if (abortRef.current) return;

      // ── Agent 2 ↔ 3: PRD with feedback loop ──
      const prd = await runAgent(2, req, null);
      setAgentStates(prev => ({ ...prev, 2: "complete" }));
      addLog(`✅ Agent 2: Score ${prd.qualityScore}% — PRD created`, "success");

      if (abortRef.current) return;

      const evalPrd = await runEvalLoop(3, 2, req);

      if (abortRef.current) return;

      // Use latest Agent 2 output (may have been revised)
      const latestPrd = outputs[2];

      // ── Agent 4 ↔ 5: Architecture with feedback loop ──
      const arch = await runAgent(4, latestPrd, null);
      setAgentStates(prev => ({ ...prev, 4: "complete" }));
      addLog(`✅ Agent 4: Score ${arch.qualityScore}% — Architecture designed`, "success");

      if (abortRef.current) return;

      const evalArch = await runEvalLoop(5, 4, latestPrd);

      if (abortRef.current) return;

      const latestArch = outputs[4];

      // ── Agent 6 ↔ 7 ↔ 8: Code Gen with targeted fix feedback loops ──
      const codeResult = await runAgent(6, latestArch, null);
      outputs[6] = codeResult;
      setAgentStates(prev => ({ ...prev, 6: "complete" }));
      addLog(`✅ Agent 6: Code generated — ${codeResult.keyFiles?.length || "?"} files, ${codeResult.projectStructure?.totalLinesOfCode || "?"} LOC`, "success");

      if (abortRef.current) return;

      // Agent 7: Execution validation → keeps fixing until PASS or safety cap
      let codeFeedbackCycles = 0;
      let execResult;
      while (!abortRef.current) {
        execResult = await runAgent(7, outputs[6], null);
        const execScore = execResult.qualityScore || 0;
        const execPassed = execScore >= AGENTS.find(a => a.id === 7).threshold;

        if (execPassed) {
          setAgentStates(prev => ({ ...prev, 7: "complete" }));
          addLog(`✅ Agent 7: Score ${execScore}% ≥ ${AGENTS.find(a => a.id === 7).threshold}% — PASSED ✓`, "success");
          break;
        }

        codeFeedbackCycles++;
        if (codeFeedbackCycles >= maxCycles) {
          setAgentStates(prev => ({ ...prev, 7: "complete" }));
          addLog(`⚠️ Agent 7: Score ${execScore}% — Safety cap (${maxCycles} cycles) reached, proceeding`, "warn");
          break;
        }

        const execFeedback = execResult.feedbackForAgent6 || execResult.errorsFound?.map(e => `[${e.severity}] ${e.file}: ${e.description} — Fix: ${e.suggestedFix}`) || [];

        if (execFeedback.length === 0) {
          // Score below threshold but no specific feedback — nothing actionable to fix
          setAgentStates(prev => ({ ...prev, 7: "complete" }));
          addLog(`⚠️ Agent 7: Score ${execScore}% but no specific issues to fix — proceeding`, "warn");
          break;
        }

        addLog(`🔄 Agent 7 → Agent 6: ${execFeedback.length} issues — cycle ${codeFeedbackCycles}/${maxCycles} (targeted fix)`, "warn");
        setFeedbackArrows(prev => [...prev, { from: 7, to: 6, cycle: codeFeedbackCycles }]);
        setAgentStates(prev => ({ ...prev, 7: "waiting", 6: "revising" }));
        setCurrentAgentId(6);
        setSelectedAgent(6);

        try {
          const fixedCode = await fixAgent(6, outputs[6], execFeedback);
          outputs[6] = fixedCode;
          setAgentOutputs(prev => ({ ...prev, 6: fixedCode }));
          setAgentStates(prev => ({ ...prev, 6: "complete" }));
          iterations[6] = (iterations[6] || 0) + 1;
          setAgentIterations(prev => ({ ...prev, 6: iterations[6] }));
          addLog(`✅ Agent 6: Patched ${fixedCode._fixSummary?.length || "?"} issues — re-validating...`, "success");
        } catch (err) {
          addLog(`❌ Agent 6 fix failed: ${err.message} — proceeding with current code`, "error");
          setAgentStates(prev => ({ ...prev, 6: "complete", 7: "complete" }));
          break;
        }
      }

      if (abortRef.current) return;

      // Agent 8: QA Testing → keeps fixing until PASS or safety cap
      let qaFeedbackCycles = 0;
      let qaResult;
      while (!abortRef.current) {
        qaResult = await runAgent(8, outputs[6], null);
        const qaScore = qaResult.qualityScore || 0;
        const qaPassed = qaScore >= AGENTS.find(a => a.id === 8).threshold;

        if (qaPassed) {
          setAgentStates(prev => ({ ...prev, 8: "complete" }));
          addLog(`✅ Agent 8: Score ${qaScore}% ≥ ${AGENTS.find(a => a.id === 8).threshold}% — ALL TESTS PASSED ✓`, "success");
          break;
        }

        qaFeedbackCycles++;
        if (qaFeedbackCycles >= maxCycles) {
          setAgentStates(prev => ({ ...prev, 8: "complete" }));
          addLog(`⚠️ Agent 8: Score ${qaScore}% — Safety cap (${maxCycles} cycles) reached, proceeding`, "warn");
          break;
        }

        const qaFeedback = qaResult.feedbackForAgent6 || [];

        if (qaFeedback.length === 0) {
          setAgentStates(prev => ({ ...prev, 8: "complete" }));
          addLog(`⚠️ Agent 8: Score ${qaScore}% but no specific defects reported — proceeding`, "warn");
          break;
        }

        addLog(`🔄 Agent 8 → Agent 6: ${qaFeedback.length} defects — cycle ${qaFeedbackCycles}/${maxCycles} (targeted fix)`, "warn");
        setFeedbackArrows(prev => [...prev, { from: 8, to: 6, cycle: qaFeedbackCycles }]);
        setAgentStates(prev => ({ ...prev, 8: "waiting", 6: "revising" }));
        setCurrentAgentId(6);
        setSelectedAgent(6);

        try {
          const fixedCode = await fixAgent(6, outputs[6], qaFeedback);
          outputs[6] = fixedCode;
          setAgentOutputs(prev => ({ ...prev, 6: fixedCode }));
          setAgentStates(prev => ({ ...prev, 6: "complete" }));
          iterations[6] = (iterations[6] || 0) + 1;
          setAgentIterations(prev => ({ ...prev, 6: iterations[6] }));
          addLog(`✅ Agent 6: Patched ${fixedCode._fixSummary?.length || "?"} defects — re-testing...`, "success");
        } catch (err) {
          addLog(`❌ Agent 6 fix failed: ${err.message} — proceeding with current code`, "error");
          setAgentStates(prev => ({ ...prev, 6: "complete", 8: "complete" }));
          break;
        }
      }

      if (abortRef.current) return;

      // ── Agent 9: Documentation ──
      const docs = await runAgent(9, outputs[6], null);
      setAgentStates(prev => ({ ...prev, 9: "complete" }));
      addLog(`✅ Agent 9: Score ${docs.qualityScore}% — Documentation complete`, "success");

      if (abortRef.current) return;

      // ── Agent 10 ↔ 11: UI/UX Design with Testing feedback loop ──
      addLog("🎨 Starting UI/UX Design phase...", "system");
      const uiResult = await runAgent(10, outputs[6], null);
      outputs[10] = uiResult;
      setAgentStates(prev => ({ ...prev, 10: "complete" }));
      addLog(`✅ Agent 10: UI generated — ${uiResult.keyFiles?.length || "?"} frontend files`, "success");

      if (abortRef.current) return;

      // Agent 11: UI Testing → targeted fixes to Agent 10
      let uiFeedbackCycles = 0;
      while (!abortRef.current) {
        const uiTestResult = await runAgent(11, outputs[10], null);
        const uiScore = uiTestResult.qualityScore || 0;
        const uiPassed = uiScore >= AGENTS.find(a => a.id === 11).threshold;

        if (uiPassed) {
          setAgentStates(prev => ({ ...prev, 11: "complete" }));
          addLog(`✅ Agent 11: Score ${uiScore}% — UI APPROVED ✓`, "success");
          break;
        }

        uiFeedbackCycles++;
        if (uiFeedbackCycles >= maxCycles) {
          setAgentStates(prev => ({ ...prev, 11: "complete" }));
          addLog(`⚠️ Agent 11: Score ${uiScore}% — Safety cap reached`, "warn");
          break;
        }

        const uiFeedback = uiTestResult.feedbackForAgent10 || [];
        if (uiFeedback.length === 0) {
          setAgentStates(prev => ({ ...prev, 11: "complete" }));
          break;
        }

        addLog(`🔄 Agent 11 → Agent 10: ${uiFeedback.length} UI issues — cycle ${uiFeedbackCycles}/${maxCycles}`, "warn");
        setFeedbackArrows(prev => [...prev, { from: 11, to: 10, cycle: uiFeedbackCycles }]);
        setAgentStates(prev => ({ ...prev, 11: "waiting", 10: "revising" }));
        setCurrentAgentId(10);
        setSelectedAgent(10);

        try {
          const fixedUI = await fixAgent(10, outputs[10], uiFeedback);
          outputs[10] = fixedUI;
          setAgentOutputs(prev => ({ ...prev, 10: fixedUI }));
          setAgentStates(prev => ({ ...prev, 10: "complete" }));
          iterations[10] = (iterations[10] || 0) + 1;
          setAgentIterations(prev => ({ ...prev, 10: iterations[10] }));
          addLog(`✅ Agent 10: UI patched — re-testing...`, "success");
        } catch (err) {
          addLog(`❌ Agent 10 fix failed: ${err.message}`, "error");
          setAgentStates(prev => ({ ...prev, 10: "complete", 11: "complete" }));
          break;
        }
      }

      // Merge UI files into main codebase
      if (outputs[10]?.keyFiles?.length) {
        const merged6 = { ...outputs[6] };
        for (const uiFile of outputs[10].keyFiles) {
          const idx = merged6.keyFiles.findIndex(f => f.path === uiFile.path);
          if (idx !== -1) merged6.keyFiles[idx] = uiFile;
          else merged6.keyFiles.push(uiFile);
        }
        if (merged6.projectStructure) {
          merged6.projectStructure.totalFiles = merged6.keyFiles.length;
          merged6.projectStructure.totalLinesOfCode = merged6.keyFiles.reduce((s, f) => s + (f.linesOfCode || 0), 0);
        }
        outputs[6] = merged6;
        setAgentOutputs(prev => ({ ...prev, 6: merged6 }));
      }

      addLog("🎉 Autonomous Pipeline Complete!", "system");
      addLog(`📊 Total feedback loops: ${feedbackArrows.length}`, "system");

      // Save to history
      try {
        const histRes = await fetch("/api/history", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input, techStack, agentOutputs: outputs, provider: activeProvider, model: activeModel }),
        });
        const histData = await histRes.json();
        if (histRes.ok) {
          addLog(`💾 Saved to history: ${histData.id}`, "success");
          fetchHistory(); // refresh history list
        }
      } catch (e) { addLog(`⚠️ History save failed: ${e.message}`, "warn"); }

      // Auto-save on completion
      await autoSaveProject(outputs);

    } catch (err) {
      setError(err.message);
      addLog(`❌ Pipeline error: ${err.message}`, "error");
    } finally {
      setCurrentAgentId(null);
      setIsRunning(false);
    }
  };

  const stopPipeline = () => { abortRef.current = true; setIsRunning(false); addLog("⛔ Stopping...", "error"); };
  const formatTime = (s) => `${Math.floor(s/60)}:${(s%60).toString().padStart(2,"0")}`;
  const completedCount = Object.values(agentStates).filter(s => s === "complete").length;

  // ─── Download & Auto-save functions ───
  const [autoSave, setAutoSave] = useState(true);
  const [savedDir, setSavedDir] = useState(null); // File System Access API directory handle
  const [saveStatus, setSaveStatus] = useState(null); // "saving" | "saved" | "error"

  const ensureJSZip = async () => {
    if (window.JSZip) return;
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    document.head.appendChild(s);
    await new Promise((res, rej) => { s.onload = res; s.onerror = rej; });
  };

  const buildZipBlob = async (outs) => {
    const a6 = outs[6]; if (!a6?.keyFiles?.length) return null;
    await ensureJSZip();
    const zip = new window.JSZip();
    const name = a6.projectStructure?.name || "generated-project";
    const root = zip.folder(name);
    a6.keyFiles.forEach(f => root.file(f.path.replace(/^\/+/, ""), f.content || `// ${f.description}\n`));
    if (a6.dockerConfig) root.file("Dockerfile", a6.dockerConfig);
    if (a6.envVariables?.length) {
      root.file(".env.example", a6.envVariables.map(v =>
        v.includes(" - ") ? `# ${v.split(" - ")[1]}\n${v.split(" - ")[0]}=` : `${v}=`
      ).join("\n\n"));
    }
    const docs = zip.folder(name + "/docs/agent-reports");
    Object.entries(outs).forEach(([id, out]) => {
      let data = id === "6"
        ? { ...out, keyFiles: out.keyFiles?.map(f => ({ path: f.path, description: f.description, language: f.language, linesOfCode: f.linesOfCode })) }
        : out;
      docs.file(`agent-${id}.json`, JSON.stringify(data, null, 2));
    });
    return { blob: await zip.generateAsync({ type: "blob" }), name };
  };

  // Download to browser default (Downloads folder)
  const downloadCodebase = async (outs) => {
    const result = await buildZipBlob(outs);
    if (!result) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(result.blob);
    a.download = `${result.name}.zip`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Save to a user-picked directory using File System Access API
  const saveToDirectory = async (outs, dirHandle) => {
    const a6 = outs[6]; if (!a6?.keyFiles?.length) return;
    setSaveStatus("saving");
    try {
      // Create project folder
      const name = a6.projectStructure?.name || "generated-project";
      const projectDir = await dirHandle.getDirectoryHandle(name, { create: true });

      // Write each file, creating subdirectories as needed
      for (const file of a6.keyFiles) {
        const parts = file.path.replace(/^\/+/, "").split("/");
        let currentDir = projectDir;
        // Create nested dirs
        for (let i = 0; i < parts.length - 1; i++) {
          currentDir = await currentDir.getDirectoryHandle(parts[i], { create: true });
        }
        // Write file
        const fileName = parts[parts.length - 1];
        const fileHandle = await currentDir.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(file.content || `// ${file.description}\n`);
        await writable.close();
      }

      // Write docker config
      if (a6.dockerConfig) {
        const fh = await projectDir.getFileHandle("Dockerfile", { create: true });
        const w = await fh.createWritable(); await w.write(a6.dockerConfig); await w.close();
      }

      // Write .env.example
      if (a6.envVariables?.length) {
        const envContent = a6.envVariables.map(v =>
          v.includes(" - ") ? `# ${v.split(" - ")[1]}\n${v.split(" - ")[0]}=` : `${v}=`
        ).join("\n\n");
        const fh = await projectDir.getFileHandle(".env.example", { create: true });
        const w = await fh.createWritable(); await w.write(envContent); await w.close();
      }

      // Write agent reports
      const docsDir = await projectDir.getDirectoryHandle("docs", { create: true });
      const reportsDir = await docsDir.getDirectoryHandle("agent-reports", { create: true });
      for (const [id, out] of Object.entries(outs)) {
        let data = id === "6"
          ? { ...out, keyFiles: out.keyFiles?.map(f => ({ path: f.path, description: f.description, language: f.language, linesOfCode: f.linesOfCode })) }
          : out;
        const fh = await reportsDir.getFileHandle(`agent-${id}.json`, { create: true });
        const w = await fh.createWritable(); await w.write(JSON.stringify(data, null, 2)); await w.close();
      }

      setSaveStatus("saved");
      addLog(`💾 Project saved to folder: ${name}/`, "success");
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err) {
      setSaveStatus("error");
      addLog(`❌ Save failed: ${err.message}`, "error");
      setTimeout(() => setSaveStatus(null), 3000);
    }
  };

  // Pick directory and save
  const pickDirectoryAndSave = async () => {
    try {
      if (!window.showDirectoryPicker) {
        // Fallback: just download ZIP
        addLog("⚠️ Folder picker not supported in this browser — downloading ZIP instead", "warn");
        await downloadCodebase(agentOutputs);
        return;
      }
      const dirHandle = await window.showDirectoryPicker({ mode: "readwrite", startIn: "downloads" });
      setSavedDir(dirHandle);
      await saveToDirectory(agentOutputs, dirHandle);
    } catch (err) {
      if (err.name !== "AbortError") {
        addLog(`❌ Directory picker error: ${err.message}`, "error");
      }
    }
  };

  // Auto-save on pipeline completion
  const autoSaveProject = async (outs) => {
    if (!autoSave || !outs[6]?.keyFiles?.length) return;
    try {
      if (savedDir) {
        // Re-use previously picked directory
        await saveToDirectory(outs, savedDir);
      } else {
        // Auto-download as ZIP to Downloads
        await downloadCodebase(outs);
        addLog("💾 Auto-saved ZIP to Downloads folder", "success");
      }
    } catch (err) {
      addLog(`⚠️ Auto-save failed: ${err.message} — use manual download`, "warn");
    }
  };

  const downloadAgentOutput = (agentId) => {
    const output = agentOutputs[agentId];
    if (!output) return;
    const agent = AGENTS.find(a => a.id === agentId);
    const name = `agent-${agentId}-${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${name}.json`; a.click();
  };

  const downloadAllOutputs = () => {
    const data = { generatedAt: new Date().toISOString(), pipeline: { totalTime, feedbackLoops: feedbackArrows.length, maxCycles }, agents: {} };
    Object.entries(agentOutputs).forEach(([id, output]) => {
      const agent = AGENTS.find(a => a.id === Number(id));
      data.agents[`agent_${id}_${agent?.name?.replace(/\s+/g, "_") || "unknown"}`] = {
        iterations: agentIterations[id] || 1,
        qualityScore: output.qualityScore,
        output,
      };
    });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "pipeline-full-output.json"; a.click();
  };

  // ═══════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════
  return (
    <div style={{ minHeight: "100vh", background: "#0A0B0F", color: "#fff", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <style>{`
        @keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
        @keyframes pulse { 0%,100% { opacity: 0.4; } 50% { opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        textarea:focus, select:focus { outline: none; border-color: rgba(255,255,255,0.15) !important; }
      `}</style>

      {/* Header */}
      <div style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "12px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(255,255,255,0.015)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg, #00E5A0, #00C8FF)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>⚡</div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: -0.3 }}>Autonomous Multi-Agent Coding System</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", fontFamily: "'JetBrains Mono', monospace", letterSpacing: 1 }}>
              BIDIRECTIONAL FEEDBACK LOOPS • FULLY AUTONOMOUS
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {activeModel && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 12, background: "rgba(0,229,160,0.08)", color: "#00E5A0", fontFamily: "'JetBrains Mono', monospace" }}>{providers[activeProvider]?.name} / {providers[activeProvider]?.models?.find(m => m.id === activeModel)?.name || activeModel}</span>}
          {isRunning && <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#00E5A0", animation: "pulse 1s infinite" }} />
            <span style={{ fontSize: 12, fontFamily: "'JetBrains Mono', monospace", color: "#00E5A0" }}>Agent {currentAgentId}/11 • {formatTime(totalTime)}</span>
          </div>}
          {!isRunning && completedCount > 0 && <span style={{ fontSize: 12, fontFamily: "'JetBrains Mono', monospace", color: "rgba(255,255,255,0.35)" }}>{completedCount}/11 • {formatTime(totalTime)}</span>}
          {feedbackArrows.length > 0 && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 12, background: "rgba(245,158,11,0.1)", color: "#F59E0B", fontFamily: "'JetBrains Mono', monospace" }}>↩ {feedbackArrows.length} feedback loops</span>}
          <div style={{
            fontSize: 10, padding: "4px 10px", borderRadius: 20, fontFamily: "'JetBrains Mono', monospace", fontWeight: 600,
            background: isRunning ? "rgba(0,229,160,0.1)" : error ? "rgba(239,68,68,0.1)" : "rgba(255,255,255,0.06)",
            color: isRunning ? "#00E5A0" : error ? "#EF4444" : completedCount === 11 ? "#00E5A0" : "rgba(255,255,255,0.4)",
          }}>{isRunning ? "RUNNING" : error ? "ERROR" : completedCount === 11 ? "COMPLETE" : "READY"}</div>
        </div>
      </div>

      {/* Tab bar */}
      <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,0.06)", background: "rgba(255,255,255,0.01)" }}>
        {[
          { id: "pipeline", label: "⚡ Pipeline", badge: isRunning ? "LIVE" : null },
          { id: "history", label: "📚 History & Chat", badge: historyList.length > 0 ? historyList.length : null },
        ].map(tab => (
          <div key={tab.id} onClick={() => setActiveTab(tab.id)}
            style={{ padding: "10px 24px", fontSize: 12, fontWeight: 600, cursor: "pointer", borderBottom: `2px solid ${activeTab === tab.id ? "#00E5A0" : "transparent"}`,
              color: activeTab === tab.id ? "#00E5A0" : "rgba(255,255,255,0.4)", display: "flex", alignItems: "center", gap: 8, transition: "all 0.2s" }}>
            {tab.label}
            {tab.badge && <span style={{ fontSize: 9, padding: "1px 6px", borderRadius: 10, background: activeTab === tab.id ? "rgba(0,229,160,0.15)" : "rgba(255,255,255,0.06)",
              color: activeTab === tab.id ? "#00E5A0" : "rgba(255,255,255,0.3)", fontFamily: "'JetBrains Mono', monospace" }}>{tab.badge}</span>}
          </div>
        ))}
      </div>

      {/* ═══ HISTORY TAB ═══ */}
      {activeTab === "history" && (
        <div style={{ display: "flex", height: "calc(100vh - 97px)" }}>
          {/* History list sidebar */}
          <div style={{ width: 300, borderRight: "1px solid rgba(255,255,255,0.06)", overflowY: "auto", flexShrink: 0 }}>
            <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>PROJECTS</div>
              </div>

              {/* Import buttons */}
              <div style={{ display: "flex", gap: 6, marginBottom: 4 }}>
                <button onClick={async () => {
                  // Upload ZIP file
                  const input = document.createElement("input");
                  input.type = "file";
                  input.accept = ".zip";
                  input.onchange = async (e) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    if (!window.JSZip) {
                      const s = document.createElement("script");
                      s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
                      document.head.appendChild(s);
                      await new Promise(r => { s.onload = r; });
                    }
                    try {
                      const zip = await window.JSZip.loadAsync(file);
                      const files = [];
                      const ignoreExts = new Set([".png",".jpg",".jpeg",".gif",".svg",".ico",".woff",".woff2",".ttf",".lock",".map"]);
                      const ignoreDirs = ["node_modules/",".git/","dist/","build/","__pycache__/",".next/","coverage/"];
                      for (const [path, entry] of Object.entries(zip.files)) {
                        if (entry.dir) continue;
                        if (ignoreDirs.some(d => path.includes(d))) continue;
                        const ext = "." + path.split(".").pop().toLowerCase();
                        if (ignoreExts.has(ext)) continue;
                        try {
                          const content = await entry.async("string");
                          if (content.length > 500000) continue;
                          // Remove top-level folder prefix if all files share one
                          const cleanPath = path.includes("/") ? path.split("/").slice(1).join("/") || path : path;
                          files.push({ path: cleanPath, content });
                        } catch {}
                      }
                      if (files.length === 0) { setError("No readable source files in ZIP"); return; }
                      const res = await fetch("/api/import/files", {
                        method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ files, projectName: file.name.replace(".zip", "") }),
                      });
                      const data = await res.json();
                      if (res.ok) { fetchHistory(); loadRun(data.id); }
                      else setError(data.error);
                    } catch (err) { setError("ZIP parse error: " + err.message); }
                  };
                  input.click();
                }}
                  style={{ flex: 1, padding: "7px 0", borderRadius: 6, border: "1px solid rgba(0,229,160,0.2)", background: "rgba(0,229,160,0.05)", color: "#00E5A0", fontSize: 10, fontWeight: 600, cursor: "pointer", fontFamily: "'JetBrains Mono', monospace" }}>
                  📦 Upload ZIP
                </button>
                <button onClick={async () => {
                  const path = prompt("Enter the full path to your project directory:\n(e.g. /Users/you/projects/my-app)");
                  if (!path) return;
                  try {
                    const res = await fetch("/api/import/path", {
                      method: "POST", headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ projectPath: path }),
                    });
                    const data = await res.json();
                    if (res.ok) { fetchHistory(); loadRun(data.id); }
                    else setError(data.error);
                  } catch (err) { setError(err.message); }
                }}
                  style={{ flex: 1, padding: "7px 0", borderRadius: 6, border: "1px solid rgba(59,130,246,0.2)", background: "rgba(59,130,246,0.05)", color: "#3B82F6", fontSize: 10, fontWeight: 600, cursor: "pointer", fontFamily: "'JetBrains Mono', monospace" }}>
                  📂 Local Path
                </button>
              </div>
            </div>
            {historyList.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center", color: "rgba(255,255,255,0.2)", fontSize: 12 }}>No projects yet. Run a pipeline or import a project.</div>
            ) : historyList.map(run => (
              <div key={run.id} onClick={() => loadRun(run.id)}
                style={{ padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.04)", cursor: "pointer",
                  background: selectedRun === run.id ? "rgba(0,229,160,0.05)" : "transparent",
                  borderLeft: selectedRun === run.id ? "2px solid #00E5A0" : "2px solid transparent" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span style={{ fontSize: 11 }}>{run.imported ? "📂" : "⚡"}</span>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                    {run.projectName}
                  </div>
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", fontFamily: "'JetBrains Mono', monospace" }}>
                  {new Date(run.timestamp).toLocaleDateString()} • {run.files} files • {run.loc} LOC
                </div>
                {run.imported && <div style={{ fontSize: 8, color: "#3B82F6", fontFamily: "'JetBrains Mono', monospace", marginTop: 2 }}>IMPORTED</div>}
              </div>
            ))}
          </div>

          {/* Chat panel */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            {!selectedRun ? (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,0.2)", fontSize: 14 }}>
                ← Select a pipeline run to chat about it
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div style={{ padding: "12px 20px", borderBottom: "1px solid rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{selectedRunData?.agentOutputs?.[1]?.projectName || "Project"}</div>
                    <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", fontFamily: "'JetBrains Mono', monospace" }}>
                      {selectedRunData?.agentOutputs?.[6]?.keyFiles?.length || 0} files • {selectedRunData?.agentOutputs?.[6]?.projectStructure?.totalLinesOfCode || 0} LOC
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {/* Chat model selector */}
                    <select value={chatModel || `${activeProvider}/${activeModel}`}
                      onChange={e => setChatModel(e.target.value)}
                      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, color: "#fff", padding: "4px 8px", fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>
                      {Object.entries(providers).filter(([k, p]) => p.configured).map(([key, prov]) =>
                        prov.models.map(m => (
                          <option key={`${key}/${m.id}`} value={`${key}/${m.id}`} style={{ background: "#1a1b23" }}>
                            {prov.name}: {m.name}
                          </option>
                        ))
                      )}
                    </select>
                    <button onClick={() => selectedRunData && downloadCodebase(selectedRunData.agentOutputs)}
                      style={{ padding: "5px 12px", borderRadius: 6, border: "none", background: "linear-gradient(135deg, #10B981, #3B82F6)", color: "#fff", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                      📦 Download ZIP
                    </button>
                  </div>
                </div>

                {/* Chat messages */}
                <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
                  {chatMessages.length === 0 && (
                    <div style={{ textAlign: "center", color: "rgba(255,255,255,0.15)", fontSize: 12, marginTop: 60 }}>
                      <div style={{ fontSize: 40, marginBottom: 12 }}>💬</div>
                      Ask questions about the code, request changes, or debug issues.<br/>
                      <span style={{ fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>
                        Prefix with <span style={{ color: "#00E5A0" }}>/edit</span> to modify the codebase
                        {selectedRunData?.importPath && <><br/><span style={{ color: "#3B82F6" }}>Changes auto-save to {selectedRunData.importPath}</span></>}
                      </span>
                    </div>
                  )}
                  {chatMessages.map((msg, i) => (
                    <div key={i} style={{ marginBottom: 12, display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}>
                      <div style={{
                        maxWidth: "75%", padding: "10px 14px", borderRadius: 12,
                        background: msg.role === "user" ? "rgba(0,229,160,0.1)" : "rgba(255,255,255,0.04)",
                        border: `1px solid ${msg.role === "user" ? "rgba(0,229,160,0.15)" : "rgba(255,255,255,0.06)"}`,
                      }}>
                        <div style={{ fontSize: 12, color: "#fff", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{msg.content}</div>
                        <div style={{ fontSize: 8, color: "rgba(255,255,255,0.15)", marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>
                          {msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString() : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div style={{ display: "flex", gap: 4, padding: 12 }}>
                      {[0,1,2].map(i => <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: "#00E5A0", animation: `pulse 1s ${i*0.3}s infinite` }} />)}
                    </div>
                  )}
                </div>

                {/* Chat input */}
                <div style={{ padding: "12px 20px", borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", gap: 8 }}>
                  <input value={chatInput} onChange={e => setChatInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (chatInput.startsWith("/edit ")) editCodeFromChat(chatInput.slice(6));
                        else sendChat();
                      }
                    }}
                    placeholder="Ask about the code... (prefix /edit to modify)"
                    style={{ flex: 1, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#fff", padding: "10px 14px", fontSize: 12 }} />
                  <button onClick={() => { if (chatInput.startsWith("/edit ")) editCodeFromChat(chatInput.slice(6)); else sendChat(); }}
                    disabled={!chatInput.trim() || chatLoading}
                    style={{ padding: "10px 20px", borderRadius: 8, border: "none",
                      background: chatInput.trim() ? "linear-gradient(135deg, #00E5A0, #00C8FF)" : "rgba(255,255,255,0.06)",
                      color: chatInput.trim() ? "#0A0B0F" : "rgba(255,255,255,0.3)", fontSize: 12, fontWeight: 700, cursor: chatInput.trim() ? "pointer" : "default" }}>
                    {chatInput.startsWith("/edit ") ? "✏️ Edit" : "Send"}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Right sidebar — run details */}
          {selectedRunData && (
            <div style={{ width: 260, borderLeft: "1px solid rgba(255,255,255,0.06)", overflowY: "auto", flexShrink: 0, padding: 16 }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace", marginBottom: 12 }}>RUN DETAILS</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginBottom: 16, lineHeight: 1.6 }}>
                <div><strong style={{ color: "rgba(255,255,255,0.7)" }}>Input:</strong> {selectedRunData.input?.slice(0, 150)}...</div>
                <div><strong style={{ color: "rgba(255,255,255,0.7)" }}>Stack:</strong> {Object.values(selectedRunData.techStack || {}).join(" • ")}</div>
                <div><strong style={{ color: "rgba(255,255,255,0.7)" }}>Model:</strong> {selectedRunData.provider}/{selectedRunData.model}</div>
              </div>
              <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace", marginBottom: 8 }}>AGENT SCORES</div>
              {AGENTS.map(agent => {
                const output = selectedRunData.agentOutputs?.[agent.id];
                const score = output?.qualityScore;
                return score != null ? (
                  <div key={agent.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0", fontSize: 10 }}>
                    <span style={{ color: "rgba(255,255,255,0.4)" }}>{agent.icon} {agent.name}</span>
                    <span style={{ color: score >= agent.threshold ? "#00E5A0" : "#F59E0B", fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>{score}%</span>
                  </div>
                ) : null;
              })}
              {/* File list */}
              <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace", marginTop: 16, marginBottom: 8 }}>FILES</div>
              <div style={{ maxHeight: 300, overflowY: "auto" }}>
                {(selectedRunData.agentOutputs?.[6]?.keyFiles || []).map((f, i) => (
                  <div key={i} style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", padding: "2px 0", fontFamily: "'JetBrains Mono', monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {f.path}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ PIPELINE TAB ═══ */}
      {activeTab === "pipeline" && (
      <div style={{ display: "flex", height: "calc(100vh - 97px)" }}>
        {/* Left Panel */}
        <div style={{ width: 320, borderRight: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", flexShrink: 0 }}>
          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 8, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>PROJECT REQUIREMENTS</div>
            <textarea value={input} onChange={e => setInput(e.target.value)} disabled={isRunning}
              placeholder="Describe your project..."
              style={{ width: "100%", height: 120, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#fff", padding: 12, fontSize: 12, lineHeight: 1.6, resize: "none", fontFamily: "inherit" }} />
          </div>
          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>TECH STACK</div>
            {Object.entries(TECH_STACKS).map(([cat, opts]) => (
              <div key={cat} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", marginBottom: 4, textTransform: "capitalize" }}>{cat}</div>
                <select value={techStack[cat]} onChange={e => setTechStack(p => ({ ...p, [cat]: e.target.value }))} disabled={isRunning}
                  style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, color: "#fff", padding: "6px 8px", fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }}>
                  {opts.map(o => <option key={o} value={o} style={{ background: "#1a1b23" }}>{o}</option>)}
                </select>
              </div>
            ))}
          </div>

          {/* LLM Model Selector */}
          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>LLM MODEL</div>
            {Object.keys(providers).length === 0 ? (
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.2)", fontStyle: "italic" }}>Loading models...</div>
            ) : (
              <>
                {/* Provider tabs */}
                <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
                  {Object.entries(providers).map(([key, prov]) => (
                    <div key={key}
                      onClick={() => { if (prov.configured && !isRunning) { const m = prov.models[0]?.id; if (m) switchModel(key, m); } }}
                      style={{
                        flex: 1, padding: "6px 4px", borderRadius: 6, fontSize: 10, fontWeight: 600, textAlign: "center",
                        cursor: prov.configured && !isRunning ? "pointer" : "default",
                        fontFamily: "'JetBrains Mono', monospace",
                        background: activeProvider === key ? "rgba(0,229,160,0.1)" : "rgba(255,255,255,0.03)",
                        border: `1px solid ${activeProvider === key ? "rgba(0,229,160,0.3)" : "rgba(255,255,255,0.06)"}`,
                        color: !prov.configured ? "rgba(255,255,255,0.15)" : activeProvider === key ? "#00E5A0" : "rgba(255,255,255,0.4)",
                        opacity: prov.configured ? 1 : 0.5,
                      }}>
                      {prov.name}
                      {!prov.configured && <div style={{ fontSize: 7, color: "rgba(239,68,68,0.6)", marginTop: 2 }}>no key</div>}
                    </div>
                  ))}
                </div>

                {/* Model dropdown for active provider */}
                {providers[activeProvider]?.models && (
                  <select
                    value={activeModel}
                    onChange={e => switchModel(activeProvider, e.target.value)}
                    disabled={isRunning}
                    style={{ width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, color: "#fff", padding: "7px 8px", fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }}>
                    {providers[activeProvider].models.map(m => (
                      <option key={m.id} value={m.id} style={{ background: "#1a1b23" }}>
                        {m.name} ({(m.maxOutput / 1024).toFixed(0)}K out)
                      </option>
                    ))}
                  </select>
                )}

                {/* Max output indicator */}
                {activeModel && (
                  <div style={{ fontSize: 9, color: "rgba(255,255,255,0.2)", marginTop: 6, fontFamily: "'JetBrains Mono', monospace" }}>
                    Max output: {(providers[activeProvider]?.models.find(m => m.id === activeModel)?.maxOutput || 0).toLocaleString()} tokens
                    {providers[activeProvider]?.models.find(m => m.id === activeModel)?.maxOutput >= 16384 && " • Full code gen capacity"}
                  </div>
                )}
              </>
            )}
          </div>

          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>AUTONOMY</div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Max fix cycles per gate</span>
              <span style={{ fontSize: 13, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: maxCycles >= 10 ? "#00E5A0" : "#F59E0B" }}>{maxCycles}</span>
            </div>
            <input type="range" min={1} max={20} value={maxCycles} onChange={e => setMaxCycles(Number(e.target.value))} disabled={isRunning}
              style={{ width: "100%", accentColor: "#00E5A0" }} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "rgba(255,255,255,0.2)", fontFamily: "'JetBrains Mono', monospace", marginTop: 2 }}>
              <span>1 (minimal)</span>
              <span>20 (thorough)</span>
            </div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.2)", marginTop: 6, lineHeight: 1.4 }}>
              Agents loop fix→eval until gate passes. Higher = more iterations to reach perfection. Pipeline won't move on until evaluator approves or cap reached.
            </div>
          </div>
          {error && <div style={{ margin: "0 16px", fontSize: 11, color: "#EF4444", padding: "8px 10px", background: "rgba(239,68,68,0.08)", borderRadius: 6, fontFamily: "'JetBrains Mono', monospace" }}>{error}</div>}
          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            {!isRunning ? (
              <button onClick={runPipeline} disabled={!input.trim()}
                style={{ width: "100%", padding: "10px 0", borderRadius: 8, border: "none",
                  background: input.trim() ? "linear-gradient(135deg, #00E5A0, #00C8FF)" : "rgba(255,255,255,0.06)",
                  color: input.trim() ? "#0A0B0F" : "rgba(255,255,255,0.3)", fontSize: 13, fontWeight: 700, cursor: input.trim() ? "pointer" : "default" }}>
                ⚡ Launch Autonomous Pipeline
              </button>
            ) : (
              <button onClick={stopPipeline}
                style={{ width: "100%", padding: "10px 0", borderRadius: 8, border: "1px solid rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.1)", color: "#EF4444", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                ⛔ Stop Pipeline
              </button>
            )}
          </div>
          {/* Feedback Flow Diagram */}
          {feedbackArrows.length > 0 && (
            <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 8, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>FEEDBACK LOOPS</div>
              {feedbackArrows.map((arrow, i) => (
                <div key={i} style={{ fontSize: 10, color: "#F59E0B", fontFamily: "'JetBrains Mono', monospace", marginBottom: 4, display: "flex", alignItems: "center", gap: 6, animation: "fadeIn 0.3s ease" }}>
                  <span style={{ color: "rgba(255,255,255,0.15)" }}>#{i+1}</span>
                  <span>Agent {arrow.from}</span>
                  <span style={{ color: "rgba(255,255,255,0.3)" }}>→</span>
                  <span>Agent {arrow.to}</span>
                  <span style={{ color: "rgba(255,255,255,0.2)" }}>cycle {arrow.cycle}</span>
                </div>
              ))}
            </div>
          )}
          {/* Logs */}
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "12px 16px 8px", fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>PIPELINE LOG</div>
            <div ref={logRef} style={{ flex: 1, overflowY: "auto", padding: "0 16px 16px" }}>
              {logs.map((log, i) => (
                <div key={i} style={{
                  fontSize: 10, lineHeight: 1.5, marginBottom: 3, animation: "fadeIn 0.3s ease",
                  color: log.type === "error" ? "#EF4444" : log.type === "success" ? "#00E5A0" : log.type === "warn" ? "#F59E0B" : log.type === "system" ? "#A78BFA" : log.type === "agent" ? "#00C8FF" : "rgba(255,255,255,0.45)",
                  fontFamily: "'JetBrains Mono', monospace",
                }}>
                  <span style={{ color: "rgba(255,255,255,0.15)", marginRight: 6 }}>{log.time}</span>{log.msg}
                </div>
              ))}
              {!logs.length && <div style={{ fontSize: 11, color: "rgba(255,255,255,0.15)", fontStyle: "italic", marginTop: 8 }}>Pipeline logs will appear here...</div>}
            </div>
          </div>
        </div>

        {/* Center */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>AGENT PIPELINE — AUTONOMOUS WITH FEEDBACK LOOPS</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              {AGENTS.map(agent => {
                const fb = feedbackArrows.filter(a => a.to === agent.id);
                return <AgentCard key={agent.id} agent={agent} status={agentStates[agent.id] || "idle"}
                  output={agentOutputs[agent.id]} isActive={selectedAgent === agent.id}
                  onClick={() => setSelectedAgent(agent.id)} iterations={agentIterations[agent.id] || 0}
                  feedbackFrom={fb.length > 0 ? fb[fb.length-1].from : null} maxCycles={maxCycles} />;
              })}
            </div>
          </div>
          <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>
                {selectedAgent ? `AGENT ${selectedAgent} OUTPUT — ${AGENTS[selectedAgent-1]?.name?.toUpperCase()}` : "AGENT OUTPUT"}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {selectedAgent && agentOutputs[selectedAgent] && (
                  <button onClick={() => downloadAgentOutput(selectedAgent)}
                    style={{ fontSize: 10, padding: "4px 10px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
                    ⬇ Download Agent {selectedAgent} JSON
                  </button>
                )}
                {selectedAgent && agentOutputs[selectedAgent] && <QualityGauge score={agentOutputs[selectedAgent]?.qualityScore || 0} threshold={AGENTS[(selectedAgent||1)-1]?.threshold || 90} size={36} />}
              </div>
            </div>
            <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, padding: 16, minHeight: 200 }}>
              <OutputPanel agent={selectedAgent ? AGENTS[selectedAgent-1] : null} output={selectedAgent ? agentOutputs[selectedAgent] : null} />
            </div>
          </div>
        </div>

        {/* Right Panel */}
        <div style={{ width: 260, borderLeft: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", flexShrink: 0, overflowY: "auto" }}>
          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 12, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>QUALITY GATES</div>
            {AGENTS.map(agent => {
              const score = agentOutputs[agent.id]?.qualityScore;
              const passed = score != null && score >= agent.threshold;
              const status = agentStates[agent.id];
              const iters = agentIterations[agent.id] || 0;
              return (
                <div key={agent.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, padding: "4px 0", opacity: status === "idle" || status === "waiting" ? 0.3 : 1, transition: "opacity 0.3s ease" }}>
                  <div style={{
                    width: 18, height: 18, borderRadius: 4, fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center",
                    background: passed ? "rgba(0,229,160,0.15)" : status === "running" || status === "revising" ? `${agent.color}22` : "rgba(255,255,255,0.04)",
                    color: passed ? "#00E5A0" : status === "revising" ? "#F59E0B" : status === "running" ? agent.color : "rgba(255,255,255,0.25)",
                    fontWeight: 600, fontFamily: "'JetBrains Mono', monospace",
                  }}>{passed ? "✓" : status === "running" || status === "revising" ? "●" : agent.id}</div>
                  <div style={{ flex: 1, fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{agent.name}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    {iters > 1 && <span style={{ fontSize: 8, color: "#F59E0B", fontFamily: "'JetBrains Mono', monospace" }}>×{iters}</span>}
                    <span style={{ fontSize: 10, fontFamily: "'JetBrains Mono', monospace", color: score != null ? (passed ? "#00E5A0" : "#F59E0B") : "rgba(255,255,255,0.15)" }}>
                      {score != null ? `${score}%` : `—/${agent.threshold}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>PIPELINE PROGRESS</div>
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Overall</span>
                <span style={{ fontSize: 11, fontFamily: "'JetBrains Mono', monospace", color: "#00E5A0" }}>{Math.round((completedCount/9)*100)}%</span>
              </div>
              <div style={{ height: 4, background: "rgba(255,255,255,0.06)", borderRadius: 2, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${(completedCount/9)*100}%`, background: "linear-gradient(90deg, #00E5A0, #00C8FF)", borderRadius: 2, transition: "width 0.5s ease" }} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
              <div style={{ background: "rgba(255,255,255,0.03)", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ fontSize: 9, color: "rgba(255,255,255,0.25)", marginBottom: 2, fontFamily: "'JetBrains Mono', monospace" }}>TIME</div>
                <div style={{ fontSize: 16, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>{formatTime(totalTime)}</div>
              </div>
              <div style={{ background: "rgba(255,255,255,0.03)", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ fontSize: 9, color: "rgba(255,255,255,0.25)", marginBottom: 2, fontFamily: "'JetBrains Mono', monospace" }}>LOOPS</div>
                <div style={{ fontSize: 16, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: feedbackArrows.length > 0 ? "#F59E0B" : "#fff" }}>{feedbackArrows.length}</div>
              </div>
            </div>
          </div>

          {/* Download & Save */}
          {Object.keys(agentOutputs).length > 0 && (
            <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>DOWNLOAD & SAVE</div>

              {/* Auto-save toggle */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, padding: "6px 8px", background: "rgba(255,255,255,0.02)", borderRadius: 6 }}>
                <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>Auto-save on complete</span>
                <div onClick={() => setAutoSave(!autoSave)} style={{ width: 36, height: 20, borderRadius: 10, background: autoSave ? "rgba(0,229,160,0.3)" : "rgba(255,255,255,0.1)", cursor: "pointer", position: "relative", transition: "all 0.2s" }}>
                  <div style={{ width: 16, height: 16, borderRadius: 8, background: autoSave ? "#00E5A0" : "rgba(255,255,255,0.3)", position: "absolute", top: 2, left: autoSave ? 18 : 2, transition: "all 0.2s" }} />
                </div>
              </div>

              {/* Saved directory indicator */}
              {savedDir && (
                <div style={{ fontSize: 9, color: "#00E5A0", marginBottom: 8, fontFamily: "'JetBrains Mono', monospace", padding: "4px 8px", background: "rgba(0,229,160,0.06)", borderRadius: 4, display: "flex", alignItems: "center", gap: 4 }}>
                  📁 Saving to: {savedDir.name}/
                  <span onClick={() => setSavedDir(null)} style={{ marginLeft: "auto", color: "rgba(255,255,255,0.3)", cursor: "pointer", fontSize: 12 }}>×</span>
                </div>
              )}

              {/* Save status */}
              {saveStatus && (
                <div style={{ fontSize: 10, marginBottom: 8, fontFamily: "'JetBrains Mono', monospace", padding: "4px 8px", borderRadius: 4,
                  background: saveStatus === "saved" ? "rgba(0,229,160,0.08)" : saveStatus === "saving" ? "rgba(59,130,246,0.08)" : "rgba(239,68,68,0.08)",
                  color: saveStatus === "saved" ? "#00E5A0" : saveStatus === "saving" ? "#3B82F6" : "#EF4444" }}>
                  {saveStatus === "saving" ? "⏳ Saving files..." : saveStatus === "saved" ? "✅ Saved!" : "❌ Save failed"}
                </div>
              )}

              {agentOutputs[6]?.keyFiles?.length > 0 && (
                <>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>
                    {agentOutputs[6].keyFiles.length} files • {agentOutputs[6].projectStructure?.totalLinesOfCode || "?"} LOC
                  </div>

                  {/* Primary: Save to folder (writes individual files) */}
                  <button onClick={pickDirectoryAndSave}
                    style={{ width: "100%", padding: "10px 0", borderRadius: 8, border: "none", background: "linear-gradient(135deg, #10B981, #3B82F6)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", marginBottom: 6 }}>
                    📁 Save to Folder...
                  </button>

                  {/* Secondary: Download as ZIP */}
                  <button onClick={() => downloadCodebase(agentOutputs)}
                    style={{ width: "100%", padding: "8px 0", borderRadius: 8, border: "1px solid rgba(16,185,129,0.3)", background: "rgba(16,185,129,0.06)", color: "#10B981", fontSize: 11, fontWeight: 600, cursor: "pointer", marginBottom: 6 }}>
                    📦 Download as ZIP
                  </button>
                </>
              )}

              {/* Download all outputs JSON */}
              <button onClick={downloadAllOutputs}
                style={{ width: "100%", padding: "7px 0", borderRadius: 8, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.5)", fontSize: 10, fontWeight: 600, cursor: "pointer", marginBottom: 4 }}>
                💾 Download All Agent Outputs (JSON)
              </button>

              <div style={{ fontSize: 9, color: "rgba(255,255,255,0.15)", marginTop: 6, fontFamily: "'JetBrains Mono', monospace", lineHeight: 1.4 }}>
                "Save to Folder" writes individual files to disk.<br/>
                "Download ZIP" saves a single .zip file.<br/>
                Per-agent: click agent → ⬇ above output.
              </div>
            </div>
          )}

          {/* Quality Metrics */}
          <div style={{ padding: 16 }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.3)", marginBottom: 10, letterSpacing: 1, fontFamily: "'JetBrains Mono', monospace" }}>QUALITY METRICS</div>
            {completedCount > 0 ? (() => {
              const scores = Object.values(agentOutputs).map(o => o.qualityScore).filter(Boolean);
              const avg = scores.length ? Math.round(scores.reduce((a,b) => a+b) / scores.length) : 0;
              const mn = scores.length ? Math.min(...scores) : 0;
              const mx = scores.length ? Math.max(...scores) : 0;
              return <div>
                <div style={{ textAlign: "center", marginBottom: 12 }}>
                  <QualityGauge score={avg} threshold={93} size={90} />
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>AVG QUALITY</div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}>
                  <span style={{ color: "rgba(255,255,255,0.25)" }}>Min: <span style={{ color: "#F59E0B" }}>{mn}%</span></span>
                  <span style={{ color: "rgba(255,255,255,0.25)" }}>Max: <span style={{ color: "#00E5A0" }}>{mx}%</span></span>
                </div>
                {scores.length >= 2 && <div style={{ marginTop: 12 }}><MiniGraph data={scores} color="#00E5A0" height={32} /></div>}
              </div>;
            })() : <div style={{ fontSize: 11, color: "rgba(255,255,255,0.15)", fontStyle: "italic", textAlign: "center", padding: 16 }}>Metrics appear after pipeline run</div>}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
