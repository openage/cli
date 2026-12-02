export const detectTestType = (document) => {
    if (!document || typeof document !== 'object' || Array.isArray(document)) return null

    if (Object.hasOwn(document, 'type')) {
        return document.type === 'page' || document.type === 'api' ? document.type : null
    }

    if (document.request && typeof document.request === 'object' && !Array.isArray(document.request)) return 'api'

    return null
}
