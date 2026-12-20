import fs from 'fs'
import path from 'path'
import { deepMerge } from './data.js'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const readJsonIfExists = (filePath) => {
    if (!fs.existsSync(filePath)) {
        return undefined
    }

    return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''))
}

const compareNavigationOrder = (left, right) => {
    const leftIndex = Number.isFinite(left.index) ? left.index : Number.POSITIVE_INFINITY
    const rightIndex = Number.isFinite(right.index) ? right.index : Number.POSITIVE_INFINITY
    return leftIndex - rightIndex || String(left.code || '').localeCompare(String(right.code || ''))
}

const readNavigationPages = (navFolder) => {
    if (!fs.existsSync(navFolder)) {
        return []
    }

    return fs.readdirSync(navFolder, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json') && !entry.name.startsWith('.') && !entry.name.startsWith('_'))
        .map((entry) => readJsonIfExists(path.join(navFolder, entry.name)))
        .filter((page) => isObject(page) && typeof page.code === 'string')
}

const buildNavigationTree = (pages) => {
    const nodes = pages.map((page) => ({
        ...page,
        items: Array.isArray(page.items) ? [...page.items] : []
    }))
    const nodesById = new Map(nodes.filter((node) => node.id != null).map((node) => [String(node.id), node]))
    const childNodes = new Set()

    for (const node of nodes) {
        const parentId = node.parent?.id
        const parent = parentId == null ? undefined : nodesById.get(String(parentId))
        if (parent && parent !== node) {
            parent.items.push(node)
            childNodes.add(node)
        }
    }

    const sortTree = (items) => {
        items.sort(compareNavigationOrder)
        for (const item of items) {
            if (Array.isArray(item.items)) {
                sortTree(item.items)
            }
        }
        return items
    }

    return sortTree(nodes.filter((node) => !childNodes.has(node)))
}

const normalizeNavigationHierarchy = (navs) => {
    const records = []
    const recordsById = new Map()

    const collect = (items, parentRecord) => {
        for (const item of items) {
            if (!isObject(item)) {
                records.push({ node: item, parentRecord })
                continue
            }

            const navigation = { ...item }
            const children = navigation.items
            delete navigation.items
            delete navigation.meta
            const record = {
                node: navigation,
                parentId: item.parent?.id,
                parentRecord
            }
            if (Array.isArray(children)) {
                record.node.items = []
            }
            records.push(record)
            if (item.id != null && !recordsById.has(String(item.id))) {
                recordsById.set(String(item.id), record)
            }
            if (Array.isArray(children)) {
                collect(children, record)
            }
        }
    }

    collect(navs, undefined)

    const roots = []
    for (const record of records) {
        const parent = record.parentId == null
            ? record.parentRecord
            : (recordsById.get(String(record.parentId)) || record.parentRecord)
        if (parent && parent !== record && isObject(parent.node)) {
            if (!Array.isArray(parent.node.items)) {
                parent.node.items = []
            }
            parent.node.items.push(record.node)
        } else {
            roots.push(record.node)
        }
    }

    return roots
}

const mergeNavigation = (navigation, navFolder) => {
    if (!isObject(navigation) || typeof navigation.code !== 'string') {
        return navigation
    }

    let page
    if (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(navigation.code)) {
        page = readJsonIfExists(path.join(navFolder, `${navigation.code}.json`))
    }

    const merged = page && isObject(page)
        ? deepMerge(page, navigation)
        : { ...navigation }

    const items = Array.isArray(navigation.items)
        ? navigation.items
        : (Array.isArray(page?.items) ? page.items : undefined)
    if (items) {
        merged.items = items.map((item) => mergeNavigation(item, navFolder))
    }

    return merged
}

export const composeApplicationResponse = (payload, { contentRoot }) => {
    const isEnvelope = isObject(payload) && payload.isSuccess === true && isObject(payload.data)
    const application = isEnvelope ? payload.data : payload
    if (!isObject(application) || typeof application.code !== 'string') {
        throw new Error('Application metadata must contain an application code.')
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(application.code)) {
        throw new Error(`Invalid application code '${application.code}'.`)
    }

    const navFolder = path.resolve(contentRoot, 'system', 'navs', application.code)
    const navRelativePath = path.relative(contentRoot, navFolder)
    if (navRelativePath.startsWith('..') || path.isAbsolute(navRelativePath)) {
        throw new Error(`Invalid application code '${application.code}'.`)
    }

    const result = { ...application }
    if (Array.isArray(application.navs) && application.navs.length) {
        result.navs = normalizeNavigationHierarchy(
            application.navs.map((navigation) => mergeNavigation(navigation, navFolder))
        )
    } else {
        const navigationPages = readNavigationPages(navFolder)
        if (navigationPages.length) {
            result.navs = normalizeNavigationHierarchy(buildNavigationTree(navigationPages))
        }
    }

    return isEnvelope ? { ...payload, data: result } : result
}

export const handleApplicationJsonRequest = async ({
    method,
    pathname,
    res,
    contentRoot,
    onError = () => {}
}) => {
    if (method !== 'GET') {
        return false
    }

    let decodedPath
    try {
        decodedPath = decodeURIComponent(pathname.replace(/^\//, ''))
    } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Invalid request path')
        return true
    }

    const match = decodedPath.match(/^(?:\$content\/)?system\/applications\/([A-Za-z0-9][A-Za-z0-9._-]*)\.json$/)
    if (!match) {
        return false
    }

    const applicationPath = path.resolve(contentRoot, 'system', 'applications', `${match[1]}.json`)
    const applicationRelativePath = path.relative(contentRoot, applicationPath)
    if (applicationRelativePath.startsWith('..') || path.isAbsolute(applicationRelativePath) || !fs.existsSync(applicationPath)) {
        return false
    }

    try {
        const content = await fs.promises.readFile(applicationPath, 'utf8')
        const payload = JSON.parse(content.replace(/^\uFEFF/, ''))
        const composed = composeApplicationResponse(payload, { contentRoot })
        res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-store'
        })
        res.end(JSON.stringify(composed))
    } catch (error) {
        onError(`Unable to compose application metadata from ${applicationPath}: ${error.message}`)
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Unable to compose application metadata')
    }

    return true
}
