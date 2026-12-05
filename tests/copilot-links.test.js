import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveCopilotWorkspaceLink } from '../web/modules/copilot-links.js'

test('Copilot workspace links route data, specs, and asset files to their explorers', () => {
    assert.deepEqual(resolveCopilotWorkspaceLink('data/system/example.json'), {
        href: '#section=data&path=%24content%2Fsystem%2Fexample.json',
        opensNewTab: false
    })
    assert.deepEqual(resolveCopilotWorkspaceLink('$specs/users/get.json'), {
        href: '#section=specs&path=%24specs%2Fusers%2Fget.json',
        opensNewTab: false
    })
    assert.deepEqual(resolveCopilotWorkspaceLink('assets/icons/logo.svg'), {
        href: '#section=assets&path=assets%2Ficons%2Flogo.svg',
        opensNewTab: false
    })
})

test('Copilot links normalize Windows separators and open script files through the safe file API', () => {
    assert.deepEqual(resolveCopilotWorkspaceLink('data\\system\\example.json'), {
        href: '#section=data&path=%24content%2Fsystem%2Fexample.json',
        opensNewTab: false
    })
    assert.deepEqual(resolveCopilotWorkspaceLink('scripts\\deploy.json'), {
        href: '/api/file?path=scripts%2Fdeploy.json',
        opensNewTab: true
    })
})

test('Copilot workspace links reject traversal, arbitrary URLs, and directory paths', () => {
    assert.equal(resolveCopilotWorkspaceLink('data/../secrets.json'), null)
    assert.equal(resolveCopilotWorkspaceLink('https://example.com/data/file.json'), null)
    assert.equal(resolveCopilotWorkspaceLink('data/folder'), null)
    assert.equal(resolveCopilotWorkspaceLink('data/readme.txt'), null)
    assert.equal(resolveCopilotWorkspaceLink('/data/file.json'), null)
})
