import { env } from '../config/env.js';
import { logger } from '../shared/utils/logger.js';

/**
 * OpenAI GPT-4o API client wrapper.
 * Used for strategy parsing and daily report improvement_focus generation.
 */

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatCompletionResponse {
  choices: Array<{
    message: {
      content: string;
    };
  }>;
}

export class OpenAIClient {
  private readonly apiKey: string | undefined;
  private readonly baseUrl = 'https://api.openai.com/v1';
  private readonly model = 'gpt-4o';

  constructor() {
    this.apiKey = env.OPENAI_API_KEY;
  }

  get isAvailable(): boolean {
    return !!this.apiKey;
  }

  /**
   * Send a chat completion request to GPT-4o.
   * Returns the parsed content or null on failure.
   */
  async chatCompletion(messages: ChatMessage[], options?: {
    temperature?: number;
    max_tokens?: number;
    response_format?: { type: 'json_object' };
  }): Promise<string | null> {
    if (!this.apiKey) {
      return null;
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: options?.temperature ?? 0.3,
        max_tokens: options?.max_tokens ?? 2000,
        ...(options?.response_format != null && { response_format: options.response_format })
      }),
      signal: AbortSignal.timeout(30_000) // 30 second timeout
    });

    if (!response.ok) {
      logger.error({ status: response.status, statusText: response.statusText }, 'OpenAI API error');
      return null;
    }

    const data = await response.json() as ChatCompletionResponse;
    return data.choices[0]?.message?.content ?? null;
  }
}

/** Singleton */
export const openaiClient = new OpenAIClient();
