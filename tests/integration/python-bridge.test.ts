import { cp, mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PythonBridgeClient } from '@daily-blog/ai';

describe('python bridge', () => {
  it('communicates with NDJSON worker process', async () => {
    const root = await mkdtemp(join(tmpdir(), 'daily-blog-py-bridge-'));
    const workerDir = join(root, 'packages/ai-worker-py');
    await mkdir(workerDir, { recursive: true });
    await cp(join(process.cwd(), 'tests/fixtures/python/mock_worker.py'), join(workerDir, 'worker.py'));

    const oldBin = process.env.DAILY_BLOG_PYTHON_BIN;
    process.env.DAILY_BLOG_PYTHON_BIN = 'python3';

    const client = new PythonBridgeClient({
      workspaceRoot: root,
      requestTimeoutMs: 5000,
      providerLimits: { deepseek: 1 }
    });

    try {
      const text = await client.completeText(
        'deepseek-chat',
        [{ role: 'user', content: 'hello' }],
        { maxTokens: 32 }
      );
      expect(text).toBe('ok-from-mock');
    } finally {
      await client.close();
      process.env.DAILY_BLOG_PYTHON_BIN = oldBin;
    }
  });
});
