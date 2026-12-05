import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
    executeCopilotTool,
    getCopilotMode,
    getCopilotScriptPullTargets,
    getCopilotStatus,
    normalizeCopilotImages,
    resolveCopilotDataFile,
    runCopilotTurn,
    setCopilotMode
} from '../../lib/services/copilot.js'
import { settings as defaultSettings } from '../../lib/helpers/data.js'
import { readJsonBody, sendJson } from './common.js'

const MAX_UNDO_FILE_BYTES = 1000000
const MAX_UNDO_STORE_BYTES = 10000000
const MAX_UNDO_RECORDS = 50
const UNDO_RECORD_TTL_MS = 30 * 60 * 1000
const copilotUndoStore = { records: new Map(), bytes: 0 }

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

const confirmationTools = new Set(['set_config', 'save_json_file', 'pull_resource', 'push_resource', 'run_script', 'run_test', 'git_commit_file'])
const hashContent = (content) => crypto.createHash('sha256').update(content).digest('hex')
const hashFile = (filePath) => {
    const hash = crypto.createHash('sha256')
    const descriptor = fs.openSync(filePath, 'r')
    const buffer = Buffer.allocUnsafe(65536)
    let position = 0
    try {
        while (true) {
            const bytesRead = fs.readSync(descriptor, buffer, 0, buffer.length, position)
            if (!bytesRead) break
            hash.update(buffer.subarray(0, bytesRead))
            position += bytesRead
        }
    } finally {
        fs.closeSync(descriptor)
    }
    return hash.digest('hex')
}
const removeUndoRecord = (store, id) => {
    const record = store.records.get(id)
    if (!record) return
    store.records.delete(id)
    store.bytes = Math.max(0, store.bytes - record.size)
}
const pruneUndoRecords = (store, now = Date.now()) => {
    for (const [id, record] of store.records) {
        if (now - record.createdAt > UNDO_RECORD_TTL_MS) removeUndoRecord(store, id)
    }
}
const addUndoRecord = (store, { path, content, afterHash }) => {
    const size = Buffer.byteLength(content, 'utf8')
    if (size > MAX_UNDO_FILE_BYTES || size > MAX_UNDO_STORE_BYTES) {
        throw new Error('The original file is too large to keep an undo snapshot.')
    }
    pruneUndoRecords(store)
    while (store.records.size >= MAX_UNDO_RECORDS || store.bytes + size > MAX_UNDO_STORE_BYTES) {
        const oldestId = store.records.keys().next().value
        if (!oldestId) break
        removeUndoRecord(store, oldestId)
    }
    const id = crypto.randomUUID()
    store.records.set(id, { path, content, afterHash, size, createdAt: Date.now() })
    store.bytes += size
    return { id, path }
}
const getUndoTargetPaths = (tool, args, getScriptPullTargets) => {
    if (tool === 'save_json_file' || tool === 'pull_resource') return [args?.path].filter((value) => typeof value === 'string')
    if (tool === 'run_script') return getScriptPullTargets(args?.path)
    return []
}
const createTrackedToolExecutor = ({ toolExecutor, resolveDataFile, getScriptPullTargets, undoStore, undoMetadataByArguments }) => async (tool, args, settings) => {
    const targetPaths = [...new Set(getUndoTargetPaths(tool, args, getScriptPullTargets))]
    const snapshots = targetPaths.map((filePath) => {
        const absolute = resolveDataFile(filePath)
        const size = fs.statSync(absolute).size
        if (size > MAX_UNDO_FILE_BYTES) throw new Error(`Copilot did not change ${filePath}: it is too large to snapshot safely for undo.`)
        const content = fs.readFileSync(absolute, 'utf8')
        return { path: filePath, content, beforeHash: hashContent(content) }
    })
    const totalBytes = snapshots.reduce((total, snapshot) => total + Buffer.byteLength(snapshot.content, 'utf8'), 0)
    if (totalBytes > MAX_UNDO_STORE_BYTES) {
        throw new Error('Copilot did not change these files: their combined size exceeds the safe undo snapshot limit.')
    }

    try {
        return await toolExecutor(tool, args, settings)
    } finally {
        if (snapshots.length && args && typeof args === 'object') {
            try {
                const undoItems = []
                for (const snapshot of snapshots) {
                    const absolute = resolveDataFile(snapshot.path)
                    const afterHash = hashFile(absolute)
                    if (afterHash === snapshot.beforeHash) continue
                    undoItems.push(addUndoRecord(undoStore, {
                        path: snapshot.path,
                        content: snapshot.content,
                        afterHash
                    }))
                }
                if (undoItems.length) undoMetadataByArguments.set(args, { items: undoItems })
            } catch (error) {
                undoMetadataByArguments.set(args, { error: `Undo could not be recorded: ${error.message}` })
            }
        }
    }
}
const summarizeActions = (actions = [], undoMetadataByArguments = new WeakMap()) => actions.map((action) => {
    const result = action.result
    const failed = result?.error || result?.ok === false || result?.code !== undefined && result.code !== 0
    const args = typeof action.arguments?.path === 'string' ? { path: action.arguments.path } : {}
    const undoMetadata = undoMetadataByArguments.get(action.arguments)
    return {
        tool: action.tool,
        requiresConfirmation: confirmationTools.has(action.tool),
        arguments: args,
        result: { ok: !failed },
        ...(undoMetadata?.items?.length ? { undoItems: undoMetadata.items } : {}),
        ...(undoMetadata?.error ? { undoError: undoMetadata.error } : {})
    }
})

