// Every file the journal needs, pinned to the exact version it was tested with.
export const READER = 'read.gguf'

export const MODEL_FILES = [
  {
    path: 'embed/config.json',
    url: 'https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3/config.json',
    bytes: 683,
    sha256: 'fa73f90bf92c8cace1fbcb709626306f2bdbc9ea3e5b5f94b440df9b6aa56350',
  },
  {
    path: 'embed/tokenizer.json',
    url: 'https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3/tokenizer.json',
    bytes: 711396,
    sha256: 'd241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66',
  },
  {
    path: 'embed/tokenizer_config.json',
    url: 'https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3/tokenizer_config.json',
    bytes: 366,
    sha256: '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
  },
  {
    path: 'embed/onnx/model_quantized.onnx',
    url: 'https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3/onnx/model_quantized.onnx',
    bytes: 34014426,
    sha256: '6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4',
  },
  {
    path: 'rank/config.json',
    url: 'https://huggingface.co/hindsight-ai/hs-rerank-1/resolve/6bc7caf42bfcd5873ed76309cd0785cb1f550f51/config.json',
    bytes: 1748,
    sha256: 'e251098b9dd6498b2086bb1c21934a755cb41459001b80ffc19b9a6d9c030747',
  },
  {
    path: 'rank/tokenizer.json',
    url: 'https://huggingface.co/hindsight-ai/hs-rerank-1/resolve/6bc7caf42bfcd5873ed76309cd0785cb1f550f51/tokenizer.json',
    bytes: 34363188,
    sha256: '609d8f4c067cd3950f88594c5a802616cea245823836ef5848ee4fc40aab5b6f',
  },
  {
    path: 'rank/tokenizer_config.json',
    url: 'https://huggingface.co/hindsight-ai/hs-rerank-1/resolve/6bc7caf42bfcd5873ed76309cd0785cb1f550f51/tokenizer_config.json',
    bytes: 524,
    sha256: '57a9e0f1129870478cb711c8a0b3734f04a1b8467d54ffe71563c2a1c7cd4589',
  },
  {
    path: 'rank/onnx/model.onnx',
    url: 'https://huggingface.co/hindsight-ai/hs-rerank-1/resolve/6bc7caf42bfcd5873ed76309cd0785cb1f550f51/onnx/model.onnx',
    bytes: 160582339,
    sha256: 'c866580692c6bf274b11ca622db4329f4cbfd6f08f96af964badc31d748ef243',
  },
  {
    path: 'read.gguf',
    url: 'https://huggingface.co/XHToken/Spark-X2.6-4B-GGUF/resolve/0a9d1b456a1d36262a7f2bf2196ca9458ce5b314/Spark-X2.6-4B-Q4_K_M.gguf',
    bytes: 3543441312,
    sha256: '91cb2811aebb47ac916aa619d27d4cdd7f4143106b7917accb8ead4cd7f5cbd9',
  },
]
