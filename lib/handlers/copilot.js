import * as prompt from '../../src/providers/prompt.js'
import { settings } from '../helpers/data.js'
import { DEFAULT_AI_TYPE, getCopilotMode, getCopilotStatus, normalizeCopilotMode, runCopilotTurn, setCopilotMode } from '../services/copilot.js'

const configureCopilot = async () => {
    const current = getCopilotStatus()
    const endpoint = (await prompt.input('AI endpoint URL', { default: current.endpoint })).trim()
    const type = await prompt.select('AI API type', [
        { name: 'OpenAI-compatible Chat Completions', value: DEFAULT_AI_TYPE }
    ])
    const model = (await prompt.input('Model ID (leave empty for auto-discovery)', { default: current.model || '' })).trim()
    const token = await prompt.secret('AI API token (leave empty if not required)')

    if (!endpoint) throw new Error('AI endpoint URL is required.')
    settings.set('ai.endpoint', endpoint)
    settings.set('ai.type', type)
    settings.set('ai.model', model)
    if (token) settings.set('ai.token', token, { encrypt: true })
    console.log('Copilot settings saved. Retrying the request.')
}

const runTurn = async (messages, message, mode, confirmWrites) => {
    try {
        return await runCopilotTurn({ messages, message, mode, confirmWrites })
    } catch (error) {
        if (!/AI endpoint returned HTTP (401|403)/i.test(error.message) || !process.stdin.isTTY) throw error
        await configureCopilot()
        return runCopilotTurn({ messages, message, mode, confirmWrites })
    }
}

const confirmWrites = async (mode, message) => {
    if (mode !== 'execute') return false
    if (!process.stdin.isTTY) {
        console.log('Write/remote actions are disabled for this request because confirmation requires an interactive terminal.')
        return false
    }
    return prompt.confirm(`Allow Copilot to run write, remote, test, or script actions for this request?\nRequest: ${message}`)
}

const printTurn = (result, mode) => {
    console.log(`Copilot mode: ${mode === 'execute' ? 'Execute' : 'Plan'}`)
    for (const action of result.actions) {
        const target = action.arguments.path ? ` ${action.arguments.path}` : ''
        const succeeded = action.result?.error || action.result?.ok === false || action.result?.code !== undefined && action.result.code !== 0 ? 'failed' : 'completed'
        console.log(`\n[Copilot] ${action.tool}${target}: ${succeeded}`)
    }
    console.log(`\nCopilot: ${result.reply}\n`)
}

export const execute = async ({ message, mode } = {}) => {
    let activeMode = mode === undefined ? getCopilotMode() : normalizeCopilotMode(mode)
    if (message) {
        try {
            const approved = await confirmWrites(activeMode, message)
            printTurn(await runTurn([], message, activeMode, approved), activeMode)
        } catch (error) {
            console.error(`Copilot request failed: ${error.message}`)
            process.exitCode = 1
        }
        return
    }
    if (!process.stdin.isTTY) {
        throw new Error('Provide a message with `oa copilot "..."` or run `oa copilot` in an interactive terminal.')
    }

    console.log(`OA Copilot is ready in ${activeMode === 'execute' ? 'Execute' : 'Plan'} mode. Ask about this workspace or request a supported task. Use /mode plan or /mode execute to switch. Type "exit" to end the chat.`)
    const messages = []
    while (true) {
        let nextMessage
        try {
            nextMessage = (await prompt.input('You')).trim()
        } catch (error) {
            if (error.name === 'ExitPromptError') return
            throw error
        }
        if (!nextMessage) continue
        if (['exit', 'quit'].includes(nextMessage.toLowerCase())) return
        const modeCommand = nextMessage.match(/^\/mode(?:\s+(\S+))?$/i)
        if (modeCommand) {
            if (!modeCommand[1]) {
                console.log(`Copilot mode: ${activeMode}`)
                continue
            }
            try {
                activeMode = normalizeCopilotMode(modeCommand[1].toLowerCase())
            } catch (error) {
                console.error(error.message)
                continue
            }
            setCopilotMode(activeMode, settings)
            console.log(`Copilot mode set to ${activeMode === 'execute' ? 'Execute' : 'Plan'} (saved in ux.copilot.mode).`)
            continue
        }

        try {
            const approved = await confirmWrites(activeMode, nextMessage)
            const result = await runTurn(messages, nextMessage, activeMode, approved)
            printTurn(result, activeMode)
            messages.push({ role: 'user', content: nextMessage }, { role: 'assistant', content: result.reply })
        } catch (error) {
            console.error(`Copilot request failed: ${error.message}`)
        }
    }
}

export const parse = (args) => ({ message: args.join(' ').trim() })
