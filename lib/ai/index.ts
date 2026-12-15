import { env } from '../env';
import { gemini } from './gemini';
import { mock } from './mock';
import type { AIProvider } from './types';

export function getAI(): AIProvider {
  return env.aiProvider === 'mock' ? mock : gemini;
}

export * from './types';
