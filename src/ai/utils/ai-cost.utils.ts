import { AiConfig } from '../ai.config';
import { AiTokenUsage } from '../interfaces/ai-provider.interface';

export function estimateAiCost(
  usage: AiTokenUsage,
  config: AiConfig,
): number {
  const inputCost = (usage.inputTokens / 1000) * config.inputCostPer1kTokens;
  const outputCost = (usage.outputTokens / 1000) * config.outputCostPer1kTokens;

  return Number((inputCost + outputCost).toFixed(6));
}
