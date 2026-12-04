import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { isPageTestInvocation } from '../lib/helpers/page-test-startup.js'

const createWorkspace = (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-page-test-'))
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    return root
}

const writeSpec = (root, relativePath, spec) => {
    const file = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(spec))
    return file
}

test('local page spec invocation skips application bootstrap', (t) => {
    const root = createWorkspace(t)
    writeSpec(root, 'specs/pages/login.json', {
        type: 'page',
        request: { page: 'data/system/navs/identity/auth.login.json' }
    })

    assert.equal(isPageTestInvocation(
        ['test', '--local', './specs/pages/login.json'],
        root
    ), true)
})

test('API tests still require application bootstrap', (t) => {
    const root = createWorkspace(t)
    writeSpec(root, 'specs/directory/sessions.json', {
        type: 'api',
        request: { method: 'GET', url: '${directory}/sessions' }
    })

    assert.equal(isPageTestInvocation(
        ['test', '--local', './specs/directory/sessions.json'],
        root
    ), false)
})

test('page-test folder skips bootstrap only when every spec is a page test', (t) => {
    const root = createWorkspace(t)
    writeSpec(root, 'specs/pages/login.json', {
        type: 'page',
        request: { page: 'data/system/navs/identity/auth.login.json' }
    })
    writeSpec(root, 'specs/pages/signup.json', {
        type: 'page',
        page: 'data/system/navs/identity/auth.signup.json'
    })

    assert.equal(isPageTestInvocation(['test', './specs/pages'], root), true)

    writeSpec(root, 'specs/pages/api.json', {
        type: 'api',
        request: { method: 'GET', url: '${directory}/sessions' }
    })
    assert.equal(isPageTestInvocation(['test', './specs/pages'], root), false)
})
