import assert from 'node:assert/strict'
import { test } from 'node:test'
import { executeCopilotTool, getCopilotMode, getCopilotStatus, runCopilotTurn, setCopilotMode } from '../lib/services/copilot.js'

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
        mode: 'execute',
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

test('Copilot sends screenshot attachments as multimodal Chat Completions input', async () => {
    const settings = createSettings()
    const imageData = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`
    const screenshot = { name: 'pasted-screenshot.jpg', mediaType: 'image/jpeg', data: imageData }
    let requestBody
    const result = await runCopilotTurn({
        settings,
        message: 'Update the page to match this screenshot.',
        images: [screenshot],
        messages: [{ role: 'user', content: 'Use this screenshot as a reference.', images: [screenshot] }],
        mode: 'execute',
        fetchImpl: async (_url, options) => {
            requestBody = JSON.parse(options.body)
            return {
                ok: true,
                text: async () => JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'I can use the screenshot as a visual reference.' } }] })
            }
        }
    })

    assert.equal(result.reply, 'I can use the screenshot as a visual reference.')
    assert.deepEqual(requestBody.messages[2].content, [
        { type: 'text', text: 'Use this screenshot as a reference.' },
        { type: 'image_url', image_url: { url: imageData } }
    ])
    assert.deepEqual(requestBody.messages[3].content, [
        { type: 'text', text: 'Update the page to match this screenshot.' },
        { type: 'image_url', image_url: { url: imageData } }
    ])
})

test('Copilot rejects invalid screenshot attachments before calling the AI endpoint', async () => {
    let requested = false
    await assert.rejects(runCopilotTurn({
        settings: createSettings(),
        message: 'Use this screenshot.',
        images: [{ name: 'screenshot.png', mediaType: 'image/jpeg', data: 'data:image/png;base64,AA==' }],
        fetchImpl: async () => { requested = true }
    }), /JPEG screenshot attachment/)
    assert.equal(requested, false)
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
        mode: 'execute',
        fetchImpl: async (url, options) => {
            requests.push({ url, body: JSON.parse(options.body) })
            return { ok: true, text: async () => JSON.stringify(responses.shift()) }
        },
        toolExecutor: async () => ({ inspected: true })
    })

    assert.match(result.reply, /^I inspected the workspace context\./)
    assert.match(result.reply, /Remaining planned steps:/)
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
        mode: 'execute',
        confirmWrites: true,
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

test('Copilot redacts secret settings in both Plan and Execute tool conversations', async () => {
    for (const mode of ['plan', 'execute']) {
        const settings = createSettings({ 'ai.token': 'not-for-the-model' })
        const responses = [
            {
                choices: [{
                    message: {
                        role: 'assistant',
                        tool_calls: [{ id: 'secret-read', function: { name: 'get_config', arguments: '{"key":"ai.token"}' } }]
                    }
                }]
            },
            { choices: [{ message: { role: 'assistant', content: 'The token is configured.' } }] }
        ]
        let toolResult
        await runCopilotTurn({
            settings,
            message: 'Check whether a token is configured.',
            mode,
            fetchImpl: async (url, options) => {
                const body = JSON.parse(options.body)
                toolResult = body.messages.find((item) => item.role === 'tool')?.content || toolResult
                return { ok: true, text: async () => JSON.stringify(responses.shift()) }
            }
        })
        assert.match(toolResult, /\[redacted\]/)
        assert.equal(toolResult.includes('not-for-the-model'), false)
    }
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
    assert.equal(status.mode, 'plan')
    assert.equal(Object.hasOwn(status, 'token'), false)
    assert.equal(tokenOptions.decrypt, false)
})

test('Copilot defaults to Plan mode, persists ai.mode, and reads the legacy UX mode', () => {
    const settings = createSettings()
    assert.equal(getCopilotMode(settings), 'plan')
    assert.equal(setCopilotMode('execute', settings), 'execute')
    assert.equal(getCopilotMode(settings), 'execute')
    assert.equal(settings.get('ai.mode'), 'execute')

    const legacySettings = createSettings({ 'ux.copilot.mode': 'execute' })
    assert.equal(getCopilotMode(legacySettings), 'execute')
    legacySettings.set('ai.mode', 'plan')
    assert.equal(getCopilotMode(legacySettings), 'plan')
    assert.throws(() => setCopilotMode('fast', settings), /must be "plan" or "execute"/)
})

test('Plan mode permits reads and blocks write tools at dispatch while returning a structured plan', async () => {
    const settings = createSettings()
    const requests = []
    let reads = 0
    let writes = 0
    const responses = [
        {
            choices: [{
                message: {
                    role: 'assistant',
                    tool_calls: [
                        { id: 'read-1', function: { name: 'read_file', arguments: '{"path":"data/home.json"}' } },
                        { id: 'write-1', function: { name: 'push_resource', arguments: '{"path":"data/home.json"}' } }
                    ]
                }
            }]
        },
        { choices: [{ message: { role: 'assistant', content: '## Intent\nPush the selected page.\n\n## Targets\n- `data/home.json`\n\n## Preconditions\n- Mapping: unknown\n- JSON valid: unknown\n- Session live: not applicable\n- Monitor running: not applicable\n\n## Tool calls\n1. `push_resource({\"path\":\"data/home.json\"})`\n\n## Estimated rounds\n1\n\n## Clarifications\nNone\n\nFirst sub-task: Push `data/home.json` using its saved mapping.' } }] }
    ]
    const result = await runCopilotTurn({
        settings,
        message: 'Push data/home.json.',
        fetchImpl: async (url, options) => {
            requests.push(JSON.parse(options.body))
            return { ok: true, text: async () => JSON.stringify(responses.shift()) }
        },
        toolExecutor: async (name) => {
            if (name === 'read_file') reads++
            if (name === 'push_resource') writes++
            return { ok: true }
        }
    })

    assert.equal(reads, 1)
    assert.equal(writes, 0)
    assert.match(result.actions[1].result.error, /Plan mode does not execute write\/remote actions/)
    for (const section of ['Intent', 'Targets', 'Preconditions', 'Tool calls', 'Estimated rounds', 'Clarifications', 'Switch to Execute mode to run this plan.']) {
        assert.ok(result.reply.includes(section), `missing ${section}`)
    }
    assert.match(requests[0].messages[1].content, /MODE: plan/)
})

test('Plan mode forces decomposition guidance after exhausting the tool rounds', async () => {
    const settings = createSettings()
    const responses = Array.from({ length: 6 }, (_, index) => ({
        choices: [{
            message: {
                role: 'assistant',
                tool_calls: [{ id: `read-${index}`, function: { name: 'get_config', arguments: JSON.stringify({ key: `logger.level.${index}` }) } }]
            }
        }]
    }))
    responses.push({ choices: [{ message: { role: 'assistant', content: '## Intent\nInspect settings.\n\n## Targets\n- configuration\n\n## Preconditions\n- Configuration is readable\n\n## Tool calls\n1. `get_config` for each requested setting\n\n## Estimated rounds\nMore than 6\n\n## Clarifications\nNone\n\nDecompose into smaller sub-tasks.' } }] })
    let finalizationPrompt = ''
    const result = await runCopilotTurn({
        settings,
        message: 'Inspect many settings.',
        fetchImpl: async (url, options) => {
            const body = JSON.parse(options.body)
            finalizationPrompt = body.messages?.[1]?.content || finalizationPrompt
            return { ok: true, text: async () => JSON.stringify(responses.shift()) }
        },
        toolExecutor: async () => ({ value: 'ready' })
    })
    assert.equal(result.actions.length, 6)
    assert.match(finalizationPrompt, /decompose/i)
    assert.match(result.reply, /Switch to Execute mode to run this plan\.$/)
    assert.match(result.reply, /Decompose/i)
})

test('Execute mode requires write confirmation and runs approved write tools', async () => {
    const settings = createSettings()
    const toolResponse = {
        choices: [{
            message: {
                role: 'assistant',
                tool_calls: [{ id: 'write-1', function: { name: 'push_resource', arguments: '{"path":"data/home.json"}' } }]
            }
        }]
    }
    const finalResponse = { choices: [{ message: { role: 'assistant', content: 'Pushed the file.' } }] }
    const run = async (confirmWrites) => {
        let writes = 0
        const responses = [toolResponse, finalResponse]
        const result = await runCopilotTurn({
            settings,
            message: 'Push data/home.json.',
            mode: 'execute',
            confirmWrites,
            fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify(responses.shift()) }),
            toolExecutor: async () => { writes++; return { ok: true } }
        })
        return { result, writes }
    }
    const rejected = await run(false)
    assert.equal(rejected.writes, 0)
    assert.match(rejected.result.actions[0].result.error, /require confirmation/)
    const approved = await run(true)
    assert.equal(approved.writes, 1)
    assert.equal(approved.result.reply, 'Pushed the file.')
})

test('Execute mode surfaces a remaining-steps section after the six-round limit', async () => {
    const settings = createSettings()
    const responses = Array.from({ length: 6 }, (_, index) => ({
        choices: [{
            message: {
                role: 'assistant',
                tool_calls: [{ id: `read-${index}`, function: { name: 'get_config', arguments: JSON.stringify({ key: `logger.level.${index}` }) } }]
            }
        }]
    }))
    responses.push({ choices: [{ message: { role: 'assistant', content: 'Completed the available steps.' } }] })
    const result = await runCopilotTurn({
        settings,
        message: 'Continue the approved plan.',
        mode: 'execute',
        fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify(responses.shift()) }),
        toolExecutor: async () => ({ value: true })
    })
    assert.match(result.reply, /Remaining planned steps:/)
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
