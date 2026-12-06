import path from 'path'
import { sendJson } from './common.js'

export const handleDirApi = ({
    req,
    res,
    port,
    configFolder,
    fs,
    resolveApiDirectoryTarget,
    getGitStatusMap,
    toPosix,
    getMimeTypeForPath,
    toRelativePosix,
    file
}) => {
    if (!(req.url && req.url.startsWith('/api/dir') && req.method === 'GET')) {
        return false
    }

    const query = new URL(req.url, `http://localhost:${port}`).searchParams
    const subPath = query.get('path') || ''
    const target = resolveApiDirectoryTarget(configFolder, subPath)

    const folderStatusFromMap = (statuses) => {
        if (!statuses.length) return 'clean'
        if (statuses.includes('staged+modified')) return 'staged+modified'
        const hasModified = statuses.includes('modified')
        const hasStaged = statuses.includes('staged')
        if (hasModified && hasStaged) return 'staged+modified'
        if (hasModified) return 'modified'
        if (hasStaged) return 'staged'
        if (statuses.includes('untracked')) return 'untracked'
        return 'clean'
    }

    fs.readdir(target, { withFileTypes: true }, async (err, entries) => {
        if (err) {
            sendJson(res, 404, { error: 'Directory not found' })
            return
        }

        const statusMap = await getGitStatusMap(configFolder)
        const folderStatuses = new Map()
        for (const [candidate, status] of statusMap) {
            const segments = candidate.split('/')
            for (let i = 1; i < segments.length; i += 1) {
                const folder = segments.slice(0, i).join('/')
                if (!folderStatuses.has(folder)) folderStatuses.set(folder, [])
                folderStatuses.get(folder).push(status)
            }
        }
        const result = await Promise.all(entries.map(async (entry) => {
            const entryType = entry.isDirectory() ? 'directory' : 'file'
            const relPath = subPath ? `${subPath}/${entry.name}` : entry.name
            const normalizedPath = toPosix(relPath)
            const absolutePath = path.join(target, entry.name)
            let modifiedAt = null
            let sizeBytes = null
            try {
                const stat = await fs.promises.stat(absolutePath)
                modifiedAt = stat.mtime.toISOString()
                sizeBytes = stat.size
            } catch { /* listing remains useful if stat fails */ }
            return {
                name: entry.name,
                path: normalizedPath,
                type: entryType,
                isSymbolicLink: entry.isSymbolicLink(),
                sizeBytes,
                webPath: `/${normalizedPath.split('/').map((part) => encodeURIComponent(part)).join('/')}`,
                mimeType: entryType === 'directory' ? 'inode/directory' : getMimeTypeForPath(entry.name),
                modifiedAt,
                gitStatus: entryType === 'directory'
                    ? folderStatusFromMap(folderStatuses.get(normalizedPath) || [])
                    : (statusMap.get(normalizedPath) || 'clean'),
                cwdRelativePath: toRelativePosix(file.path('$cwd'), absolutePath)
            }
        }))
        sendJson(res, 200, result)
    })

    return true
}
