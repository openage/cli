import { getCopilotStatus, runCopilotTurn } from '../../lib/services/copilot.js'
import { readJsonBody, sendJson } from './common.js'

const isLoopbackAddress = (address = '') => {
    const normalized = address.toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '')
    return normalized === 'localhost' || normalized === '::1' || normalized === '127.0.0.1' || normalized.startsWith('127.')
}

const isLocalRequest = (req) => {
    const host = req.headers?.host
    if (typeof host !== 'string') return false
    let requestUrl
    try {
        requestUrl = new URL(`http://${host}`)
    } catch {
        return false
    }
    if (!isLoopbackAddress(requestUrl.hostname)) return false
    const source = req.headers?.origin || req.headers?.referer
    if (source) {
        try {
            const sourceUrl = new URL(source)
            if (sourceUrl.host.toLowerCase() !== requestUrl.host.toLowerCase()
                || !isLoopbackAddress(sourceUrl.hostname)) return false
            return true
        } catch {
            return false
        }
    }
    return isLoopbackAddress(req.socket?.remoteAddress)
}

const summarizeActions = (actions = []) => actions.map((action) => {
    const result = action.result
    const failed = result?.error || result?.ok === false || result?.code !== undefined && result.code !== 0
    const args = typeof action.arguments?.path === 'string' ? { path: action.arguments.path } : {}
    return {
        tool: action.tool,
        arguments: args,
        result: { ok: !failed }
    }
})

export const handleCopilotApi = ({ req, res, statusProvider = getCopilotStatus, turnRunner = runCopilotTurn }) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname
    if (!['/api/copilot/status', '/api/copilot/chat'].includes(pathname)) return false

    if (!isLocalRequest(req)) {
        sendJson(res, 403, { ok: false, error: 'Copilot is available only to local workspace requests.' })
        return true
    }

    if (pathname === '/api/copilot/status' && req.method === 'GET') {
        try {
            sendJson(res, 200, { ok: true, ...statusProvider() })
        } catch (error) {
            sendJson(res, 500, { ok: false, error: error.message || 'Unable to load Copilot settings.' })
        }
        return true
    }
    if (pathname !== '/api/copilot/chat' || req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Unsupported Copilot API method.' })
        return true
    }

    readJsonBody(req, 8000000)
        .then(async (payload) => {
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
                sendJson(res, 400, { ok: false, error: 'Request must be a JSON object.' })
                return
            }
            try {
                const result = await turnRunner({
                    message: payload.message,
                    messages: payload.messages
                })
                sendJson(res, 200, {
                    ok: true,
                    reply: result.reply,
                    model: result.model,
                    actions: summarizeActions(result.actions)
                })
            } catch (error) {
                sendJson(res, 502, { ok: false, error: error.message || 'Copilot request failed.' })
            }
        })
        .catch(() => sendJson(res, 400, { ok: false, error: 'Request must contain valid JSON.' }))
    return true
}
