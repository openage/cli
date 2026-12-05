import assert from 'node:assert/strict'
import { test } from 'node:test'
import { executeCopilotTool, getCopilotStatus, runCopilotTurn } from '../lib/services/copilot.js'

const createSettings = (overrides = {}) => {
    const values = {
        'ai.endpoint': 'http://localhost:20128/v1',
        'ai.type': 'openai-compatible',
        'ai.token': '',
        'ai.model': 'test-model',
        ...overrides
    }
    return {
        getOrSet(key, value) {
            if (!Object.hasOwn(values, key)) values[key] = value
            return values[key]
        },
        get(key) {
            return values[key]
        },
        set(key, value) {
            values[key] = value
        }
    }
}

test('Copilot runs a bounded tool call and returns the assistant response', async () => {
    const settings = createSettings()
    const requests = []
    const responses = [
        {
            choices: [{
                message: {
                    role: 'assistant',
                    tool_calls: [{
                        id: 'tool-1',
                        function: { name: 'inspect_context', arguments: '{}' }
                    }]
                }
            }]
        },
        { choices: [{ message: { role: 'assistant', content: 'Workspace checked.' } }] }
    ]
    const result = await runCopilotTurn({
        settings,
        message: 'Check the current workspace.',
        fetchImpl: async (url, options) => {
            requests.push({ url, options })
            return { ok: true, text: async () => JSON.stringify(responses.shift()) }
        },
        toolExecutor: async (name, args) => ({ name, args })
    })

    assert.equal(result.reply, 'Workspace checked.')
    assert.equal(result.actions.length, 1)
    assert.equal(result.actions[0].tool, 'inspect_context')
    assert.equal(requests.length, 2)
    assert.ok(requests.every(({ url }) => url.endsWith('/chat/completions')))
})

test('Copilot summarizes tool results after the round limit without making more tool calls', async () => {
    const settings = createSettings()
    const requests = []
    const responses = Array.from({ length: 6 }, (_, index) => ({
        choices: [{
            message: {
                role: 'assistant',
                tool_calls: [{
                    id: `tool-${index}`,
                    function: { name: 'get_config', arguments: JSON.stringify({ key: `test.setting.${index}` }) }
                }]
            }
        }]
    }))
    responses.push({ choices: [{ message: { role: 'assistant', content: 'I inspected the workspace context.' } }] })
    const result = await runCopilotTurn({
        settings,
        message: 'Inspect the workspace.',
        fetchImpl: async (url, options) => {
            requests.push({ url, body: JSON.parse(options.body) })
            return { ok: true, text: async () => JSON.stringify(responses.shift()) }
        },
        toolExecutor: async () => ({ inspected: true })
    })

    assert.equal(result.reply, 'I inspected the workspace context.')
    assert.equal(result.actions.length, 6)
    assert.equal(requests.length, 7)
    assert.equal(requests.at(-1).body.tools, undefined)
    assert.equal(requests.at(-1).body.messages.filter(({ role }) => role === 'tool').length, 6)
})

test('Copilot does not repeat an identical tool action and summarizes its result', async () => {
    const settings = createSettings()
    const requests = []
    let executions = 0
    const responses = [
        {
            choices: [{
                message: {
                    role: 'assistant',
                    tool_calls: [{
                        id: 'tool-1',
                        function: {
                            name: 'save_json_file',
                            arguments: '{"path":"data/sample.json","content":{"a":1,"b":2}}'
                        }
                    }]
                }
            }]
        },
        {
            choices: [{
                message: {
                    role: 'assistant',
                    tool_calls: [{
                        id: 'tool-2',
                        function: {
                            name: 'save_json_file',
                            arguments: '{"content":{"b":2,"a":1},"path":"data/sample.json"}'
                        }
                    }]
                }
            }]
        },
        { choices: [{ message: { role: 'assistant', content: 'The file was saved once.' } }] }
    ]
    const result = await runCopilotTurn({
        settings,
        message: 'Save this file.',
        fetchImpl: async (url, options) => {
            requests.push({ url, body: JSON.parse(options.body) })
            return { ok: true, text: async () => JSON.stringify(responses.shift()) }
        },
        toolExecutor: async () => {
            executions++
            return { ok: true }
        }
    })

    assert.equal(result.reply, 'The file was saved once.')
    assert.equal(executions, 1)
    assert.equal(result.actions.length, 2)
    assert.match(result.actions[1].result.error, /already ran/)
    assert.equal(requests.length, 3)
    assert.equal(requests.at(-1).body.tools, undefined)
})

test('Copilot does not expose secret settings to a model tool call', async () => {
    const settings = createSettings({ 'ai.token': 'not-for-the-model' })
    const result = await executeCopilotTool('get_config', { key: 'ai.token' }, settings)
    assert.deepEqual(result, { key: 'ai.token', value: '[redacted]' })
})

test('Copilot status reports token presence without returning the token', () => {
    const settings = createSettings({ 'ai.token': 'not-for-the-browser' })
    const originalGet = settings.get
    let tokenOptions
    settings.get = (key, options) => {
        if (key === 'ai.token') tokenOptions = options
        return originalGet(key, options)
    }
    const status = getCopilotStatus(settings)
    assert.equal(status.hasToken, true)
    assert.equal(Object.hasOwn(status, 'token'), false)
    assert.equal(tokenOptions.decrypt, false)
})

test('Copilot rejects file reads outside its workspace content areas', async () => {
    await assert.rejects(
        executeCopilotTool('read_file', { path: '.oa/settings/default.json' }),
        /inside an allowed workspace folder/
    )
})

test('Copilot rejects unsupported AI types before making a request', async () => {
    let requested = false
    await assert.rejects(runCopilotTurn({
        settings: createSettings({ 'ai.type': 'unsupported' }),
        message: 'Hello',
        fetchImpl: async () => { requested = true }
    }), /Unsupported ai\.type/)
    assert.equal(requested, false)
})
