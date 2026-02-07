# ⚡ Multi-Agent Autonomous Coding System

Enterprise-grade 9-agent pipeline that transforms project requirements into production-ready software specifications.

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Set your Anthropic API key

```bash
cp .env.example .env
```

Edit `.env` and add your API key:

```
ANTHROPIC_API_KEY=sk-ant-api03-your-key-here
```

> Get your API key at https://console.anthropic.com/settings/keys

### 3. Run the app

```bash
npm run dev
```

This starts both:
- **Frontend**: http://localhost:5173
- **Backend API proxy**: http://localhost:3001

### 4. Use it

1. Open http://localhost:5173
2. Type your project description in the input box
3. Select your preferred tech stack
4. Click **⚡ Launch Pipeline**
5. Watch all 9 agents process sequentially with quality gates

## Architecture

```
Browser (React + Vite)
    ↓ POST /api/agent
Express proxy server (port 3001)
    ↓ Anthropic SDK
Claude Sonnet 4 API
```

The Express backend proxy handles:
- API key management (keeps it server-side)
- JSON response parsing and cleanup
- Error handling and logging

## Agents

| # | Agent | Quality Gate | Purpose |
|---|-------|-------------|---------|
| 1 | Requirements Refinement | 95% | Parse input → structured requirements |
| 2 | PRD & Tech Spec | 95% | Requirements → detailed PRD |
| 3 | PRD Evaluation | 93% | QA on completeness & consistency |
| 4 | Architecture Design | 95% | System architecture & components |
| 5 | Architecture Eval | 90% | Evaluate soundness & security |
| 6 | Code Generation | 95% | Generate project code structure |
| 7 | Execution & Validation | 98% | Runtime validation simulation |
| 8 | QA & Testing | 95% | Comprehensive testing results |
| 9 | Documentation & Delivery | 100% | Final documentation package |

## Troubleshooting

**"fetch failed" or network error**: Make sure the backend is running on port 3001. Check terminal for errors.

**"JSON parse failed"**: The LLM returned non-JSON. The backend retries automatically up to 3 times.

**API rate limits**: If you hit rate limits, wait a minute and try again. Each pipeline run makes 9+ API calls.

## Cost

Each full pipeline run uses approximately 9 API calls to Claude Sonnet. At current pricing (~$3/M input, $15/M output tokens), a typical run costs roughly $0.50-$2.00 depending on project complexity.
