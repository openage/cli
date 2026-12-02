import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectTestType } from '../lib/helpers/test-type.js'

test('test input dispatch identifies page tests by declared type', () => {
    assert.equal(detectTestType({
        code: 'identity.auth.signup',
        type: 'page',
        page: 'data/system/navs/identity/auth.signup.json'
    }), 'page')
})

test('test input dispatch identifies explicitly declared API tests', () => {
    assert.equal(detectTestType({
        code: 'signup.session',
        type: 'api',
        request: { method: 'POST', url: '${directory}/sessions' }
    }), 'api')
})

test('test input dispatch keeps legacy API specs compatible', () => {
    assert.equal(detectTestType({
        code: 'signup.session',
        request: { method: 'POST', url: '${directory}/sessions' }
    }), 'api')
})

test('test input dispatch rejects navigation files that are not test specs', () => {
    assert.equal(detectTestType({
        code: 'auth.signup',
        url: 'auth/signup',
        meta: { layout: { sections: [] } }
    }), null)
})

test('test input dispatch rejects unknown explicit types and unrelated JSON', () => {
    assert.equal(detectTestType({ type: 'browser' }), null)
    assert.equal(detectTestType({ name: 'not a test' }), null)
})
