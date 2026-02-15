import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface, type Interface as ReadLineInterface } from 'node:readline';
import { providerForModel } from './modelRouter.js';
import type { ChatMessage, TextCompletionClient } from './clientTypes.js';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: NodeJS.Timeout;
}

interface WorkerRequest {
  id: string;
  method: string;
  params: Record<string, unknown>;
}

interface WorkerSuccess {
  id: string;
  ok: true;
  result: Record<string, unknown>;
}

interface WorkerFailure {
  id: string;
  ok: false;
  error?: {
    code?: string;
    message?: string;
  };
}

type WorkerResponse = WorkerSuccess | WorkerFailure;

export interface PythonBridgeConfig {
  workspaceRoot: string;
  requestTimeoutMs: number;
  providerLimits?: Partial<Record<'openrouter' | 'siliconflow' | 'deepseek' | 'moonshot' | 'minimax', number>>;
  restartRetries?: number;
  pythonBin?: string;
}

export class PythonBridgeClient implements TextCompletionClient {
  private process: ChildProcessWithoutNullStreams | null = null;

  private stdoutReader: ReadLineInterface | null = null;

  private pending = new Map<string, PendingRequest>();

  private counter = 0;

  private configured = false;

  private configuring: Promise<void> | null = null;

  private readonly restartRetries: number;

  constructor(private readonly config: PythonBridgeConfig) {
    this.restartRetries = Math.max(0, config.restartRetries ?? 1);
  }

  private nextId(): string {
    this.counter += 1;
    return `req-${Date.now()}-${this.counter}`;
  }

  private startProcess(): void {
    if (this.process && !this.process.killed) return;

    const venvPython = resolve(this.config.workspaceRoot, '.venv/bin/python');
    const pythonBin =
      this.config.pythonBin ||
      process.env.DAILY_BLOG_PYTHON_BIN ||
      (existsSync(venvPython) ? venvPython : 'python3');
    const scriptPath = resolve(this.config.workspaceRoot, 'packages/ai-worker-py/worker.py');

    this.process = spawn(pythonBin, [scriptPath], {
      cwd: this.config.workspaceRoot,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    this.stdoutReader = createInterface({ input: this.process.stdout });
    this.stdoutReader.on('line', (line) => this.handleLine(line));

    this.process.stderr.on('data', () => {
      // worker stderr is intentionally not surfaced to avoid leaking secrets into console output.
    });

    this.process.on('exit', () => {
      this.configured = false;
      this.rejectPending(new Error('Python worker exited unexpectedly.'));
      this.cleanupProcessHandles();
    });

    this.process.on('error', (error) => {
      this.configured = false;
      this.rejectPending(error);
      this.cleanupProcessHandles();
    });
  }

  private cleanupProcessHandles(): void {
    if (this.stdoutReader) {
      this.stdoutReader.close();
      this.stdoutReader = null;
    }
    this.process = null;
  }

  private rejectPending(error: Error): void {
    for (const [id, item] of this.pending.entries()) {
      clearTimeout(item.timer);
      item.reject(error);
      this.pending.delete(id);
    }
  }

  private handleLine(line: string): void {
    let parsed: WorkerResponse;
    try {
      parsed = JSON.parse(line) as WorkerResponse;
    } catch {
      return;
    }

    if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string') return;
    const pending = this.pending.get(parsed.id);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.pending.delete(parsed.id);

    if (parsed.ok) {
      pending.resolve(parsed.result);
      return;
    }

    const message = parsed.error?.message || 'python-worker-request-failed';
    pending.reject(new Error(message));
  }

  private async ensureConfigured(): Promise<void> {
    if (this.configured) return;
    if (this.configuring) {
      await this.configuring;
      return;
    }

    this.configuring = (async () => {
      this.startProcess();
      await this.callWorker('configure', {
        providerLimits: this.config.providerLimits ?? {}
      });
      this.configured = true;
    })();

    try {
      await this.configuring;
    } finally {
      this.configuring = null;
    }
  }

  private async callWorker(
    method: string,
    params: Record<string, unknown>,
    retryCount = 0
  ): Promise<Record<string, unknown>> {
    await this.ensureProcess();

    const reqId = this.nextId();
    const timeout = this.config.requestTimeoutMs;

    const payload: WorkerRequest = {
      id: reqId,
      method,
      params
    };

    const resultPromise = new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        rejectPromise(new Error(`python-worker-timeout (${method})`));
      }, timeout);

      this.pending.set(reqId, {
        resolve: (value) => resolvePromise(value as Record<string, unknown>),
        reject: rejectPromise,
        timer
      });

      this.process?.stdin.write(`${JSON.stringify(payload)}\n`);
    });

    try {
      return await resultPromise;
    } catch (error) {
      if (retryCount >= this.restartRetries) throw error;
      await this.restart();
      return this.callWorker(method, params, retryCount + 1);
    }
  }

  private async ensureProcess(): Promise<void> {
    this.startProcess();
    if (!this.process || this.process.killed) {
      throw new Error('Unable to start python worker process.');
    }
  }

  private async restart(): Promise<void> {
    if (this.process && !this.process.killed) {
      this.process.kill('SIGTERM');
    }
    this.cleanupProcessHandles();
    this.configured = false;
    this.startProcess();
  }

  async completeText(
    model: string,
    messages: ChatMessage[],
    options: { temperature?: number; maxTokens?: number; purpose?: string } = {}
  ): Promise<string> {
    await this.ensureConfigured();

    const purpose = options.purpose && options.purpose !== 'complete_text' ? options.purpose : 'complete_text';
    const method =
      purpose === 'score_batch' ||
      purpose === 'synthesize_batch' ||
      purpose === 'generate_highlights' ||
      purpose === 'rewrite_style'
        ? purpose
        : 'complete_text';

    const result = await this.callWorker(method, {
      model,
      fallbackModels: [],
      messages,
      temperature: options.temperature,
      maxTokens: options.maxTokens ?? 4096,
      requestTimeoutMs: this.config.requestTimeoutMs,
      providerLimits: this.config.providerLimits ?? {}
    });

    const text = result.text;
    return typeof text === 'string' ? text : '';
  }

  async completeWithFallback(
    model: string,
    fallbackModels: string[],
    task: (modelName: string) => Promise<string>
  ): Promise<string> {
    const candidates = [model, ...fallbackModels.filter((item) => item !== model)];
    let lastError: unknown;

    for (const candidate of candidates) {
      try {
        return await task(candidate);
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('All fallback models failed.');
  }

  resolveProvider(modelId: string): ReturnType<typeof providerForModel> {
    return providerForModel(modelId);
  }

  async close(): Promise<void> {
    for (const [id, pending] of this.pending.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('python-worker-closed'));
      this.pending.delete(id);
    }

    if (this.process && !this.process.killed) {
      this.process.kill('SIGTERM');
    }
    this.cleanupProcessHandles();
    this.configured = false;
    this.configuring = null;
  }
}