export const handleCopilotApi = ({
    req,
    res,
    statusProvider = getCopilotStatus,
    turnRunner = runCopilotTurn,
    settings = defaultSettings,
    toolExecutor = executeCopilotTool,
    resolveDataFile = resolveCopilotDataFile,
    getScriptPullTargets = getCopilotScriptPullTargets,
    undoStore = copilotUndoStore,
    chatDirectory = path.resolve(process.env.OA_CWD || process.cwd(), '.ai', 'chats')
}) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname
    if (!['/api/copilot/status', '/api/copilot/chat', '/api/copilot/chats', '/api/copilot/mode', '/api/copilot/undo'].includes(pathname)) return false

    if (!isLocalRequest(req)) {
        sendJson(res, 403, { ok: false, error: 'Copilot is available only to local workspace requests.' })
        return true
    }

    if (pathname === '/api/copilot/undo') {
        if (req.method !== 'POST') {
            sendJson(res, 405, { ok: false, error: 'Unsupported Copilot undo method.' })
            return true
        }
        readJsonBody(req)
            .then((payload) => {
                const id = typeof payload?.id === 'string' ? payload.id : ''
                if (!id || id.length > 100) {
                    sendJson(res, 400, { ok: false, error: 'A valid undo action is required.' })
                    return
                }
                pruneUndoRecords(undoStore)
                const record = undoStore.records.get(id)
                if (!record) {
                    sendJson(res, 404, { ok: false, error: 'This undo action is no longer available.' })
                    return
                }
                try {
                    const absolute = resolveDataFile(record.path)
                    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
                        removeUndoRecord(undoStore, id)
                        sendJson(res, 409, { ok: false, error: 'The file is no longer available; undo was not applied.' })
                        return
                    }
                    if (hashFile(absolute) !== record.afterHash) {
                        removeUndoRecord(undoStore, id)
                        sendJson(res, 409, { ok: false, error: 'The file changed after Copilot updated it; undo was not applied.' })
                        return
                    }
                    fs.writeFileSync(absolute, record.content, 'utf8')
                    removeUndoRecord(undoStore, id)
                    sendJson(res, 200, { ok: true, path: record.path, message: "Copilot's file change was undone." })
                } catch (error) {
                    removeUndoRecord(undoStore, id)
                    sendJson(res, 409, { ok: false, error: `Undo could not be applied: ${error.message}` })
                }
            })
            .catch(() => sendJson(res, 400, { ok: false, error: 'Invalid Copilot undo request.' }))
        return true
    }

    if (pathname === '/api/copilot/chats') {
        if (req.method === 'GET') {
            try {
                const indexPath = path.join(chatDirectory, 'index.json')
                if (!fs.existsSync(indexPath)) {
                    sendJson(res, 200, { ok: true, activeId: '', chats: [] })
                    return true
                }
                const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
                const chats = (Array.isArray(index.chats) ? index.chats : []).flatMap(({ id } = {}) => {
                    if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) return []
                    const chatPath = path.join(chatDirectory, `${id}.json`)
                    if (!fs.existsSync(chatPath)) return []
                    try { return [JSON.parse(fs.readFileSync(chatPath, 'utf8'))] } catch { return [] }
                })
                sendJson(res, 200, { ok: true, activeId: typeof index.activeId === 'string' ? index.activeId : '', chats })
            } catch (error) {
                sendJson(res, 500, { ok: false, error: `Chat history could not be loaded: ${error.message}` })
            }
            return true
        }
        if (req.method !== 'PUT') {
            sendJson(res, 405, { ok: false, error: 'Unsupported Copilot chat history method.' })
            return true
        }
        readJsonBody(req, 12000000).then((payload) => {
            if (!payload || !Array.isArray(payload.chats) || payload.chats.length > 500) {
                sendJson(res, 400, { ok: false, error: 'Chat history must contain no more than 500 chats.' })
                return
            }
            const chats = payload.chats.filter((chat) => chat && typeof chat.id === 'string' && /^[\w-]{1,100}$/.test(chat.id)
                && Array.isArray(chat.messages)).map((chat) => ({
                id: chat.id,
                title: String(chat.title || 'New chat').slice(0, 100),
                createdAt: String(chat.createdAt || new Date().toISOString()),
                updatedAt: String(chat.updatedAt || new Date().toISOString()),
                tokenUsage: chat.tokenUsage && typeof chat.tokenUsage === 'object' ? chat.tokenUsage : { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
                fileContext: chat.fileContext || null,
                fileContextDismissedPath: typeof chat.fileContextDismissedPath === 'string' ? chat.fileContextDismissedPath.slice(0, 1000) : '',
                messages: chat.messages.slice(-200)
            }))
            try {
                fs.mkdirSync(chatDirectory, { recursive: true })
                for (const chat of chats) {
                    const target = path.join(chatDirectory, `${chat.id}.json`)
                    const temporary = `${target}.${crypto.randomUUID()}.tmp`
                    fs.writeFileSync(temporary, JSON.stringify(chat, null, 2), 'utf8')
                    fs.renameSync(temporary, target)
                }
                const keep = new Set(chats.map((chat) => `${chat.id}.json`))
                for (const entry of fs.readdirSync(chatDirectory, { withFileTypes: true })) {
                    if (entry.isFile() && entry.name.endsWith('.json') && entry.name !== 'index.json' && !keep.has(entry.name)) {
                        fs.unlinkSync(path.join(chatDirectory, entry.name))
                    }
                }
                const activeId = chats.some((chat) => chat.id === payload.activeId) ? payload.activeId : chats[0]?.id || ''
                const indexPath = path.join(chatDirectory, 'index.json')
                const indexTemporary = `${indexPath}.${crypto.randomUUID()}.tmp`
                fs.writeFileSync(indexTemporary, JSON.stringify({ version: 1, activeId, chats: chats.map(({ id, title, createdAt, updatedAt, tokenUsage }) => ({ id, title, createdAt, updatedAt, tokenUsage })) }, null, 2), 'utf8')
                fs.renameSync(indexTemporary, indexPath)
                sendJson(res, 200, { ok: true, activeId, count: chats.length })
            } catch (error) {
                sendJson(res, 500, { ok: false, error: `Chat history could not be saved: ${error.message}` })
            }
        }).catch(() => sendJson(res, 400, { ok: false, error: 'Invalid Copilot chat history request.' }))
        return true
    }

    if (pathname === '/api/copilot/mode') {
        if (req.method === 'GET') {
            try {
                settings.reload?.()
                sendJson(res, 200, { ok: true, mode: getCopilotMode(settings) })
            } catch (error) {
                sendJson(res, 500, { ok: false, error: error.message || 'Unable to load Copilot mode.' })
            }
            return true
        }
        if (req.method !== 'POST') {
            sendJson(res, 405, { ok: false, error: 'Unsupported Copilot mode method.' })
            return true
        }
        readJsonBody(req)
            .then((payload) => {
                if (!payload || !['plan', 'execute'].includes(payload.mode)) {
                    sendJson(res, 400, { ok: false, error: 'Copilot mode must be "plan" or "execute".' })
                    return
                }
                try {
                    settings.reload?.()
                    const mode = setCopilotMode(payload.mode, settings)
                    sendJson(res, 200, { ok: true, mode })
                } catch (error) {
                    sendJson(res, 500, { ok: false, error: error.message || 'Unable to save Copilot mode.' })
                }
            })
            .catch(() => sendJson(res, 400, { ok: false, error: 'Invalid Copilot mode request.' }))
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
                const requestController = new AbortController()
                const abortRequest = () => requestController.abort()
                req.once('aborted', abortRequest)
                res.once('close', () => {
                    if (!res.writableEnded) abortRequest()
                })
                const mode = payload.mode === undefined ? 'plan' : payload.mode
                if (!['plan', 'execute'].includes(mode)) {
                    sendJson(res, 400, { ok: false, error: 'Copilot mode must be "plan" or "execute".' })
                    return
                }
                let images
                try {
                    images = normalizeCopilotImages(payload.images)
                } catch (error) {
                    sendJson(res, 400, { ok: false, error: error.message || 'Screenshot attachments were invalid.' })
                    return
                }
                const undoMetadataByArguments = new WeakMap()
                const streaming = payload.stream === true
                const sendEvent = (event, data) => {
                    if (!streaming || res.writableEnded || res.destroyed) return
                    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
                }
                if (streaming) {
                    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
                    res.flushHeaders?.()
                }
                const trackedToolExecutor = createTrackedToolExecutor({
                    toolExecutor,
                    resolveDataFile,
                    getScriptPullTargets,
                    undoStore,
                    undoMetadataByArguments
                })
                const result = await turnRunner({
                    message: payload.message,
                    messages: payload.messages,
                    images,
                    mode,
                    confirmWrites: payload.confirmWrites === true,
                    toolExecutor: trackedToolExecutor,
                    signal: requestController.signal,
                    ...(streaming ? {
                        onStatus: (status) => sendEvent('status', { status }),
                        onDelta: (text) => sendEvent('delta', { text })
                    } : {})
                })
                const responsePayload = {
                    ok: true,
                    reply: result.reply,
                    model: result.model,
                    mode: result.mode || mode,
                    usage: result.usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
                    actions: summarizeActions(result.actions, undoMetadataByArguments)
                }
                if (streaming) {
                    sendEvent('done', responsePayload)
                    res.end()
                } else sendJson(res, 200, responsePayload)
            } catch (error) {
                if (res.headersSent && !res.destroyed) {
                    res.write(`event: error\ndata: ${JSON.stringify({ error: error.message || 'Copilot request failed.' })}\n\n`)
                    res.end()
                } else sendJson(res, 502, { ok: false, error: error.message || 'Copilot request failed.' })
            }
        })
        .catch((error) => {
            if (error?.statusCode === 413) {
                sendJson(res, 413, { ok: false, error: error.message })
                return
            }
            sendJson(res, 400, { ok: false, error: 'Request must contain valid JSON.' })
        })
    return true
}
