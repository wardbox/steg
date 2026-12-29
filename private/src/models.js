// The three small models, all run on this computer: one to search by meaning, one to rank, one to read.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  AutoModel,
  AutoModelForSequenceClassification,
  AutoTokenizer,
  env,
} from '@huggingface/transformers'
import { getLlama } from 'node-llama-cpp'
import { MODEL_FILES, READER } from './model-files.js'

// Nothing is ever fetched while the journal is running. Only `npm run setup` uses the network.
env.allowRemoteModels = false
env.useBrowserCache = false

const QUERY = 'Represent this sentence for searching relevant passages: '

export async function loadModels(dir) {
  if (MODEL_FILES.some(({ path }) => !existsSync(join(dir, path))))
    throw new Error(
      'The journal’s models aren’t here yet. Run “npm run setup” once, then start again.',
    )
  env.localModelPath = dir
  const [embedTokens, embedModel, rankTokens, rankModel, reader] =
    await Promise.all([
      AutoTokenizer.from_pretrained('embed'),
      AutoModel.from_pretrained('embed', { dtype: 'q8' }),
      AutoTokenizer.from_pretrained('rank'),
      AutoModelForSequenceClassification.from_pretrained('rank', {
        dtype: 'fp32',
      }),
      loadReader(join(dir, READER)),
    ])

  async function embed(texts, isQuestion = false) {
    const input = embedTokens(
      isQuestion ? texts.map(text => QUERY + text) : texts,
      {
        padding: true,
        truncation: true,
        max_length: 320,
      },
    )
    const { last_hidden_state: hidden } = await embedModel(input)
    const [count, length, size] = hidden.dims
    return Array.from({ length: count }, (_, i) => {
      const vector = Float32Array.from(
        hidden.data.subarray(i * length * size, i * length * size + size),
      )
      const norm = Math.hypot(...vector)
      return vector.map(value => value / norm)
    })
  }

  /** How well each text answers the question; higher is better. */
  async function rank(question, texts) {
    const scores = new Array(texts.length)
    // Similar lengths go together so little time is spent on padding.
    const order = texts
      .map((_, i) => i)
      .sort((a, b) => texts[a].length - texts[b].length)
    for (let i = 0; i < order.length; i += 8) {
      const batch = order.slice(i, i + 8)
      const input = rankTokens(
        batch.map(() => question),
        {
          text_pair: batch.map(j => texts[j]),
          padding: true,
          truncation: true,
          max_length: 420,
        },
      )
      const { logits } = await rankModel(input)
      batch.forEach((j, k) => (scores[j] = logits.data[k]))
    }
    return scores
  }

  return { embed, rank, read: reader }
}

async function loadReader(modelPath) {
  const llama = await getLlama({ build: 'never', logLevel: 'error' })
  const model = await llama.loadModel({ modelPath })
  const context = await model.createContext({
    contextSize: 8192,
    batchSize: 512,
  })
  const sequence = context.getSequence()

  /** Reads a prompt and writes the reply, a few letters at a time. */
  return async function* read(
    { instructions, request },
    { maxTokens, signal },
  ) {
    const prompt =
      `<|im_start|>system\n${instructions}<|im_end|>\n<|im_start|>user\n${request.replaceAll('<|', '< |')}<|im_end|>\n` +
      '<|im_start|>assistant\n<think>\n\n</think>\n\n'
    const tokens = model.tokenize(prompt, true)
    // The instructions at the start are the same each time, so they are only read once.
    const seen = sequence.contextTokens
    let same = 0
    while (
      same < seen.length &&
      same < tokens.length - 1 &&
      seen[same] === tokens[same]
    )
      same++
    if (same < seen.length)
      await sequence.eraseContextTokenRanges([
        { start: same, end: seen.length },
      ])
    const written = []
    let shown = ''
    for await (const token of sequence.evaluate(
      tokens.slice(sequence.nextTokenIndex),
      { temperature: 0 },
    )) {
      if (signal?.aborted || model.isEogToken(token)) return
      written.push(token)
      const text = model.detokenize(written)
      // A letter can be split across tokens; wait until it is whole.
      if (!text.endsWith('\uFFFD')) {
        yield text.slice(shown.length)
        shown = text
      }
      if (written.length >= maxTokens) return
    }
  }
}
