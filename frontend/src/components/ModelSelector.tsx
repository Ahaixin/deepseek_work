import type { ModelKey } from '../types'
import { MODELS } from '../types'

export interface ModelSelectorProps {
  model: ModelKey
  thinking: boolean
  search: boolean
  onChange: (patch: { model?: ModelKey; thinking?: boolean; search?: boolean }) => void
}

/** Flash/pro switch + deep-thinking / web-search toggles, honoring each model's capability matrix. */
export default function ModelSelector({ model, thinking, search, onChange }: ModelSelectorProps) {
  const capabilities = MODELS[model].capabilities
  const thinkingSupported = capabilities.supports_thinking

  return (
    <div className="model-selector">
      <div className="model-buttons">
        {(Object.keys(MODELS) as ModelKey[]).map((key) => (
          <button
            key={key}
            type="button"
            className={model === key ? 'active' : ''}
            onClick={() => onChange({ model: key })}
          >
            {MODELS[key].label}
          </button>
        ))}
      </div>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={thinking && thinkingSupported}
          disabled={!thinkingSupported}
          onChange={(e) => onChange({ thinking: e.target.checked })}
        />
        深度思考
      </label>
      {!thinkingSupported && <span className="capability-hint">Flash 模型不支持深度思考</span>}
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={search}
          onChange={(e) => onChange({ search: e.target.checked })}
        />
        联网搜索
      </label>
    </div>
  )
}
