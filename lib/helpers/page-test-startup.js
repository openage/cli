import fs from 'fs'
import path from 'path'

const pageSpecPathFromArgs = (args) => {
    const commandIndex = args.indexOf('test')
    if (commandIndex < 0) return null

    for (let index = commandIndex + 1; index < args.length; index++) {
        const arg = args[index]
        const inlineValue = arg.match(/^--(?:local|file)=(.+)$/)
        if (inlineValue) return inlineValue[1]

        if (arg === '--local' || arg === '-l' || arg === '--file' || arg === '-f') {
            return args[index + 1] || null
        }

        if (arg === '--cwd' || arg === '-w') {
            index++
            continue
        }

        if (arg.startsWith('-')) continue
        if (arg.includes('/') || arg.includes('\\')) return arg
    }

    return null
}

const collectJsonFiles = (target) => {
    if (!fs.existsSync(target)) return []
    const stats = fs.statSync(target)
    if (stats.isFile()) return target.toLowerCase().endsWith('.json') ? [target] : []

    const files = []
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
        if (entry.isDirectory() && ['.oa', '.cache', 'node_modules', 'scripts'].includes(entry.name)) continue
        const child = path.join(target, entry.name)
        if (entry.isDirectory()) files.push(...collectJsonFiles(child))
        else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) files.push(child)
    }
    return files
}

export const isPageTestInvocation = (args, cwd = process.cwd()) => {
    const source = pageSpecPathFromArgs(args)
    if (!source) return false

    const target = path.resolve(cwd, source.replace(/^file:\/\//i, ''))
    const files = collectJsonFiles(target)
    if (!files.length) return false

    return files.every((file) => {
        const spec = JSON.parse(fs.readFileSync(file, 'utf8'))
        return spec?.type === 'page' && Boolean(spec.request?.page || spec.page)
    })
}
