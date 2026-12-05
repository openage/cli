import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getCopilotSuggestions } from '../web/modules/copilot-suggestions.js'

test('Copilot suggestions target the open data file', () => {
    const suggestions = getCopilotSuggestions({
        section: 'data',
        path: 'data/system/navs/home.json'
    })

    assert.equal(suggestions.length, 3)
    assert.equal(suggestions[1].label, 'Validate its schema')
    assert.match(suggestions[1].prompt, /data\/system\/navs\/home\.json/)
})

test('Copilot suggestions offer to run an open spec', () => {
    const suggestions = getCopilotSuggestions({
        section: 'specs',
        path: 'specs/directory/sessions/create.json'
    })

    assert.equal(suggestions[1].label, 'Run this test')
    assert.match(suggestions[1].prompt, /specs\/directory\/sessions\/create\.json/)
})

test('Copilot suggestions fall back to workspace prompts without an open file', () => {
    const suggestions = getCopilotSuggestions(null)

    assert.equal(suggestions.length, 3)
    assert.equal(suggestions[0].label, 'Explain this workspace')
})
