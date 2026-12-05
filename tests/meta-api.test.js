import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { handleMetaApi } from '../web/apis/meta.js'

const makeRequest = (url, method = 'GET', payload = null) => {
    const req = new EventEmitter()
    req.url = url
    req.method = method
    if (payload) {
        process.nextTick(() => {
            req.emit('data', Buffer.from(JSON.stringify(payload)))
            req.emit('end')
        })
    }
    return req
}

const makeResponse = () => {
    let finish
    const done = new Promise((resolve) => { finish = resolve })
    const res = {
        statusCode: 0,
        body: '',
        writeHead(code) { this.statusCode = code },
        end(body) {
            this.body = body
            finish(this)
        }
    }
    return { res, done }
}

const createFixture = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-meta-api-'))
    const content = path.join(root, 'data')
    const specs = path.join(root, 'specs')
    const assets = path.join(root, 'assets')
    fs.mkdirSync(path.join(content, 'system'), { recursive: true })
    fs.mkdirSync(path.join(specs, 'plans'), { recursive: true })
    fs.mkdirSync(path.join(assets, 'templates'), { recursive: true })
    const metaRoot = path.join(root, '.oa', 'meta')
    const withinFolder = (base, candidate) => {
        const relative = path.relative(base, candidate)
        return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
    }
    const file = {
        path(value) {
            if (value === '$cwd') return root
            if (value === '$content') return content
            if (value === '$specs') return specs
            if (value === '$meta') return metaRoot
            return value
        }
    }
    const common = {
        port: 3000,
        configFolder: root,
        resolveApiDirectoryTarget: (base, value) => {
            if (value === '$content') return content
            if (value.startsWith('$content/')) return path.join(content, value.slice('$content/'.length))
            if (value === '$specs') return specs
            if (value.startsWith('$specs/')) return path.join(specs, value.slice('$specs/'.length))
            return path.resolve(base, value)
        },
        withinFolder,
        file,
        toPosix: (value) => value.replaceAll('\\', '/'),
        logger: () => ({ error() {} })
    }
    return { root, metaRoot, common }
}

test('meta GET can inspect an ancestor without creating an index file', async (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
    const { res, done } = makeResponse()
    const query = new URLSearchParams({ path: '$content/system', metaFile: 'index.json', createIfMissing: 'false' })

    handleMetaApi({
        ...fixture.common,
        req: makeRequest(`/api/meta?${query}`),
        res
    })
    const response = await done

    assert.equal(response.statusCode, 200)
    assert.deepEqual(JSON.parse(response.body).meta, {})
    assert.equal(fs.existsSync(path.join(fixture.metaRoot, 'system')), false)
})

test('meta API stores folder metadata for assets', async (t) => {
    const fixture = createFixture()
    t.after(() => fs.rmSync(fixture.root, { recursive: true, force: true }))
    const { res, done } = makeResponse()
    const payload = {
        path: 'assets/templates',
        metaFile: 'index.json',
        meta: { copilot: { skills: [{ name: 'review', description: 'Review assets', instructions: 'Check filenames.' }] } }
    }

    handleMetaApi({
        ...fixture.common,
        req: makeRequest('/api/meta', 'POST', payload),
        res
    })
    const response = await done
    const metadataPath = path.join(fixture.metaRoot, 'assets', 'templates', 'index.json')

    assert.equal(response.statusCode, 200)
    assert.equal(JSON.parse(fs.readFileSync(metadataPath, 'utf8')).copilot.skills[0].name, 'review')
})
