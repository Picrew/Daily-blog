import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildScoringPrompt,
  getPromptLoadWarnings,
  resetPromptLoadWarnings
} from '@daily-blog/ai';

describe('prompt loader', () => {
  it('falls back to built-in template and reports warning when skill files are missing', async () => {
    const oldInitCwd = process.env.INIT_CWD;
    const dir = await mkdtemp(join(tmpdir(), 'daily-blog-prompt-missing-'));
    process.env.INIT_CWD = dir;
    try {
      resetPromptLoadWarnings();
      const prompt = buildScoringPrompt([
        {
          index: 0,
          title: 'A',
          excerpt: 'B',
          sourceName: 'C',
          publishedAt: '2026-02-15T00:00:00.000Z'
        }
      ]);

      expect(prompt).toContain('评分规则');
      expect(getPromptLoadWarnings().some((item) => item.includes('fallback to built-in scoring'))).toBe(true);
    } finally {
      process.env.INIT_CWD = oldInitCwd;
    }
  });

  it('uses skill prompt template when files are present', async () => {
    const oldInitCwd = process.env.INIT_CWD;
    const dir = await mkdtemp(join(tmpdir(), 'daily-blog-prompt-present-'));
    const refs = join(dir, 'skills/prompt-editorial/references');
    await mkdir(refs, { recursive: true });
    await writeFile(join(refs, 'scoring.zh.md'), 'SCORING {{ARTICLES_BLOCK}}', 'utf8');

    process.env.INIT_CWD = dir;
    try {
      resetPromptLoadWarnings();

      const prompt = buildScoringPrompt([
        {
          index: 7,
          title: 'X',
          excerpt: 'Y',
          sourceName: 'Z',
          publishedAt: '2026-02-15T00:00:00.000Z'
        }
      ]);

      expect(prompt).toContain('SCORING Index 7');
      expect(getPromptLoadWarnings()).toHaveLength(0);
    } finally {
      process.env.INIT_CWD = oldInitCwd;
    }
  });

  it('loads english prompt template when language is en', async () => {
    const oldInitCwd = process.env.INIT_CWD;
    const dir = await mkdtemp(join(tmpdir(), 'daily-blog-prompt-en-'));
    const refs = join(dir, 'skills/prompt-editorial/references');
    await mkdir(refs, { recursive: true });
    await writeFile(join(refs, 'scoring.en.md'), 'EN SCORE {{ARTICLES_BLOCK}}', 'utf8');

    process.env.INIT_CWD = dir;
    try {
      resetPromptLoadWarnings();
      const prompt = buildScoringPrompt(
        [
          {
            index: 1,
            title: 'A',
            excerpt: 'B',
            sourceName: 'C',
            publishedAt: '2026-02-15T00:00:00.000Z'
          }
        ],
        'en'
      );

      expect(prompt).toContain('EN SCORE Index 1');
      expect(getPromptLoadWarnings()).toHaveLength(0);
    } finally {
      process.env.INIT_CWD = oldInitCwd;
    }
  });
});
