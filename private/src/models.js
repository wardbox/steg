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

export async function loadModels(dir, readerPath = join(dir, READER)) {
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
      loadReader(readerPath),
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

/** How each family of model expects a conversation to be laid out, with no hidden thinking. */
const LAYOUTS = {
  qwen35: (instructions, request) =>
    `<|im_start|>system\n${instructions}<|im_end|>\n<|im_start|>user\n${request}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`,
  lfm3: (instructions, request) =>
    `<|im_start|>system\n${instructions}<|im_end|>\n<|im_start|>user\n${request}<|im_end|>\n<|im_start|>assistant\n<think></think>`,
  spark2_5: (instructions, request) =>
    `<｜start▁of▁sentence｜><|System|>${instructions}<｜end▁of▁sentence｜><｜start▁of▁sentence｜><|User|>${request}<｜end▁of▁sentence｜><｜start▁of▁sentence｜><|Bot|></think>`,
  gemma4: (instructions, request) =>
    `<|turn>system\n${instructions}<turn|>\n<|turn>user\n${request}<turn|>\n<|turn>model\n`,
}

/** Small models sometimes write one note over and over. */
export function isLooping(notes) {
  if (!notes.endsWith('\n')) return false
  const lines = notes
    .trimEnd()
    .split('\n')
    .map(line => line.replace(/^\W*(?:\d+[.)]\s+)?/, ''))
  return lines.length > 3 && lines.filter(l => l === lines.at(-1)).length > 2
}

export async function loadReader(modelPath) {
  const llama = await getLlama({ build: 'never', logLevel: 'error' })
  const model = await llama.loadModel({ modelPath })
  const context = await model.createContext({
    contextSize: 8192,
    batchSize: 512,
  })
  const sequence = context.getSequence()
  const layout = LAYOUTS[model.fileInfo.metadata.general.architecture]
  const start = model.tokens.bos != null && model.tokens.shouldPrependBosToken

  /** Reads a page and writes the reply, a few letters at a time. */
  return async function* read(
    { instructions, request },
    {
      maxNotes,
      maxTokens,
      workOut,
      finishSum = () => '',
      stop = () => false,
      signal,
    },
  ) {
    // Nothing written in an entry can pass for the layout itself.
    const safe = request
      .replace(/<(?=[|｜])/g, '< ')
      .replace(/(?<=[|｜])>/g, ' >')
    const prompt = model.tokenize(layout(instructions, safe), true)
    const tokens = start ? [model.tokens.bos, ...prompt] : prompt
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

    const reply = []
    let shown = ''
    const next = () => {
      const text = model.detokenize(reply)
      // A letter can be split across tokens; wait until it is whole.
      if (text.endsWith('\uFFFD')) return ''
      const added = text.slice(shown.length)
      shown = text
      return added
    }
    let input = tokens.slice(sequence.nextTokenIndex)
    let answering = false
    while (input) {
      let nudge = null
      for await (const token of sequence.evaluate(input, { temperature: 0 })) {
        if (signal?.aborted) return
        const ended = model.isEogToken(token)
        if (!ended) {
          reply.push(token)
          yield next()
        }
        if (!answering) {
          const begun = /^\W*Answer:/im.test(shown)
          // Notes that run on, or stop short, are cut off with a request for the answer.
          if (!begun && !ended && !isLooping(shown) && reply.length < maxNotes)
            continue
          answering = true
          const sums = workOut(shown)
          if (begun && !sums) continue
          nudge = model.tokenize(
            `${begun ? ' ' : '\n\n'}${sums && `${sums}\n`}Answer:`,
          )
          reply.push(...nudge)
          yield next()
          input = ended ? nudge : [token, ...nudge]
          break
        }
        if (ended || reply.length >= maxTokens) return
        if (stop(shown)) return
        // The model writes a sum as far as "=", and the result is filled in for it.
        const result = shown.endsWith('=') && finishSum(shown)
        if (!result) continue
        nudge = model.tokenize(` ${result}`)
        reply.push(...nudge)
        yield next()
        input = [token, ...nudge]
        break
      }
      if (!nudge) return
    }
  }
}
