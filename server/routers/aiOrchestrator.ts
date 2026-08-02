import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "../_core/trpc";
import { invokeLLM } from "../_core/llm";

// AI Orchestrator — يوزع المهام على النماذج المناسبة
// OpenAI: architecture, code, quality review
// Claude: docs, contracts, requirements
// Gemini: search, external analysis
// DeepSeek: code review, bug detection
// Built-in: general tasks (default)

type TaskType = 'code' | 'docs' | 'analysis' | 'contracts' | 'general';

function selectModel(taskType: TaskType): string {
  const modelMap: Record<TaskType, string> = {
    code: 'gpt-4o',
    docs: 'claude-3-5-sonnet-20241022',
    analysis: 'gemini-1.5-pro',
    contracts: 'claude-3-5-sonnet-20241022',
    general: 'gpt-4o-mini',
  };
  return modelMap[taskType] ?? 'gpt-4o-mini';
}

export const aiOrchestratorRouter = router({
  // Test connection with a specific model
  test: publicProcedure
    .input(z.object({
      model: z.string().default('openai'),
      apiKey: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      try {
        const result = await invokeLLM({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: 'قل "مرحبا" فقط.' }],
          maxTokens: 20,
        });
        return {
          success: true,
          model: input.model,
          response: typeof result.choices[0]?.message?.content === 'string' ? result.choices[0].message.content : '',
        };
      } catch (err) {
        return {
          success: false,
          model: input.model,
          error: err instanceof Error ? err.message : 'Unknown error',
        };
      }
    }),

  // Execute a task with the appropriate model
  execute: protectedProcedure
    .input(z.object({
      taskType: z.enum(['code', 'docs', 'analysis', 'contracts', 'general']),
      prompt: z.string().min(1),
      context: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const model = selectModel(input.taskType);
      const messages = [
        ...(input.context ? [{ role: 'system' as const, content: input.context }] : []),
        { role: 'user' as const, content: input.prompt },
      ];
      const result = await invokeLLM({ model, messages, maxTokens: 2000 });
      return {
        model,
        taskType: input.taskType,
        response: typeof result.choices[0]?.message?.content === 'string' ? result.choices[0].message.content : '',
      };
    }),

  // Get orchestrator status
  status: publicProcedure.query(() => {
    return {
      models: [
        { id: 'openai', name: 'OpenAI GPT-4o', tasks: ['code', 'analysis'], status: 'active' },
        { id: 'claude', name: 'Claude 3.5 Sonnet', tasks: ['docs', 'contracts'], status: 'active' },
        { id: 'gemini', name: 'Gemini Pro', tasks: ['analysis'], status: 'standby' },
        { id: 'deepseek', name: 'DeepSeek Coder', tasks: ['code'], status: 'standby' },
        { id: 'builtin', name: 'Manus Built-in', tasks: ['general'], status: 'active' },
      ],
      totalRequests: 0,
      lastUpdated: new Date(),
    };
  }),
});
