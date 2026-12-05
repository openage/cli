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

export const handleConfigApi = ({ req, res, configFolder, executeCliCommand, settings, logger }) => {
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
        executeCliCommand('oa config', configFolder)
            .then((commandResult) => {
                sendJson(res, 200, {
                    ok: true,
                    command: 'oa config',
                    output: commandResult.stdout || '',
                    error: commandResult.stderr || '',
                    code: commandResult.code,
                    data: settings.get(null, { decrypt: false }) || {}
                })
            })
            .catch((error) => {
                logger('handlers.serve').error(error)
                sendJson(res, 500, { ok: false, error: 'Unable to load config.' })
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
                const commandResult = await executeCliCommand(`oa config ${key}`, configFolder)

                sendJson(res, 200, {
                    ok: true,
                    key,
                    value: currentValue,
                    command: `oa config ${key}`,
                    output: commandResult.stdout || '',
                    error: commandResult.stderr || '',
                    code: commandResult.code,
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
