/** Shared recognition and cleanup contract for the stock and recovery paths. */
export const DECODE_LANGUAGES = Object.freeze(['ru', 'en', 'uk'])
export const LANGUAGE_HINTS = Object.freeze(['auto', 'auto-uk', ...DECODE_LANGUAGES])

export function effectiveLanguage(requested) {
  return LANGUAGE_HINTS.includes(requested) ? requested : 'auto'
}

/** Translate UI aliases to native model language lists, never protocol text. */
export function modelLanguages(hint, config) {
  const language = effectiveLanguage(hint)
  if (language === 'auto') return config.autoLanguages.join(',')
  if (language === 'auto-uk') return [...new Set([...config.autoLanguages, 'uk'])].join(',')
  return language
}

const FLASH = Object.freeze({ provider: 'deepseek-account', model: 'deepseek-flash' })

export function explicitPolishPair(provider, model) {
  const isId = value => typeof value === 'string' && value !== 'auto' && value.trim() === value && value !== ''
  return isId(provider) && isId(model) ? { provider, model } : undefined
}

/** Never combine a saved half-pair with a configured or agent model. */
export function polishModel(config, settings = {}) {
  return explicitPolishPair(settings.polishProvider, settings.polishModel)
    ?? explicitPolishPair(config.polishProvider, config.polishModel)
    ?? FLASH
}

export class SpeechError extends Error {
  constructor(code, message, status) {
    super(message)
    this.code = code
    this.status = status
  }
}
