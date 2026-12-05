import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { handleCopilotApi } from '../web/apis/copilot.js'
import { handleConfigApi } from '../web/apis/config.js'

const response = () => Object.assign(new EventEmitter(), {
    statusCode: 0,
    body: '',
    headersSent: false,
    writableEnded: false,
    writeHead(code) { this.statusCode = code; this.headersSent = true },
    flushHeaders() { this.headersSent = true },
    write(chunk) { this.body += chunk; this.headersSent = true },
    end(body = '') { this.body += body; this.writableEnded = true }
})

const invokeLocalCopilotApi = async ({ url, method = 'POST', payload, headers, ...options }) => {
    const req = new EventEmitter()
    req.url = url
    req.method = method
    req.headers = headers || { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
    req.socket = { remoteAddress: '::ffff:127.0.0.1' }
    const res = response()
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body) => {
        res.body = body
        complete()
    }
    if (payload) process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify(payload)))
        req.emit('end')
    })
    handleCopilotApi({ req, res, ...options })
    await responseComplete
    return { statusCode: res.statusCode, body: JSON.parse(res.body) }
}

test('Copilot API rejects cross-origin requests even from loopback clients', () => {
    const res = response()
    const handled = handleCopilotApi({
        req: {
            url: '/api/copilot/status',
            method: 'GET',
            headers: { host: 'localhost:3000', origin: 'http://attacker.example' },
            socket: { remoteAddress: '127.0.0.1' }
        },
        res
    })
    assert.equal(handled, true)
    assert.equal(res.statusCode, 403)
    assert.equal(JSON.parse(res.body).ok, false)
})

test('Copilot API accepts same-origin local-host requests forwarded through a proxy', () => {
    const res = response()
    const handled = handleCopilotApi({
        req: {
            url: '/api/copilot/status',
            method: 'GET',
            headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
            socket: { remoteAddress: '192.168.1.20' }
        },
        res,
        statusProvider: () => ({ endpoint: 'http://localhost:20128/v1', type: 'openai-compatible', hasToken: false })
    })
    assert.equal(handled, true)
    assert.equal(res.statusCode, 200)
    assert.equal(JSON.parse(res.body).endpoint, 'http://localhost:20128/v1')
})

test('Copilot API still rejects non-loopback requests without a same-origin page', () => {
    const res = response()
    handleCopilotApi({
        req: {
            url: '/api/copilot/status',
            method: 'GET',
            headers: { host: 'localhost:3000' },
            socket: { remoteAddress: '192.168.1.20' }
        },
        res
    })
    assert.equal(res.statusCode, 403)
})

test('Copilot chat API omits raw tool output from its response', async () => {
    const req = new EventEmitter()
    req.url = '/api/copilot/chat'
    req.method = 'POST'
    req.headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
    req.socket = { remoteAddress: '::ffff:127.0.0.1' }
    const res = response()
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body) => {
        res.body = body
        complete()
    }
    process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify({ message: 'Read a file' })))
        req.emit('end')
    })
    handleCopilotApi({
        req,
        res,
        turnRunner: async () => ({
            reply: 'Read complete.',
            model: 'test-model',
            actions: [{
                tool: 'read_file',
                arguments: { path: 'data/items.json' },
                result: { content: 'sensitive file text' }
            }]
        })
    })
    await responseComplete
    const payload = JSON.parse(res.body)
    assert.deepEqual(payload.actions, [{
        tool: 'read_file',
        requiresConfirmation: false,
        arguments: { path: 'data/items.json' },
        result: { ok: true }
    }])
    assert.equal(res.body.includes('sensitive file text'), false)
})

test('Copilot chat API accepts bounded attachment text beyond the prompt-only request limit', async () => {
    const req = new EventEmitter()
    req.url = '/api/copilot/chat'
    req.method = 'POST'
    req.headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
    req.socket = { remoteAddress: '::ffff:127.0.0.1' }
    const res = response()
    const message = 'x'.repeat(12000)
    let capturedMessage = ''
    let capturedOptions
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body) => {
        res.body = body
        complete()
    }
    process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify({ message, mode: 'execute', confirmWrites: true })))
        req.emit('end')
    })
    handleCopilotApi({
        req,
        res,
        turnRunner: async ({ message: requestMessage, mode, confirmWrites }) => {
            capturedMessage = requestMessage
            capturedOptions = { mode, confirmWrites }
            return { reply: 'Attachment received.', model: 'test-model', actions: [] }
        }
    })
    await responseComplete
    assert.equal(res.statusCode, 200)
    assert.equal(capturedMessage, message)
    assert.deepEqual(capturedOptions, { mode: 'execute', confirmWrites: true })
})

