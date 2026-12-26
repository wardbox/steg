import Anthropic from '@anthropic-ai/sdk'
import { HttpError } from 'wasp/server'
import {
  ANSWER_SCHEMA,
  checkAnswer,
  describeEntry,
  INSTRUCTIONS,
  type GoalChange,
  type ReaderInput,
} from './instructions'

const NOT_READ = "Your entry is saved, but Claude couldn't read it. Try again."

/** Asks Claude which goals an entry made progress on. */
export async function readEntry(input: ReaderInput): Promise<GoalChange[]> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new HttpError(
      503,
      'Your entry is saved. Reading entries is not set up on this server.',
    )
  }

  try {
    const client = new Anthropic({ timeout: 30_000, maxRetries: 1 })
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-6',
      max_tokens: 8000,
      // If a safety filter declines an entry, another Claude model reads it.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: ANSWER_SCHEMA },
      },
      system: [
        {
          type: 'text',
          text: INSTRUCTIONS,
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [{ role: 'user', content: describeEntry(input) }],
    })
    if (response.stop_reason !== 'end_turn') {
      throw new Error(`Claude stopped early: ${response.stop_reason}`)
    }
    const text = response.content.filter(block => block.type === 'text').pop()
    return checkAnswer(JSON.parse(text?.text ?? ''), input)
  } catch (error) {
    // JSON errors quote the text they failed on, so keep those out of the log.
    const reason =
      error instanceof SyntaxError ? 'the answer was not JSON' : error
    console.error('Could not read a journal entry:', reason)
    throw new HttpError(502, NOT_READ)
  }
}
