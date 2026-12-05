import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import { handleCopilotApi } from '../web/apis/copilot.js'

const response = () => ({
    statusCode: 0,
    body: '',
    writeHead(code) { this.statusCode = code },
    end(body) { this.body = body }
})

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
    let complete
    const responseComplete = new Promise((resolve) => { complete = resolve })
    res.end = (body) => {
        res.body = body
        complete()
    }
    process.nextTick(() => {
        req.emit('data', Buffer.from(JSON.stringify({ message })))
        req.emit('end')
    })
    handleCopilotApi({
        req,
        res,
        turnRunner: async ({ message: requestMessage }) => {
            capturedMessage = requestMessage
            return { reply: 'Attachment received.', model: 'test-model', actions: [] }
        }
    })
    await responseComplete
    assert.equal(res.statusCode, 200)
    assert.equal(capturedMessage, message)
})
