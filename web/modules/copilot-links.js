const fileAreas = new Map([
    ['$content', { section: 'data', root: '$content' }],
    ['data', { section: 'data', root: '$content' }],
    ['$specs', { section: 'specs', root: '$specs' }],
    ['specs', { section: 'specs', root: '$specs' }],
    ['assets', { section: 'assets', root: 'assets' }],
    ['scripts', { section: '', root: '' }]
])

export const resolveCopilotWorkspaceLink = (candidate) => {
    let filePath = String(candidate || '').trim().replace(/\\/g, '/')
    while (filePath.startsWith('./')) filePath = filePath.slice(2)
    const hasControlCharacter = [...filePath].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
    if (!filePath || filePath.startsWith('/') || hasControlCharacter || /[?#]/.test(filePath)) return null

    const segments = filePath.split('/')
    if (segments.some((segment) => !segment || segment === '.' || segment === '..')) return null
    const areaName = segments[0].toLowerCase()
    const area = fileAreas.get(areaName)
    if (!area || segments.length < 2 || !segments.at(-1).includes('.')) return null
    const extension = segments.at(-1).slice(segments.at(-1).lastIndexOf('.') + 1).toLowerCase()
    if (['data', '$content', 'specs', '$specs'].includes(areaName) && extension !== 'json') return null
    if (areaName === 'scripts') {
        const normalizedFilePath = `${areaName}/${segments.slice(1).join('/')}`
        return {
            href: `/api/file?${new URLSearchParams({ path: normalizedFilePath }).toString()}`,
            opensNewTab: true
        }
    }

    const targetPath = `${area.root}/${segments.slice(1).join('/')}`
    const route = new URLSearchParams({ section: area.section, path: targetPath })
    return { href: `#${route.toString()}`, opensNewTab: false }
}
