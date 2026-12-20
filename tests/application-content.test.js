import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { composeApplicationResponse, handleApplicationJsonRequest } from '../lib/helpers/application-content.js'

const writeJson = (filePath, value) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, JSON.stringify(value), 'utf8')
}

const createFixture = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-application-content-'))
    const contentRoot = path.join(root, 'data')
    const workspaceRoot = root
    fs.mkdirSync(contentRoot, { recursive: true })
    return { root, contentRoot, workspaceRoot }
}

test('application composition preserves application meta and excludes page meta from an API envelope', (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))

    writeJson(path.join(fixture.contentRoot, 'system', 'navs', 'identity', 'home.json'), {
        code: 'home',
        title: 'Page title',
        permissions: ['tenant.guest'],
        meta: { layout: { class: 'home-page', sections: [{ code: 'hero' }] } }
    })
    writeJson(path.join(fixture.contentRoot, 'system', 'navs', 'identity', 'auth.json'), {
        code: 'auth',
        meta: { layout: { class: 'auth-page' } }
    })
    writeJson(path.join(fixture.contentRoot, 'system', 'navs', 'identity', 'auth.login.json'), {
        code: 'auth.login',
        meta: { layout: { class: 'login-page' } }
    })
    writeJson(path.join(fixture.workspaceRoot, 'assets', 'structure.json'), {
        auth: { providers: ['email'] },
        page: { header: { enabled: true }, layout: { class: 'application-page' } }
    })

    const payload = {
        isSuccess: true,
        contextId: 'debug-session',
        data: {
            code: 'identity',
            meta: { src: ':assets/structure.json', page: { layout: { class: 'application-override' } } },
            navs: [
                { code: 'home', title: 'Registry title', permissions: [], url: '/home' },
                { code: 'auth', url: '/auth', items: [{ code: 'auth.login', url: '/auth/login', meta: { ref: 'page.json' } }] },
                { code: 'external', url: 'https://example.test' }
            ]
        }
    }

    const result = composeApplicationResponse(payload, fixture)

    assert.equal(result.isSuccess, true)
    assert.equal(result.contextId, 'debug-session')
    assert.deepEqual(result.data.meta, {
        src: ':assets/structure.json',
        page: { layout: { class: 'application-override' } }
    })
    assert.deepEqual(result.data.navs[0], {
        code: 'home',
        title: 'Registry title',
        permissions: [],
        url: '/home'
    })
    assert.equal('meta' in result.data.navs[1], false)
    assert.equal('meta' in result.data.navs[1].items[0], false)
    assert.equal(result.data.navs[2].url, 'https://example.test')
    assert.equal(payload.data.meta.src, ':assets/structure.json')
})

test('application composition supports unwrapped application JSON and preserves meta source references', (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))

    const payload = {
        code: 'identity',
        meta: { src: ':assets/structure.json' },
        navs: [{ code: 'missing-page', url: '/missing' }]
    }

    assert.deepEqual(composeApplicationResponse(payload, fixture), payload)
})

test('application composition builds navigation hierarchy from page files without adding page meta', (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
    const navFolder = path.join(fixture.contentRoot, 'system', 'navs', 'identity')
    writeJson(path.join(navFolder, 'home.json'), {
        id: 'home-id',
        index: 1,
        code: 'home',
        url: '/home',
        meta: { layout: { class: 'home-page' } }
    })
    writeJson(path.join(navFolder, 'account.json'), {
        id: 'account-id',
        code: 'account',
        url: '/account',
        meta: {}
    })
    writeJson(path.join(navFolder, 'account.roles.json'), {
        id: 'roles-id',
        code: 'account.roles',
        parent: { id: 'account-id' },
        url: '/account/roles',
        meta: { layout: { class: 'roles-page' } }
    })

    const result = composeApplicationResponse({
        code: 'identity',
        navs: [],
        meta: {}
    }, fixture)

    assert.deepEqual(result.navs.map((nav) => nav.code), ['home', 'account'])
    assert.deepEqual(result.navs[1].items.map((nav) => nav.code), ['account.roles'])
    assert.equal('meta' in result.navs[0], false)
    assert.equal('meta' in result.navs[1], false)
    assert.equal('meta' in result.navs[1].items[0], false)
})

test('application composition assembles flat registry parent references before returning', (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))

    const result = composeApplicationResponse({
        code: 'identity',
        navs: [
            { id: 'roles-id', code: 'account.roles', parent: { id: 'account-id' }, meta: { ref: 'roles.json' } },
            { id: 'account-id', code: 'account', meta: { layout: {} } }
        ]
    }, fixture)

    assert.deepEqual(result.navs.map((nav) => nav.code), ['account'])
    assert.deepEqual(result.navs[0].items.map((nav) => nav.code), ['account.roles'])
    assert.equal('meta' in result.navs[0], false)
    assert.equal('meta' in result.navs[0].items[0], false)
})

test('application composition rejects unsafe application codes without resolving application meta sources', (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))

    assert.throws(
        () => composeApplicationResponse({ code: '../outside', navs: [] }, fixture),
        /Invalid application code/
    )
    const application = { code: 'identity', meta: { src: ':assets/../outside.json' } }
    assert.deepEqual(composeApplicationResponse(application, fixture), application)
})

test('application JSON requests resolve encoded content paths without injecting application meta', async (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
    writeJson(path.join(fixture.contentRoot, 'system', 'applications', 'identity.json'), {
        isSuccess: true,
        data: {
            code: 'identity',
            meta: { src: ':assets/structure.json' },
            navs: []
        }
    })
    writeJson(path.join(fixture.contentRoot, 'system', 'navs', 'identity', 'home.json'), {
        code: 'home',
        meta: { layout: { class: 'identity-home' } }
    })
    writeJson(path.join(fixture.workspaceRoot, 'assets', 'structure.json'), {
        page: { header: { enabled: true } }
    })

    const response = {
        statusCode: 0,
        headers: {},
        body: '',
        writeHead(statusCode, headers) {
            this.statusCode = statusCode
            this.headers = headers
        },
        end(body) {
            this.body = body
        }
    }
    const handled = await handleApplicationJsonRequest({
        method: 'GET',
        pathname: '/%24content/system/applications/identity.json',
        res: response,
        ...fixture
    })

    assert.equal(handled, true)
    assert.equal(response.statusCode, 200)
    assert.equal(response.headers['Cache-Control'], 'no-store')
    const payload = JSON.parse(response.body)
    assert.deepEqual(payload.data.meta, { src: ':assets/structure.json' })
    assert.deepEqual(payload.data.navs.map((nav) => nav.code), ['home'])
    assert.equal('meta' in payload.data.navs[0], false)
})
