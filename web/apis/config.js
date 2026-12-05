import { readJsonBody, sendJson } from './common.js'
import inputsMetadata from '../../lib/constants/inputs.js'

const parseConfigValue = (value) => {
    if (typeof value !== 'string') return value
    const trimmed = value.trim()
    if (trimmed.toLowerCase() === 'true') return true
    if (trimmed.toLowerCase() === 'false') return false
    if (!Number.isNaN(Number(trimmed)) && trimmed !== '') return Number(trimmed)
    return trimmed
}

const flattenConfig = (value, parentKey = '', result = {}) => {
    for (const [key, item] of Object.entries(value || {})) {
        const fullKey = parentKey ? `${parentKey}.${key}` : key
        if (item && typeof item === 'object' && !Array.isArray(item)) {
            flattenConfig(item, fullKey, result)
        } else {
            result[fullKey] = item
        }
    }
    return result
}

const formatConfigValue = (value) => {
    if (value === null || value === undefined) return '[NULL]'
    if (value === '******') return '[REDACTED]'
    if (Array.isArray(value)) return `[Array(${value.length})]`
    if (typeof value === 'string') return `"${value}"`
    if (typeof value === 'boolean' || typeof value === 'number') return String(value)
    return '[Object]'
}

const formatConfigOutput = (config) => Object.entries(flattenConfig(config))
    .map(([key, value]) => `${key}: ${formatConfigValue(value)}`)
    .join('\n')

export const handleConfigApi = ({ req, res, settings, logger }) => {
    if (req.url && req.url === '/api/config-metadata' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, data: inputsMetadata })
        return true
    }

    if (!(req.url && req.url.startsWith('/api/config'))) {
        return false
    }
    try {
        settings.reload?.()
    } catch (error) {
        logger('handlers.serve').error(error)
        sendJson(res, 500, { ok: false, error: 'Unable to refresh configuration from disk.' })
        return true
    }

    if (req.method === 'GET') {
        const data = settings.get(null, { decrypt: false }) || {}
        sendJson(res, 200, {
            ok: true,
            command: 'oa config',
            output: formatConfigOutput(data),
            error: '',
            code: 0,
            data
        })
        return true
    }

    if (req.method === 'DELETE') {
        readJsonBody(req)
            .then((payload) => {
                const key = String(payload.key || '').trim()
                const parts = key.split('.')
                const forbiddenParts = new Set(['__proto__', 'prototype', 'constructor'])
                if (!key || parts.some((part) => !part || forbiddenParts.has(part))) {
                    sendJson(res, 400, { ok: false, error: 'A valid configuration key is required.' })
                    return
                }

                settings.remove(key)
                settings.remove(key, { default: true })
                sendJson(res, 200, {
                    ok: true,
                    key,
                    data: settings.get(null, { decrypt: false }) || {}
                })
            })
            .catch((error) => {
                logger('handlers.serve').error(error)
                sendJson(res, 400, { ok: false, error: 'Invalid request body.' })
            })
        return true
    }

    if (req.method === 'POST') {
        readJsonBody(req)
            .then(async (payload) => {
                const key = String(payload.key || '').trim()
                if (!key) {
                    sendJson(res, 400, { ok: false, error: 'Config key is required.' })
                    return
                }

                settings.set(key, parseConfigValue(payload.value), { encrypt: Boolean(payload.encrypt) })
                const currentValue = settings.get(key, { decrypt: false })

                sendJson(res, 200, {
                    ok: true,
                    key,
                    value: currentValue,
                    command: `oa config ${key}`,
                    output: `${key}: ${formatConfigValue(currentValue)}`,
                    error: '',
                    code: 0,
                    data: settings.get(null, { decrypt: false }) || {}
                })
            })
            .catch((error) => {
                logger('handlers.serve').error(error)
                sendJson(res, 400, { ok: false, error: 'Invalid request body.' })
            })
        return true
    }

    return false
}
