export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TextCompletionClient {
  completeText(
    model: string,
    messages: ChatMessage[],
    options?: { temperature?: number; maxTokens?: number; purpose?: 'score_batch' | 'synthesize_batch' | 'generate_highlights' | 'rewrite_style' | 'complete_text' }
  ): Promise<string>;
  completeWithFallback(
    model: string,
    fallbackModels: string[],
    task: (modelName: string) => Promise<string>
  ): Promise<string>;
  close?(): Promise<void>;
}
