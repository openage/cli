export const readJsonBody = (req, maxLen = 200000) => new Promise((resolve, reject) => {
    const chunks = []
    let bodyBytes = 0
    let exceedsLimit = false
    req.on('data', (chunk) => {
        if (exceedsLimit) return
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        bodyBytes += buffer.length
        if (bodyBytes > maxLen) {
            exceedsLimit = true
            chunks.length = 0
            const error = new Error('Request body exceeds the allowed size limit.')
            error.statusCode = 413
            reject(error)
            return
        }
        chunks.push(buffer)
    })
    req.on('end', () => {
        if (exceedsLimit) return
        try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
        } catch (error) {
            reject(error)
        }
    })
    req.on('error', (error) => {
        if (!exceedsLimit) reject(error)
    })
})

export const sendJson = (res, statusCode, payload) => {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(payload))
}
