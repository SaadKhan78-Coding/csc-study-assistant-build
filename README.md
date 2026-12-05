# CSC Study Assistant — Build Application Code

**ARIN 121 Final Project (Fall 2026), Queen's University**

Application code for CSC Study Assistant, exported from Google AI Studio **Build**. It is a practice tool for the legacy Canadian Securities Course: learners choose a section, difficulty and format, answer one question at a time, and get feedback with a numbered topic reference and an end-of-session summary.

- **Published app:** https://csc-study-assistant.ai.studio
- **Prompt development repository** (system prompts V1–V5, Build prompt, knowledge base): https://github.com/SaadKhan78-Coding/csc-study-assistant-prompts

At startup, `server.ts` loads `system_prompt_v5.txt` and `csc_knowledge_base.md` from the prompt repository and sends them as the system instruction to `gemini-3.5-flash-lite`. Answer checking, unit validation, numerical recalculation and scoring run in code (`src/utils/answerValidation.ts`).

The Gemini API key is supplied by Google AI Studio at runtime; no keys are stored in this repository.