test('Copilot chat API validates and forwards screenshot attachments', async () => {
    const req = new EventEmitter()
    req.url = '/api/copilot/chat'
    req.method = 'POST'
    req.headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
    req.socket = { remoteAddress: '::ffff:127.0.0.1' }
    const res = response()
    const imageData = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`
    const images = [{ name: 'screenshot.jpg', mediaType: 'image/jpeg', data: imageData }]
    let capturedImages
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body) => {
        res.body = body
        complete()
    }
    process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify({ message: 'Update this view.', images, mode: 'plan' })))
        req.emit('end')
    })
    handleCopilotApi({
        req,
        res,
        turnRunner: async ({ images: requestImages }) => {
            capturedImages = requestImages
            return { reply: 'Plan ready.', model: 'test-model', actions: [] }
        }
    })
    await responseComplete
    assert.equal(res.statusCode, 200)
    assert.deepEqual(capturedImages, images)
})

test('Copilot chat API accepts bounded screenshots beyond the default JSON body limit', async () => {
    const jpegBytes = Buffer.alloc(75000)
    jpegBytes.set([0xff, 0xd8, 0xff])
    const imageData = `data:image/jpeg;base64,${jpegBytes.toString('base64')}`
    const images = [1, 2].map((index) => ({ name: `screenshot-${index}.jpg`, mediaType: 'image/jpeg', data: imageData }))
    const payload = { message: 'Use these screenshots.', images, mode: 'plan' }
    assert.ok(Buffer.byteLength(JSON.stringify(payload)) > 200000)

    const result = await invokeLocalCopilotApi({
        url: '/api/copilot/chat',
        payload,
        turnRunner: async ({ images: requestImages }) => {
            assert.deepEqual(requestImages, images)
            return { reply: 'Plan ready.', model: 'test-model', actions: [] }
        }
    })

    assert.equal(result.statusCode, 200)
})

test('Copilot chat API reports oversized bodies as too large instead of invalid JSON', async () => {
    let turnRunnerCalled = false
    const result = await invokeLocalCopilotApi({
        url: '/api/copilot/chat',
        payload: { message: 'x'.repeat(8000001) },
        turnRunner: async () => {
            turnRunnerCalled = true
            return { reply: 'Unexpected.', model: 'test-model', actions: [] }
        }
    })

    assert.equal(result.statusCode, 413)
    assert.equal(result.body.error, 'Request body exceeds the allowed size limit.')
    assert.equal(turnRunnerCalled, false)
})

test('Copilot API rejects an unsupported mode before calling the turn runner', async () => {
    const req = new EventEmitter()
    req.url = '/api/copilot/chat'
    req.method = 'POST'
    req.headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
    req.socket = { remoteAddress: '::ffff:127.0.0.1' }
    const res = response()
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body) => {
        res.body = body
        complete()
    }
    process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify({ message: 'Test', mode: 'invalid' })))
        req.emit('end')
    })
    handleCopilotApi({
        req,
        res,
        turnRunner: async () => { throw new Error('must not run') }
    })
    await responseComplete
    assert.equal(res.statusCode, 400)
    assert.match(JSON.parse(res.body).error, /must be "plan" or "execute"/)
})

test('Web UX mode and explorer visibility write through config and restore on the next read', async () => {
    const values = {}
    let reloads = 0
    const settings = {
        reload() { reloads++ },
        get(key) {
            if (key === null) return values
            return key.split('.').reduce((value, part) => value?.[part], values) ?? null
        },
        set(key, value) {
            const parts = key.split('.')
            let target = values
            for (const part of parts.slice(0, -1)) target = target[part] ||= {}
            target[parts.at(-1)] = value
        }
    }
    const request = (method, payload) => {
        const req = new EventEmitter()
        req.url = '/api/config'
        req.method = method
        if (payload) process.nextTick(() => {
            req.emit('data', Buffer.from(JSON.stringify(payload)))
            req.emit('end')
        })
        return req
    }
    const invoke = async (method, payload) => {
        const res = response()
        let complete
        const responseComplete = new Promise((resolve) => { complete = resolve })
        res.end = (body) => {
            res.body = body
            complete()
        }
        handleConfigApi({
            req: request(method, payload),
            res,
            configFolder: process.cwd(),
            executeCliCommand: async () => { throw new Error('config API must not spawn the CLI') },
            settings,
            logger: () => ({ error() {} })
        })
        await responseComplete
        return JSON.parse(res.body)
    }

    const saved = await invoke('POST', { key: 'ai.mode', value: 'execute' })
    const visibility = JSON.stringify({ data: false, specs: true, assets: false, copilot: true })
    const savedVisibility = await invoke('POST', { key: 'ux.layout.explorerVisibility', value: visibility, encrypt: false })
    const reloaded = await invoke('GET')
    assert.equal(settings.get('ai.mode'), 'execute')
    assert.match(saved.output, /ai\.mode: "execute"/)
    assert.equal(reloaded.data.ai.mode, 'execute')
    assert.match(reloaded.output, /ai\.mode: "execute"/)
    assert.equal(savedVisibility.value, visibility)
    assert.equal(reloaded.data.ux.layout.explorerVisibility, visibility)
    assert.equal(reloads, 3)
})

test('Copilot mode endpoint persists ai.mode for subsequent web sessions', async () => {
    let mode
    let reloads = 0
    const settings = {
        reload() { reloads++ },
        get(key) { return key === 'ai.mode' ? mode ?? null : null },
        set(key, value) { if (key === 'ai.mode') mode = value }
    }
    const invoke = async (method, payload) => {
        const req = new EventEmitter()
        req.url = '/api/copilot/mode'
        req.method = method
        req.headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
        req.socket = { remoteAddress: '::ffff:127.0.0.1' }
        const res = response()
        let complete
        const responseComplete = new Promise((resolve) => { complete = resolve })
        res.end = (body) => {
            res.body = body
            complete()
        }
        if (payload) process.nextTick(() => {
            req.emit('data', Buffer.from(JSON.stringify(payload)))
            req.emit('end')
        })
        handleCopilotApi({ req, res, settings })
        await responseComplete
        return JSON.parse(res.body)
    }
    assert.deepEqual(await invoke('GET'), { ok: true, mode: 'plan' })
    assert.deepEqual(await invoke('POST', { mode: 'execute' }), { ok: true, mode: 'execute' })
    assert.deepEqual(await invoke('GET'), { ok: true, mode: 'execute' })
    assert.equal(mode, 'execute')
    assert.equal(reloads, 3)
})

test('Copilot chat returns undo actions and the local undo endpoint restores the original file', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-copilot-undo-'))
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
    const filePath = path.join(directory, 'example.json')
    fs.writeFileSync(filePath, '{"value":"before"}\n')
    const undoStore = { records: new Map(), bytes: 0 }

    const chat = await invokeLocalCopilotApi({
        url: '/api/copilot/chat',
        payload: { message: 'Update the file.', mode: 'execute', confirmWrites: true },
        undoStore,
        resolveDataFile: () => filePath,
        toolExecutor: async () => {
            fs.writeFileSync(filePath, '{"value":"after"}\n')
            return { ok: true }
        },
        turnRunner: async ({ toolExecutor }) => {
            const args = { path: 'data/example.json' }
            const result = await toolExecutor('save_json_file', args, {})
            return { reply: 'Updated.', model: 'test-model', actions: [{ tool: 'save_json_file', arguments: args, result }] }
        }
    })

    assert.equal(chat.statusCode, 200)
    assert.equal(chat.body.actions[0].undoItems.length, 1)
    assert.equal(fs.readFileSync(filePath, 'utf8'), '{"value":"after"}\n')
    const undo = await invokeLocalCopilotApi({
        url: '/api/copilot/undo',
        payload: { id: chat.body.actions[0].undoItems[0].id },
        undoStore,
        resolveDataFile: () => filePath
    })
    assert.equal(undo.statusCode, 200)
    assert.equal(undo.body.ok, true)
    assert.equal(fs.readFileSync(filePath, 'utf8'), '{"value":"before"}\n')
})

test('Copilot undo handles pull steps in scripts and refuses to overwrite a later file edit', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-copilot-undo-stale-'))
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
    const filePath = path.join(directory, 'example.json')
    fs.writeFileSync(filePath, '{"value":"before"}\n')
    const undoStore = { records: new Map(), bytes: 0 }

    const chat = await invokeLocalCopilotApi({
        url: '/api/copilot/chat',
        payload: { message: 'Run the pull script.', mode: 'execute', confirmWrites: true },
        undoStore,
        resolveDataFile: () => filePath,
        getScriptPullTargets: () => ['data/example.json'],
        toolExecutor: async () => {
            fs.writeFileSync(filePath, '{"value":"pulled"}\n')
            return { ok: true }
        },
        turnRunner: async ({ toolExecutor }) => {
            const args = { path: 'scripts/pull.json' }
            const result = await toolExecutor('run_script', args, {})
            return { reply: 'Pulled.', model: 'test-model', actions: [{ tool: 'run_script', arguments: args, result }] }
        }
    })

    const undoId = chat.body.actions[0].undoItems[0].id
    fs.writeFileSync(filePath, '{"value":"edited later"}\n')
    const undo = await invokeLocalCopilotApi({
        url: '/api/copilot/undo',
        payload: { id: undoId },
        undoStore,
        resolveDataFile: () => filePath
    })
    assert.equal(undo.statusCode, 409)
    assert.match(undo.body.error, /changed after Copilot updated it/)
    assert.equal(fs.readFileSync(filePath, 'utf8'), '{"value":"edited later"}\n')
})

test('Copilot undo endpoint rejects cross-origin requests', async () => {
    const result = await invokeLocalCopilotApi({
        url: '/api/copilot/undo',
        payload: { id: 'not-a-real-undo-id' },
        headers: { host: 'localhost:3000', origin: 'http://attacker.example' }
    })
    assert.equal(result.statusCode, 403)
    assert.equal(result.body.ok, false)
})

test('Copilot chat API aborts the active turn when the client request is canceled', async () => {
    const req = new EventEmitter()
    req.url = '/api/copilot/chat'
    req.method = 'POST'
    req.headers = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }
    req.socket = { remoteAddress: '::ffff:127.0.0.1' }
    const res = response()
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body = '') => {
        res.body += body
        res.writableEnded = true
        complete()
    }
    let signalAborted = false
    process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify({ message: 'Long request', stream: true })))
        req.emit('end')
    })
    handleCopilotApi({
        req,
        res,
        turnRunner: ({ signal }) => new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => {
                signalAborted = signal.aborted
                reject(new Error('Request canceled.'))
            }, { once: true })
            setTimeout(() => req.emit('aborted'), 0)
        })
    })
    await responseComplete
    assert.equal(signalAborted, true)
    assert.match(res.body, /Request canceled/)
})

test('Copilot chat history API saves and loads workspace chats and token usage', async (t) => {
    const chatDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-copilot-chats-'))
    t.after(() => fs.rmSync(chatDirectory, { recursive: true, force: true }))
    const chat = {
        id: 'release-test-chat',
        title: 'Workspace overview',
        createdAt: '2026-01-02T03:04:05.000Z',
        updatedAt: '2026-01-02T03:05:06.000Z',
        tokenUsage: { promptTokens: 12, completionTokens: 7, totalTokens: 19 },
        messages: [
            { role: 'user', content: 'What does the workspace contain?' },
            { role: 'assistant', content: 'It contains files.', usage: { promptTokens: 12, completionTokens: 7, totalTokens: 19 } }
        ]
    }
    const saved = await invokeLocalCopilotApi({
        url: '/api/copilot/chats',
        method: 'PUT',
        payload: { activeId: chat.id, chats: [chat] },
        chatDirectory
    })
    assert.equal(saved.statusCode, 200, JSON.stringify(saved.body))
    assert.equal(saved.body.count, 1)
    assert.equal(fs.existsSync(path.join(chatDirectory, `${chat.id}.json`)), true)

    const loaded = await invokeLocalCopilotApi({ url: '/api/copilot/chats', method: 'GET', chatDirectory })
    assert.equal(loaded.statusCode, 200)
    assert.equal(loaded.body.activeId, chat.id)
    assert.deepEqual(loaded.body.chats, [{ ...chat, fileContext: null, fileContextDismissedPath: '' }])
})
