import { renderExamples } from './templates.js'
import { copyText, buildAbsoluteUrl, getFileIcon, escapeHtml } from './utils.js'
import { createDiffViewer } from './diff-viewer.js'
import { tablerIcon } from './tabler-icons.js'

const renderGitDiff = (source) => String(source || '').split(/\r?\n/).map((line) => {
    let kind = 'context'
    if (/^\+\+\+|^---/.test(line)) kind = 'file'
    else if (/^\+/.test(line)) kind = 'added'
    else if (/^-/.test(line)) kind = 'removed'
    else if (/^@@/.test(line)) kind = 'hunk'
    else if (/^(diff --git|index |new file mode|deleted file mode|similarity index)/.test(line)) kind = 'meta'
    return `<span class="git-diff-line git-diff-line--${kind}">${escapeHtml(line) || '&nbsp;'}</span>`
}).join('')

const testPlanIcon = tablerIcon('beaker')
const tabListIcon = tablerIcon('list-selection')
const imageExtensions = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico'])
const isImagePath = (value) => imageExtensions.has(`.${String(value || '').split('.').pop().toLowerCase()}`)

const renderDocumentationMarkdown = (markdown, documentPath) => {
    const resolveTarget = (target) => {
        if (/^https?:\/\//i.test(target)) return { href: target, external: true }
        if (target.startsWith('#')) return { href: `#${encodeURIComponent(target.slice(1))}` }
        if (!target || target.startsWith('/')) return null

        const [targetPath, hash = ''] = target.split('#', 2)
        const rootSegments = ['docs', ...String(documentPath || '').split('/').slice(0, -1).filter(Boolean)]
        for (const segment of targetPath.replaceAll('\\', '/').split('/')) {
            if (!segment || segment === '.') continue
            if (segment === '..') {
                if (!rootSegments.length) return null
                rootSegments.pop()
            } else rootSegments.push(segment)
        }
        const resolvedPath = rootSegments.join('/')
        const suffix = hash ? `#${encodeURIComponent(hash)}` : ''
        if (resolvedPath.startsWith('docs/')) {
            const docsPath = resolvedPath.slice('docs/'.length)
            if (docsPath.toLowerCase().endsWith('.md')) return { href: `/api/docs?${new URLSearchParams({ path: docsPath })}${suffix}`, documentPath: docsPath }
            return { href: `/${resolvedPath.split('/').map(encodeURIComponent).join('/')}${suffix}` }
        }
        return { href: `/${rootSegments.map(encodeURIComponent).join('/')}${suffix}` }
    }

    const renderInline = (value) => {
        const fragments = []
        const store = (html) => `\u0000${fragments.push(html) - 1}\u0000`
        let source = String(value || '')
            .replace(/`([^`]+)`/g, (_match, code) => store(`<code>${escapeHtml(code)}</code>`))
            .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g, (_match, alt, target) => {
                const resolved = resolveTarget(target)
                if (!resolved) return alt
                return store(`<img src="${escapeHtml(resolved.href)}" alt="${escapeHtml(alt)}" loading="lazy">`)
            })
            .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g, (_match, label, target) => {
                const resolved = resolveTarget(target)
                if (!resolved) return label
                const external = resolved.external ? ' target="_blank" rel="noopener noreferrer"' : ''
                const document = resolved.documentPath ? ` data-docs-file="${escapeHtml(resolved.documentPath)}"` : ''
                return store(`<a href="${escapeHtml(resolved.href)}"${external}${document}>${escapeHtml(label)}</a>`)
            })

        source = escapeHtml(source)
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/__([^_]+)__/g, '<strong>$1</strong>')
            .replace(/~~([^~]+)~~/g, '<del>$1</del>')
            .replace(/(^|\s)\*([^*\s][^*]*?)\*(?=\s|$|[.,!?])/g, '$1<em>$2</em>')
            .replace(/(^|\s)_([^_\s][^_]*?)_(?=\s|$|[.,!?])/g, '$1<em>$2</em>')
            .replace(/\u0000(\d+)\u0000/g, (_match, index) => fragments[Number(index)] || '')
        return source
    }

    const lines = String(markdown || '').replace(/^\uFEFF/, '').split(/\r?\n/)
    const blocks = []
    let paragraph = []
    let list = null
    let code = null
    let headingIds = new Set()
    const flushParagraph = () => {
        if (paragraph.length) blocks.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`)
        paragraph = []
    }
    const flushList = () => {
        if (!list) return
        const tag = list.ordered ? 'ol' : 'ul'
        blocks.push(`<${tag}>${list.items.map((item) => `<li${item.indent ? ` style="margin-left:${Math.min(8, Math.floor(item.indent / 2)) * 1.1}rem"` : ''}>${renderInline(item.text)}</li>`).join('')}</${tag}>`)
        list = null
    }
    const flushCode = () => {
        if (!code) return
        const language = /^[a-z0-9_-]+$/i.test(code.language) ? ` class="language-${escapeHtml(code.language)}"` : ''
        blocks.push(`<pre><code${language}>${escapeHtml(code.lines.join('\n'))}</code></pre>`)
        code = null
    }
    const splitTableRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
    const isTableDivider = (line) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]
        const fence = line.match(/^\s*```\s*([a-z0-9_-]*)\s*$/i)
        if (code) {
            if (fence) flushCode()
            else code.lines.push(line)
            continue
        }
        if (fence) {
            flushParagraph()
            flushList()
            code = { language: fence[1] || '', lines: [] }
            continue
        }

        const heading = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/)
        if (heading) {
            flushParagraph()
            flushList()
            const label = heading[2].replace(/[`*_~]/g, '').trim()
            let slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section'
            const baseSlug = slug
            let suffix = 2
            while (headingIds.has(slug)) slug = `${baseSlug}-${suffix++}`
            headingIds.add(slug)
            const level = Number(heading[1].length)
            blocks.push(`<h${level} id="${slug}">${renderInline(heading[2])}</h${level}>`)
            continue
        }

        if (line.includes('|') && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
            flushParagraph()
            flushList()
            const headers = splitTableRow(line)
            index += 2
            const rows = []
            while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
                rows.push(splitTableRow(lines[index]))
                index += 1
            }
            index -= 1
            blocks.push(`<div class="docs-markdown-table-wrap"><table><thead><tr>${headers.map((cell) => `<th>${renderInline(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((_cell, cellIndex) => `<td>${renderInline(row[cellIndex] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)
            continue
        }

        const listItem = line.match(/^(\s*)([-*+]|\d+\.)\s+(.+)$/)
        if (listItem) {
            flushParagraph()
            const ordered = /^\d/.test(listItem[2])
            if (list && list.ordered !== ordered) flushList()
            if (!list) list = { ordered, items: [] }
            list.items.push({ indent: listItem[1].replaceAll('\t', '    ').length, text: listItem[3] })
            continue
        }

        if (/^\s*>\s?/.test(line)) {
            flushParagraph()
            flushList()
            blocks.push(`<blockquote><p>${renderInline(line.replace(/^\s*>\s?/, ''))}</p></blockquote>`)
            continue
        }
        if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
            flushParagraph()
            flushList()
            blocks.push('<hr>')
            continue
        }
        if (!line.trim()) {
            flushParagraph()
            flushList()
            continue
        }
        flushList()
        paragraph.push(line.trim())
    }
    flushParagraph()
    flushList()
    flushCode()
    return blocks.join('')
}

export const createContentUi = ({ mainContent, cardCommands, commandIcons, onUseCommand, onNavigate, onRunSpecCommand, onAddLocalPath, isPinned, onTogglePin }) => {
    const sectionTemplateCache = new Map()
    let directoryRenderVersion = 0
    let fileWatchTimer = null
    let fileWatchVersion = 0
    let activeSelectionVersion = 0
    let explorerTabs = []
    let activeExplorerTab = ''
    let activeWorkspaceContext = null
    let unregisterCopilotChatView = null
    const detachedFileContextsByChat = new Map()
    const isFileContextDetached = (path, chatId) => detachedFileContextsByChat.get(chatId)?.has(path) || false
    const setFileContextDetached = (path, chatId, detached) => {
        if (!detachedFileContextsByChat.has(chatId)) detachedFileContextsByChat.set(chatId, new Set())
        const paths = detachedFileContextsByChat.get(chatId)
        if (detached) paths.add(path)
        else paths.delete(path)
    }
    try {
        const savedTabs = JSON.parse(localStorage.getItem('oa.explorer.tabs') || '{}')
        explorerTabs = Array.isArray(savedTabs.tabs) ? savedTabs.tabs : []
        activeExplorerTab = savedTabs.active || ''
    } catch { /* use an empty tab strip */ }
    let settingsMeta = null
    let specRunResults = {}
    try { specRunResults = JSON.parse(localStorage.getItem('oa.spec.lastRuns') || '{}') } catch { /* ignore invalid saved results */ }
    let remoteSyncLogs = {}
    try {
        const savedLogs = JSON.parse(localStorage.getItem('oa.remote.syncLogs') || '{}')
        remoteSyncLogs = savedLogs && typeof savedLogs === 'object' && !Array.isArray(savedLogs) ? savedLogs : {}
    } catch { /* ignore invalid saved results */ }

    const renderRemoteSyncLogs = (targetPath) => {
        const storedLogs = remoteSyncLogs[String(targetPath || '').replace(/\\/g, '/')]
        const logs = Array.isArray(storedLogs) ? storedLogs : []
        if (!logs.length) return '<p class="summary">No remote push or pull activity yet.</p>'
        return `<ol class="remote-sync-log-list">${logs.slice().reverse().map((entry) => {
            const details = entry.details && Object.keys(entry.details).length
                ? `<pre>${escapeHtml(JSON.stringify(entry.details, null, 2))}</pre>`
                : ''
            return `<li class="remote-sync-log-entry${entry.ok ? ' is-success' : ' is-failure'}"><header><strong>${escapeHtml(entry.action)} ${entry.ok ? 'completed' : 'failed'}</strong><time>${escapeHtml(new Date(entry.at).toLocaleString())}</time></header><p>${escapeHtml(entry.summary)}</p>${details}</li>`
        }).join('')}</ol>`
    }

    const recordRemoteSyncLog = (targetPath, action, result) => {
        const key = String(targetPath || '').replace(/\\/g, '/')
        const ok = Boolean(result?.ok)
        const existingLogs = Array.isArray(remoteSyncLogs[key]) ? remoteSyncLogs[key] : []
        const details = ok
            ? action === 'pull'
                ? { pulledAt: result.pulledAt, version: result.version }
                : { pushedAt: result.pushedAt, mapping: result.mapping }
            : { error: result?.error, schemaFile: result?.schemaFile, errors: result?.errors }
        remoteSyncLogs[key] = [...existingLogs, {
            action,
            at: new Date().toISOString(),
            ok,
            summary: ok
                ? action === 'pull' ? 'Remote file pulled and merge base saved.' : 'Local file pushed to the remote.'
                : String(result?.error || `Remote ${action} failed.`),
            details: Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined))
        }].slice(-50)
        try { localStorage.setItem('oa.remote.syncLogs', JSON.stringify(remoteSyncLogs)) } catch { /* logs remain available for this session */ }
    }

    const normalizeSpecPath = (value) => String(value || '').replace(/\\/g, '/').replace(/^\$specs\//, '').replace(/^\.\/specs\//, '').replace(/^specs\//, '')
    const specPathFromCommand = (command) => {
        const match = String(command || '').match(/(?:\.\/)?specs[\\/]([^\s"']+\.json)/i)
        return match ? normalizeSpecPath(match[1]) : ''
    }

    const buildSpecCurlCommand = async (source) => {
        let spec
        try {
            spec = JSON.parse(String(source || '').replace(/^\uFEFF/, ''))
        } catch {
            throw new Error('Save or correct the specification JSON before copying cURL.')
        }

        const contextResponse = await fetch('/$context')
        if (!contextResponse.ok) throw new Error('Unable to load the current context.')
        const context = await contextResponse.json()
        const promptedValues = new Map()
        const getPath = (root, path) => path.split('.').reduce((value, key) => value?.[key], root)
        const promptForValue = (expression) => {
            if (promptedValues.has(expression)) return promptedValues.get(expression)
            const isBody = expression === 'body'
            const entered = window.prompt(`Enter ${expression}${isBody ? ' as JSON' : ''} for this cURL command:`)
            if (entered == null) throw new Error('cURL copy cancelled.')
            let value = entered
            if (isBody) {
                try { value = JSON.parse(entered) } catch { throw new Error('The request body must be valid JSON.') }
            }
            promptedValues.set(expression, value)
            return value
        }
        const resolveExpression = (expression) => {
            const key = expression.trim()
            if (/^context\.[A-Za-z0-9_$.-]+$/.test(key)) {
                const value = getPath(context, key.slice('context.'.length))
                if (value == null || typeof value === 'object') throw new Error(`Context variable {{${key}}} has no scalar value.`)
                return value
            }
            if (/^[A-Za-z_$][A-Za-z0-9_.$-]*$/.test(key)) return promptForValue(key)
            throw new Error(`Unsupported template {{${key}}}. Resolve it in the spec before copying cURL.`)
        }
        const resolveServiceUrl = (serviceCode) => {
            const configured = getPath(context.settings || {}, `services.${serviceCode}`)
                || context.application?.services?.find((item) => item?.code === serviceCode)
                || context.organization?.services?.find((item) => item?.code === serviceCode)
                || context.tenant?.services?.find((item) => item?.code === serviceCode)
            const url = typeof configured === 'string' ? configured : configured?.url
            return context.settings?.service?.root || url
        }
        const resolveString = (value) => String(value).replace(/\$\{([A-Za-z0-9_.-]+)\}|{{\s*([^{}]+?)\s*}}/g, (match, service, expression) => {
            if (service) {
                const baseUrl = resolveServiceUrl(service)
                if (!baseUrl) throw new Error(`Service URL for \${${service}} is not configured in the current context.`)
                return String(baseUrl).replace(/\/+$/, '')
            }
            return String(resolveExpression(expression))
        })
        const resolveNode = (value) => {
            if (typeof value === 'string') {
                const exact = value.match(/^{{\s*([^{}]+?)\s*}}$/)
                if (exact) return resolveExpression(exact[1])
                return resolveString(value)
            }
            if (Array.isArray(value)) return value.map(resolveNode)
            if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, resolveNode(child)]))
            return value
        }

        const request = spec?.request
        if (!request?.url) throw new Error('The specification does not define a request URL.')
        const url = resolveString(request.url)
        const method = String(request.method || 'GET').toUpperCase()
        const headers = resolveNode(request.headers || {})
        const bodySource = request.body ?? request.data
        const body = bodySource == null ? undefined : resolveNode(bodySource)
        const shellQuote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`
        const lines = ['curl', '--request', shellQuote(method), shellQuote(url)]
        Object.entries(headers).forEach(([name, value]) => {
            const header = `${name}: ${String(value)}`
            if (/[\r\n]/.test(header)) throw new Error(`Header ${name} contains a line break and cannot be copied safely.`)
            lines.push('--header', shellQuote(header))
        })
        if (body !== undefined) lines.push('--data-raw', shellQuote(typeof body === 'string' ? body : JSON.stringify(body)))
        return lines.join(' ')
    }

    const renderSpecRunResult = (result) => {
        if (!result) return '<p class="summary">No test run recorded yet. Run Test or Validate for this specification.</p>'
        const passed = Number(result.code) === 0
        const stripAnsi = (text) => String(text || '').replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g, '')
        const stdout = stripAnsi(result.stdout).trim()
        const stderr = stripAnsi(result.stderr).trim()
        const outputLines = stdout.split(/\r?\n/)
        const resultHeading = outputLines.findIndex((line) => /^\s*Result\s*$/i.test(line))
        let resultTable = ''
        let outputDetails = stdout
        if (resultHeading >= 0) {
            const parsedRows = outputLines.slice(resultHeading + 1).map((line) => line.trim()).filter((line) => /[|│]/.test(line)).map((line) => line.split(/[|│]/).slice(1, -1).map((cell) => cell.trim())).filter((cells) => cells.length >= 4 && cells.some(Boolean))
            const headers = parsedRows.find((cells) => /^result$/i.test(cells[0]))
            const rows = parsedRows.filter((cells) => cells !== headers && /(?:PASS|FAIL|UNKNOWN)/i.test(cells[0]))
            if (headers && rows.length) {
                resultTable = `<section class="spec-run-output spec-run-validations"><h4>Validation results</h4><div class="spec-run-table-wrap"><table><thead><tr>${headers.slice(0, 4).map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map((cells) => `<tr class="${/PASS/i.test(cells[0]) ? 'is-pass' : /FAIL/i.test(cells[0]) ? 'is-fail' : 'is-unknown'}">${cells.slice(0, 4).map((cell, index) => `<td>${index === 0 ? `<strong>${escapeHtml(cell)}</strong>` : escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`
                outputDetails = outputLines.slice(0, resultHeading).join('\n').trim()
            }
        }
        const responseJson = result.responseData !== undefined
            ? `<section class="spec-run-output spec-run-response-json"><h4>Server response data</h4><pre>${escapeHtml(JSON.stringify(result.responseData, null, 2))}</pre></section>`
            : ''
        return `<div class="spec-run-result ${passed ? 'is-success' : 'is-failure'}"><p><strong>${passed ? 'Passed' : 'Failed'}</strong><time>${escapeHtml(new Date(result.at).toLocaleString())}</time></p><div class="spec-run-command"><span>Command</span><code>${escapeHtml(result.command || '')}</code></div>${responseJson}${resultTable}${outputDetails ? `<section class="spec-run-output"><h4>${resultTable ? 'Response details' : 'Output'}</h4><pre>${escapeHtml(outputDetails)}</pre></section>` : ''}${stderr ? `<section class="spec-run-output spec-run-stderr"><h4>Error output</h4><pre>${escapeHtml(stderr)}</pre></section>` : ''}${!stdout && !stderr ? `<p class="summary">Command exited with code ${escapeHtml(result.code)}.</p>` : ''}</div>`
    }

    const loadSettingsMeta = async () => {
        if (settingsMeta) return settingsMeta
        settingsMeta = {}
        try {
            const res = await fetch('/api/config-metadata')
            if (res.ok) {
                const body = await res.json()
                const list = body.data || []
                list.forEach((item) => {
                    if (!item.code) return
                    settingsMeta[item.code] = {
                        label: item.message || item.code,
                        type: item.type === 'list' ? 'options' : (item.type === 'confirm' ? 'boolean' : item.type),
                        options: (item.choices || []).map((c) => (typeof c === 'object' ? c : { name: c, value: c }))
                    }
                })
            }
        } catch {
            // ignore
        }
        return settingsMeta
    }

    const loadSectionTemplate = async (sectionName) => {
        if (sectionTemplateCache.has(sectionName)) {
            return sectionTemplateCache.get(sectionName)
        }

        const res = await fetch(`/htmls/sections/${sectionName}.html`)
        if (!res.ok) {
            throw new Error(`Unable to load section template: ${sectionName}`)
        }

        const html = await res.text()
        sectionTemplateCache.set(sectionName, html)
        return html
    }

    const renderSectionTemplate = async (sectionName, placeholders = {}) => {
        let template = await loadSectionTemplate(sectionName)
        Object.entries(placeholders).forEach(([key, value]) => {
            const token = `{{${key}}}`
            template = template.split(token).join(value ?? '')
        })
        return template
    }

    const getGitStatusGlyph = (status) => {
        const value = String(status || 'clean').toLowerCase()
        const icon = {
            clean: 'check',
            staged: 'check-all',
            modified: 'edit',
            untracked: 'new-file',
            'staged+modified': 'circle-filled'
        }[value] || 'info'
        return tablerIcon(icon, 'git-status-icon')
    }

    const buildCommandCards = () => {
        return cardCommands.map((cmd, index) => {
            const detailsId = `card-detail-${index}`
            return `
              <article class="command-card">
                <button type="button" class="command-card-toggle" data-toggle-details="${detailsId}" aria-expanded="false" aria-controls="${detailsId}">
                  <span class="command-icon" aria-hidden="true">${commandIcons[cmd.name] || '\\u25A1'}</span>
                  <span class="command-head">
                    <strong>${escapeHtml(cmd.title)}</strong>
                    <span>${escapeHtml(cmd.overview)}</span>
                  </span>
                </button>
                <div id="${detailsId}" class="command-details" hidden>
                  <div class="section"><h3>Key Concepts</h3><ul class="content-list">${cmd.keyConcepts.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>
                  <div class="section"><h3>Options</h3><ul class="content-list">${cmd.options.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>
                  <div class="section"><h3>Examples</h3><ul class="content-list example-list">${renderExamples(cmd.examples, escapeHtml)}</ul></div>
                </div>
              </article>
            `
        }).join('')
    }

    const renderHome = async (contextData = {}, gitSummary = {}) => {
        const session = contextData.session || {}
        const homeStatus = `
                    <section class="home-status" aria-label="Current status">
                        <div><span>Session</span><strong>${escapeHtml(session.status || 'Unknown')}</strong><small>${escapeHtml(session.remainingMs != null ? `${Math.max(0, Math.floor(session.remainingMs / 1000))}s remaining` : 'Remaining time unavailable')}</small></div>
                        <div><span>Workspace</span><strong>${escapeHtml(contextData.tenant || 'No tenant')}</strong><small>${escapeHtml(String(contextData.env || 'prod').toUpperCase())} environment</small></div>
                        <div><span>Current User</span><strong>${escapeHtml(contextData.user || 'Not signed in')}</strong><small>${escapeHtml(contextData.role || 'No role')}</small></div>
                        <div><span>Git</span><strong>${escapeHtml(gitSummary.branch || 'Unavailable')}</strong><small>${escapeHtml(`${gitSummary.totalChanged ?? 0} changed, ${gitSummary.stagedCount ?? 0} staged`)}</small></div>
                    </section>
                `
        mainContent.innerHTML = await renderSectionTemplate('overview', {
            COMMAND_CARDS: buildCommandCards(),
            HOME_STATUS: homeStatus
        })

        mainContent.onclick = async (event) => {
            const homeNav = event.target.closest('[data-home-nav]')
            if (homeNav) {
                onNavigate?.(homeNav.dataset.homeNav)
                return
            }
            const useBtn = event.target.closest('[data-use-example]')
            if (useBtn) {
                onUseCommand(useBtn.dataset.useExample)
                return
            }

            const copyBtn = event.target.closest('[data-copy-example]')
            if (copyBtn) {
                await copyText(copyBtn.dataset.copyExample, copyBtn)
                return
            }

            const toggle = event.target.closest('[data-toggle-details]')
            if (!toggle) return

            const details = document.getElementById(toggle.dataset.toggleDetails)
            if (!details) return

            const isExpanded = toggle.getAttribute('aria-expanded') === 'true'
            const allToggles = mainContent.querySelectorAll('[data-toggle-details]')
            allToggles.forEach((item) => {
                const itemDetails = document.getElementById(item.dataset.toggleDetails)
                const card = item.closest('.command-card')
                if (!itemDetails || !card) return
                item.setAttribute('aria-expanded', 'false')
                itemDetails.hidden = true
                card.classList.remove('is-open')
            })

            if (!isExpanded) {
                toggle.setAttribute('aria-expanded', 'true')
                details.hidden = false
                toggle.closest('.command-card').classList.add('is-open')
            }
        }
    }

    const renderDirectoryContent = async (path, entries, onOpenFolder, onOpenCrumb, onRefreshNav, metaSupport = {}) => {
        const renderVersion = ++directoryRenderVersion
        unregisterCopilotChatView?.()
        unregisterCopilotChatView = null
        activeWorkspaceContext = null
        const stopFileWatch = () => {
            clearTimeout(fileWatchTimer)
            fileWatchTimer = null
            fileWatchVersion += 1
        }
        stopFileWatch()
        const folderWebPath = `/${path || ''}`.replace(/\/+$/, '') || '/'
        const isMetaEnabled = Boolean(metaSupport.enabled)
        const rootKind = metaSupport.section === 'specs' ? 'specs' : metaSupport.section === 'assets' ? 'assets' : 'content'
        let activeFolderContents = entries
        let activeActionBarHtml = ''
        let activeTabActionsHtml = ''
        let generatedCurlCommand = ''
        let activeCopilotSkills = []
        let activeCopilotSkillsError = ''
        let activeRemoteListing = rootKind === 'content' && metaSupport.loadRemoteDirectory
            ? await metaSupport.loadRemoteDirectory(path)
            : null

        const getCommandsForEntry = (entry) => {
            const rel = String(entry?.cwdRelativePath || '').trim()
            const localArg = rel ? ` --local ./${rel}` : ''
            if (rootKind === 'specs') {
                return {
                    primary: `oa test --json${localArg}`,
                    secondary: `oa test${localArg}`
                }
            }
            return {
                primary: `oa pull${localArg}`,
                secondary: `oa push${localArg}`
            }
        }

        const activeSpecFiles = []
        if (rootKind === 'specs') {
            const visited = new Set()
            let foldersToScan = [{ path: path || '$specs', entries }]
            while (foldersToScan.length) {
                const nextFolders = []
                for (let offset = 0; offset < foldersToScan.length; offset += 8) {
                    const batch = foldersToScan.slice(offset, offset + 8).filter(({ path: folderPath }) => {
                        const key = String(folderPath || '$specs').replace(/\/$/, '')
                        if (visited.has(key)) return false
                        visited.add(key)
                        return true
                    })
                    const batchResults = await Promise.all(batch.map(async ({ path: folderPath, entries: cachedEntries }) => {
                        const key = String(folderPath || '$specs').replace(/\/$/, '')
                        const folderEntries = cachedEntries || await metaSupport.loadEntries?.(folderPath)
                        const nestedPaths = []
                        for (const item of folderEntries || []) {
                            const itemPath = `${key}/${item.name}`
                            if (item.type === 'directory') {
                                nestedPaths.push(itemPath)
                            } else if (item.name?.toLowerCase().endsWith('.json')) {
                                const specPath = normalizeSpecPath(item.cwdRelativePath || itemPath)
                                activeSpecFiles.push({ path: itemPath, specPath, cwdRelativePath: item.cwdRelativePath || `specs/${specPath}` })
                            }
                        }
                        return nestedPaths.map((nestedPath) => ({ path: nestedPath }))
                    }))
                    nextFolders.push(...batchResults.flat())
                }
                foldersToScan = nextFolders
            }
        }
        const getSpecFolderCounts = () => {
            const counts = { passing: 0, failed: 0, notStarted: 0 }
            activeSpecFiles.forEach(({ specPath }) => {
                const result = specRunResults[specPath]
                if (!result) counts.notStarted++
                else if (Number(result.code) === 0) counts.passing++
                else counts.failed++
            })
            return counts
        }
        const renderSpecFolderSummary = () => {
            const counts = getSpecFolderCounts()
            return `<div class="spec-folder-run-summary" data-spec-folder-summary aria-label="Last test status"><div><strong>${counts.passing}</strong><span>Passing</span></div><div><strong>${counts.failed}</strong><span>Failed</span></div><div><strong>${counts.notStarted}</strong><span>Not started</span></div></div>`
        }

        const getSelectedRowClass = (selectedPath, rowPath) => (selectedPath && selectedPath === rowPath ? ' is-selected' : '')

        const folderSummary = {
            type: 'directory',
            name: path ? path.split('/').filter(Boolean).at(-1) : (rootKind === 'specs' ? '$specs' : rootKind === 'assets' ? 'assets' : '$content'),
            path,
            webPath: folderWebPath,
            gitStatus: 'clean',
            cwdRelativePath: '',
            fileCount: entries.filter((entry) => entry.type === 'file').length
        }
        const saveExplorerTabs = () => {
            try { localStorage.setItem('oa.explorer.tabs', JSON.stringify({ tabs: explorerTabs, active: activeExplorerTab })) } catch { /* tabs remain for this session */ }
        }
        const getExplorerTabLabel = (tab) => tab.type === 'file' ? tab.path || tab.title : tab.title
        const getExplorerTabParts = (tab) => {
            if (tab.type !== 'file') return { name: tab.title, folder: '' }
            const parts = String(tab.path || tab.title || '').split(/[\\/]+/).filter(Boolean)
            return { name: parts.pop() || tab.title, folder: parts.join('/') }
        }
        const renderTabStrip = () => {
            const strip = mainContent.querySelector('[data-explorer-tabbar]')
            if (!strip) return
            const renderTab = (tab) => {
                const label = getExplorerTabLabel(tab)
                const { name, folder } = getExplorerTabParts(tab)
                return `<div class="explorer-tab${tab.id === activeExplorerTab ? ' is-active' : ''}${tab.pinned ? ' is-pinned' : ''}" role="presentation"><button type="button" role="tab" aria-selected="${tab.id === activeExplorerTab}" class="explorer-tab-select" data-tab-select="${escapeHtml(tab.id)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><span class="explorer-tab-icon" aria-hidden="true">${tab.section === 'specs' ? testPlanIcon : tab.type === 'directory' ? tablerIcon('folder') : getFileIcon(tab.title)}</span><span class="explorer-tab-label"><span class="explorer-tab-title">${escapeHtml(name)}</span>${folder ? `<span class="explorer-tab-folder">${escapeHtml(folder)}</span>` : ''}</span></button><button type="button" class="explorer-tab-pin" data-tab-pin="${escapeHtml(tab.id)}" aria-label="${tab.pinned ? 'Unpin' : 'Pin'}" title="${tab.pinned ? 'Unpin tab' : 'Keep tab open'}">${tablerIcon(tab.pinned ? 'pinned' : 'pin')}</button><button type="button" class="explorer-tab-close" data-tab-close="${escapeHtml(tab.id)}" aria-label="Close ${escapeHtml(label)}">${tablerIcon('close')}</button></div>`
            }
            const renderTabMenuItem = (tab) => {
                const label = getExplorerTabLabel(tab)
                return `<button type="button" role="menuitem" data-tab-select="${escapeHtml(tab.id)}"><span aria-hidden="true">${tab.section === 'specs' ? testPlanIcon : tab.type === 'directory' ? tablerIcon('folder') : getFileIcon(tab.title)}</span>${escapeHtml(label)}${tab.pinned ? tablerIcon('pinned') : ''}</button>`
            }
            strip.innerHTML = `<div class="explorer-tabs${explorerTabs.length > 4 ? ' is-crowded' : ''}" role="tablist" aria-label="Open files and folders">${explorerTabs.map(renderTab).join('')}</div><button type="button" class="explorer-tab-add" data-tab-add aria-label="New tab" title="New tab">${tablerIcon('add')}</button><details class="explorer-tab-list"><summary aria-label="List open files" title="List open files">${tabListIcon}</summary><div role="menu">${explorerTabs.map(renderTabMenuItem).join('') || '<span class="explorer-tab-list-empty">No open files</span>'}</div></details>`
            strip.querySelector('.explorer-tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
        const renderActionBar = () => {
            const toolbar = mainContent.querySelector('[data-explorer-toolbar]')
            if (toolbar) toolbar.innerHTML = activeActionBarHtml
        }
        const updateExplorerTab = (entry) => {
            const tabPath = entry.path || ''
            let tab = explorerTabs.find((item) => item.id === activeExplorerTab)
            if (!tab || tab.pinned) {
                tab = { id: `${rootKind}:${tabPath}:${Date.now()}`, path: tabPath, section: rootKind, type: entry.type, title: entry.name || tabPath || (rootKind === 'specs' ? '$specs' : rootKind === 'assets' ? 'assets' : '$content'), pinned: false }
                explorerTabs.push(tab)
                activeExplorerTab = tab.id
            } else {
                Object.assign(tab, { path: tabPath, section: rootKind, type: entry.type, title: entry.name || tabPath || (rootKind === 'specs' ? '$specs' : rootKind === 'assets' ? 'assets' : '$content') })
            }
            saveExplorerTabs()
            renderTabStrip()
        }

        const renderRows = (selectedPath = '') => {
            return entries.map((entry) => {
                const nextPath = path ? `${path}/${entry.name}` : entry.name
                if (entry.type === 'directory') {
                    return `
                      <article class="dir-row card is-directory-card${getSelectedRowClass(selectedPath, nextPath)}" data-select-path="${escapeHtml(nextPath)}" data-entry-type="directory" data-web-path="${escapeHtml(entry.webPath || '')}" data-git-status="${escapeHtml(entry.gitStatus || 'clean')}" data-cwd-relative="${escapeHtml(entry.cwdRelativePath || '')}">
                        <div class="file-row-main">
                          <span class="file-icon folder-icon" aria-hidden="true">${tablerIcon('folder')}</span>
                          <button type="button" class="folder-open-link" data-open-path="${escapeHtml(nextPath)}">${escapeHtml(entry.name)}</button>
                        </div>
                        <div class="file-actions">
                          <span class="icon-btn git-status status-${escapeHtml(entry.gitStatus || 'clean')}" title="Git: ${escapeHtml(entry.gitStatus || 'clean')}" aria-label="Git status">${getGitStatusGlyph(entry.gitStatus)}</span>
                        </div>
                      </article>
                    `
                }

                return `
                  <article class="dir-row card is-file${getSelectedRowClass(selectedPath, nextPath)}" data-select-path="${escapeHtml(nextPath)}" data-entry-type="file" data-web-path="${escapeHtml(entry.webPath || '')}" data-git-status="${escapeHtml(entry.gitStatus || 'clean')}" data-cwd-relative="${escapeHtml(entry.cwdRelativePath || '')}">
                    <div class="file-row-main">
                      <span class="file-icon">${getFileIcon(entry.name)}</span>
                      <a class="file-name file-link" href="${escapeHtml(entry.webPath || '#')}" title="Open ${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</a>
                    </div>
                    <div class="file-actions">
                      <span class="icon-btn git-status status-${escapeHtml(entry.gitStatus || 'clean')}" title="Git: ${escapeHtml(entry.gitStatus || 'clean')}" aria-label="Git status">${getGitStatusGlyph(entry.gitStatus)}</span>
                    </div>
                  </article>
                `
            }).join('')
        }

        const rootMeta = isMetaEnabled && metaSupport.payload
            ? metaSupport.payload
            : (isMetaEnabled && metaSupport.loadMeta ? await metaSupport.loadMeta(path || (rootKind === 'specs' ? '$specs' : rootKind === 'assets' ? 'assets' : '$content')) : null)

        const loadSkillsForEntry = async (entry) => {
            activeCopilotSkills = []
            activeCopilotSkillsError = ''
            if (!metaSupport.loadCopilotSkills) return
            try {
                activeCopilotSkills = await metaSupport.loadCopilotSkills({
                    path: entry.path || path,
                    type: entry.type || 'directory',
                    section: metaSupport.section
                })
            } catch (error) {
                activeCopilotSkillsError = error?.message || 'Unable to load folder skills.'
            }
        }
        await loadSkillsForEntry({ path: path || (rootKind === 'specs' ? '$specs' : rootKind === 'assets' ? 'assets' : '$content'), type: 'directory' })

        // Directory summaries may perform many asynchronous reads (notably the
        // recursive Specs test-status scan). A slower earlier navigation must
        // never replace the view for the user's latest selection.
        if (renderVersion !== directoryRenderVersion) return

        const renderDetails = (entry, metaPayload, diffText = '', fileCount = null, fileContent = '', remoteContent = '', remoteError = '', remoteExists = null) => {
            const commands = getCommandsForEntry(entry)
            const isFile = entry.type === 'file'
            const remoteSectionKey = metaPayload?.meta?.remote ? 'remote' : metaPayload?.meta?.remotes?.origin ? 'remotes.origin' : 'remote'
            const remoteMapping = metaPayload?.meta?.remote || metaPayload?.meta?.remotes?.origin
            const remoteTarget = remoteMapping?.service && remoteMapping?.collection
                ? `${remoteMapping.service}/${remoteMapping.collection}${remoteMapping.id ? `/${remoteMapping.id}` : ''}`
                : ''
            const isNavFile = entry.type === 'file' && (entry.path || '').includes('system/navs')
            const navUrl = metaPayload?.meta?.url || ''
            const context = window['oaContext'] || {}
            const webHost = context.web || ''
            const sessionToken = context.session?.token || ''
            const webBase = webHost.replace(/\/+$/, '')
            const navPath = navUrl.replace(/^\/+/, '')
            const pageUrl = (isNavFile && navUrl && webHost)
                ? `${webBase.startsWith('http') ? webBase : `https://${webBase}`}/${navPath}?session-token=${sessionToken}`
                : ''

            const hasChanges = isFile && (Boolean(diffText.trim()) || entry.gitStatus !== 'clean')
            const isDiffFile = isFile && rootKind === 'content' && entry.name.toLowerCase().endsWith('.json')
            const isSpecFile = rootKind === 'specs' && isFile
            const isJsonEditor = isFile && entry.name.toLowerCase().endsWith('.json') && !isDiffFile
            const codeLanguage = String(entry.name || '').split('.').at(-1)?.toLowerCase() || ''
            const isHighlightedAsset = rootKind === 'assets' && ['html', 'htm', 'css'].includes(codeLanguage)
            const isCodeEditor = isJsonEditor || isHighlightedAsset
            const isSpecFolder = rootKind === 'specs' && !isFile
            const hasFolderContextSidebar = !isFile && (rootKind === 'content' || Boolean(metaSupport.sendCopilotMessage))
            const isImageFile = isFile && (rootKind === 'content' || rootKind === 'assets') && isImagePath(entry.name)
            const isEditableFile = isFile && !isImageFile && !isDiffFile && !isSpecFile
            const fileMeta = metaPayload?.meta || {}
            const localVersionText = metaPayload?.targetModifiedAt || (() => { try { const local = JSON.parse(fileContent || '{}'); return local.version || local.timeStamp || local.timestamp || local.updatedAt || local.modifiedAt || fileMeta.timestamp || '' } catch { return fileMeta.timestamp || '' } })()
            const remoteVersionText = (() => { try { const remote = JSON.parse(remoteContent || '{}'); return remote.version || remote.timeStamp || remote.timestamp || remote.updatedAt || remote.modifiedAt || '' } catch { return '' } })()
            const versionDate = (value) => value && !Number.isNaN(Date.parse(value)) ? new Date(value) : null
            const localVersionDate = versionDate(localVersionText)
            const remoteVersionDate = versionDate(remoteVersionText)
            const formatVersionDate = (date) => date ? date.toLocaleString() : 'Unavailable'
            const lastSync = fileMeta.pulledAt || fileMeta.pushedAt || fileMeta.baseSnapshot?.pulledAt || fileMeta.baseSnapshot?.pushedAt || ''
            const lastSyncLabel = lastSync && !Number.isNaN(Date.parse(lastSync)) ? new Date(lastSync).toLocaleString() : 'No sync recorded'
            const conflictStatus = fileMeta.conflict?.status || 'No conflict recorded'
            const specPath = normalizeSpecPath(entry.path)
            const specRunResult = specRunResults[specPath] || null
            generatedCurlCommand = ''
            activeTabActionsHtml = ''
            const currentFileViewMode = metaSupport.getFileViewMode?.() || 'local'
            const actionBar = `
                            <div class="file-context-bar">
                                ${isDiffFile ? `<div class="diff-view-mode file-view-mode" data-file-view-mode-control role="group" aria-label="File view mode"><button type="button" data-diff-mode="local" aria-pressed="${currentFileViewMode === 'local'}">Local</button><button type="button" data-diff-mode="remote" aria-pressed="${currentFileViewMode === 'remote'}">Remote</button><button type="button" data-diff-mode="comparison" aria-pressed="${currentFileViewMode === 'comparison'}">Compare</button></div>` : !isFile ? `<div class="diff-file-toolbar-heading"><span class="file-icon">${isSpecFolder ? testPlanIcon : tablerIcon('folder')}</span><div><strong>${escapeHtml(entry.name || '')}</strong><small>${escapeHtml(entry.path || '')}</small></div></div>` : ''}
                                ${isFile ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-open-vscode="${escapeHtml(entry.path)}" aria-label="Open in editor" title="Open in editor" data-tooltip="Open in editor">${tablerIcon('open-preview')}</button>` : ''}
                                ${!isFile ? `<button type="button" class="copy-btn" data-add-file>${tablerIcon('new-file')} Add File</button><button type="button" class="copy-btn" data-add-folder>${tablerIcon('folder')} Add Folder</button>` : ''}
                                ${isEditableFile ? `<button type="submit" form="file-content-form" class="copy-btn file-save-button toolbar-tooltip-action" data-keyboard-action="save" data-keyboard-shortcut="primary+s" aria-label="Save file" title="Save file" data-tooltip="Save file">${tablerIcon('save')}</button>` : ''}
                                ${isSpecFile ? `<button type="button" class="copy-btn" data-spec-test="${escapeHtml(commands.primary)}" data-spec-path="${escapeHtml(specPath)}">${tablerIcon('play')} Test</button><button type="button" class="copy-btn" data-run-command="${escapeHtml(commands.secondary)}">${tablerIcon('check')} Validate</button><button type="submit" form="spec-file-content-form" class="copy-btn spec-save-button" data-keyboard-action="save" data-keyboard-shortcut="primary+s">${tablerIcon('save')} Save</button>` : ''}
                                ${isSpecFolder ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-spec-folder-test aria-label="Test folder" title="Test folder" data-tooltip="Test folder" ${activeSpecFiles.length ? '' : 'disabled'}>${tablerIcon('beaker')}</button>` : !isFile && rootKind === 'content' ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-run-command="${escapeHtml(commands.primary)}" aria-label="Pull folder" title="Pull folder" data-tooltip="Pull folder">${tablerIcon('cloud-download')}</button><button type="button" class="copy-btn toolbar-tooltip-action" data-run-command="${escapeHtml(commands.secondary)}" aria-label="Push folder" title="Push folder" data-tooltip="Push folder">${tablerIcon('cloud-upload')}</button>` : ''}
                                ${isFile && rootKind === 'content' && entry.name.toLowerCase().endsWith('.json') && remoteExists === true ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-sync-action="pull" aria-label="Pull full remote file" title="Pull full remote file" data-tooltip="Pull full remote file">${tablerIcon('cloud-download')}</button>` : ''}
                                ${isFile && rootKind === 'content' && entry.name.toLowerCase().endsWith('.json') ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-sync-action="push" aria-label="Push full local file" title="Push full local file" data-tooltip="Push full local file">${tablerIcon('cloud-upload')}</button>` : ''}
                                ${hasFolderContextSidebar ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-folder-sidebar-toggle aria-label="Hide sidebar" title="Hide sidebar" data-tooltip="Hide sidebar" aria-pressed="true">${tablerIcon('layout-sidebar-right')}</button>` : ''}
                                ${!isSpecFile && !isSpecFolder ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-copy-webpath="${escapeHtml(entry.webPath || '')}" aria-label="Copy Web URL" title="Copy Web URL" data-tooltip="Copy Web URL">${tablerIcon('link')}</button>` : ''}
                                ${!isSpecFile && pageUrl ? `<a href="${escapeHtml(pageUrl)}" target="_blank" class="copy-btn">${tablerIcon('link-external')} View Page</a>` : ''}
                                ${isDiffFile ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-viewer-action="save" data-keyboard-action="save" data-keyboard-shortcut="primary+s" aria-label="Save file" title="Save file" data-tooltip="Save file">${tablerIcon('save')}</button>` : ''}
                                ${isDiffFile ? `<button type="button" class="copy-btn toolbar-tooltip-action" data-viewer-action="sidebar" aria-label="Toggle sidebar" title="Toggle sidebar" data-tooltip="Toggle sidebar" aria-pressed="true">${tablerIcon('layout-sidebar-right')}</button>` : ''}
                            </div>
                        `
            activeActionBarHtml = actionBar
            renderActionBar()
            renderTabStrip()
            const remotePanel = `
                            <section class="detail-section">
                                <h3>${isFile ? 'Remote' : 'Folder Metadata'}</h3>
                                ${!isFile && !remoteMapping ? '<p class="summary context-panel-empty">No remote mapping is configured for this folder. Add a service and collection to its index.json to enable comparison.</p>' : ''}
                                ${remoteTarget ? `<p class="summary" data-folder-remote-mapping>Mapped resource: <code>${escapeHtml(remoteTarget)}</code></p>` : ''}
                                ${isFile ? `<section class="remote-sync-summary"><h4>Summary</h4><dl><div><dt>Local timestamp</dt><dd>${escapeHtml(formatVersionDate(localVersionDate))}</dd></div><div><dt>Remote timestamp</dt><dd>${escapeHtml(formatVersionDate(remoteVersionDate))}</dd></div><div><dt>Last sync</dt><dd>${escapeHtml(lastSyncLabel)}</dd></div><div><dt>Conflict</dt><dd>${escapeHtml(conflictStatus)}</dd></div></dl></section>` : ''}
                                <div class="meta-section-list">
                                    ${remoteMapping && typeof remoteMapping === 'object' ? `<form class="meta-form meta-form-stack" data-meta-section-form data-meta-section="${remoteSectionKey}" title="${escapeHtml(metaPayload?.metaFolder && metaPayload?.selectedMetaFile ? `${metaPayload.metaFolder}/${metaPayload.selectedMetaFile}` : '')}"><label>Remote metadata</label><textarea class="meta-json" name="metaSection" spellcheck="false" aria-label="Remote metadata">${escapeHtml(JSON.stringify(remoteMapping, null, 2))}</textarea><button class="terminal-run" type="submit" data-keyboard-action="save" data-keyboard-shortcut="primary+s">Save remote</button></form>` : ''}
                                </div>
                            </section>
                        `
            const schemaPanel = isFile ? `
                            <section class="detail-section">
                                <h3>Schema</h3>
                                <p class="summary">${metaPayload?.schemaEndpoint ? `Endpoint: <code>${escapeHtml(metaPayload.schemaEndpoint)}</code>` : 'No endpoint mapping available.'}</p>
                                <p class="summary">${metaPayload?.schemaFile ? `Schema: <code>${escapeHtml(metaPayload.schemaFile)}</code>` : ''}</p>
                                <pre class="terminal-output config-output schema-preview">${escapeHtml(JSON.stringify(metaPayload?.schema || {}, null, 2))}</pre>
                                <footer class="schema-actions"><button type="button" class="copy-btn" data-run-command="${escapeHtml(`oa test${entry.cwdRelativePath ? ` --local ./${entry.cwdRelativePath}` : ''}`)}">Validate Schema</button></footer>
                            </section>
                        ` : ''
            const changesPanel = hasChanges ? `
                            <section class="detail-section changes-section">
                                <h3>Uncommitted Changes</h3>
                                <form class="file-commit-form" data-commit-file-form>
                                    <input class="terminal-input" name="commitMessage" type="text" placeholder="Commit message" aria-label="Commit message" required />
                                    <button class="terminal-run" type="submit">Commit This File</button>
                                </form>
                                <pre class="terminal-output config-output git-diff-preview">${renderGitDiff(diffText || '(Untracked file; current contents will be committed.)')}</pre>
                            </section>
                        ` : ''
            const listingItems = activeRemoteListing?.ok
                ? activeRemoteListing.items || []
                : activeFolderContents.map((item) => ({ ...item, localExists: true, remoteExists: false }))
            const folderEntries = !isFile ? listingItems.map((item) => {
                const canOpen = Boolean(item.localExists && item.path)
                const statusRemote = item.type === 'directory'
                    ? '—'
                    : item.remoteExists
                        ? 'Yes'
                        : activeRemoteListing?.remoteAvailable
                            ? 'No'
                            : 'Unavailable'
                const formatEntryTime = (value) => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString() : '—'
                const content = rootKind === 'specs' ? `
                    <span class="folder-entry-kind" aria-hidden="true">${item.type === 'directory' ? tablerIcon('folder') : getFileIcon(item.name)}</span>
                    <span class="folder-entry-name">${escapeHtml(item.name)}</span>
                ` : rootKind === 'assets' ? `
                    <span class="folder-entry-kind" aria-hidden="true">${item.type === 'directory' ? tablerIcon('folder') : getFileIcon(item.name)}</span>
                    <span class="folder-entry-name">${escapeHtml(item.name)}</span>
                    <span class="folder-entry-asset-path" title="${escapeHtml(item.webPath || '')}">${escapeHtml(item.type === 'file' ? item.webPath || `/${item.path}` : '')}</span>
                ` : `
                    <span class="folder-entry-kind" aria-hidden="true">${item.type === 'directory' ? tablerIcon('folder') : getFileIcon(item.name)}</span>
                    <span class="folder-entry-name">${escapeHtml(item.name)}</span>
                    <span class="folder-entry-presence" aria-label="Local ${item.localExists ? 'exists' : 'missing'}">${item.localExists ? 'Yes' : 'No'}</span>
                    <span class="folder-entry-time" title="Local modified">${escapeHtml(formatEntryTime(item.localModifiedAt || item.modifiedAt))}</span>
                    <span class="folder-entry-presence" aria-label="Remote ${statusRemote === '—' ? 'not applicable' : statusRemote.toLowerCase()}">${statusRemote}</span>
                    <span class="folder-entry-time" title="Remote modified">${escapeHtml(formatEntryTime(item.remoteModifiedAt || item.remoteItem?.updatedAt || item.remoteItem?.modifiedAt || item.remoteItem?.timestamp || item.remoteItem?.timeStamp))}</span>
                `
                const attrs = canOpen
                    ? `type="button" data-select-path="${escapeHtml(item.path)}" data-entry-type="${escapeHtml(item.type)}" data-web-path="${escapeHtml(item.webPath || '')}" data-git-status="${escapeHtml(item.gitStatus || 'clean')}"`
                    : ''
                const selectedClass = getSelectedRowClass(metaSupport.selectedPath || '', item.path)
                return `<${canOpen ? 'button' : 'div'} class="folder-entry-row${rootKind === 'specs' ? ' specs-entry-row' : ''}${canOpen ? ' is-openable' : ' is-remote-only'}${selectedClass}" ${attrs}>${content}</${canOpen ? 'button' : 'div'}>`
            }).join('') : ''
            const skillRows = activeCopilotSkills.map((skill) => {
                const inherited = skill.sourcePath !== entry.path
                const action = inherited
                    ? `<button type="button" class="copy-btn" data-folder-skill-override="${escapeHtml(skill.name)}">Override</button>`
                    : `<button type="button" class="copy-btn" data-folder-skill-edit="${escapeHtml(skill.name)}">Edit</button><button type="button" class="copy-btn" data-folder-skill-remove="${escapeHtml(skill.name)}">Remove</button>`
                return `<article class="folder-skill-row"><div><strong>/${escapeHtml(skill.name)}</strong><span>${escapeHtml(skill.description)}</span><small>${inherited ? `Inherited from ${escapeHtml(skill.sourcePath)}` : 'Defined in this folder'}</small></div><div class="folder-skill-actions">${action}</div></article>`
            }).join('')
            const folderSkillsPanel = !isFile && metaSupport.saveMeta && metaSupport.loadCopilotSkills ? [{
                key: 'skills',
                label: 'Skills',
                content: `
                    <section class="detail-section folder-skills" data-folder-skills>
                        <h3>Kito skills</h3>
                        <p class="summary">Skills are saved in this folder's <code>index.json</code>. Nested folders inherit these skills; a skill with the same name overrides its parent.</p>
                        ${activeCopilotSkillsError ? `<p class="folder-skill-error" role="alert">Unable to load skills: ${escapeHtml(activeCopilotSkillsError)}</p>` : ''}
                        <div class="folder-skill-list" data-folder-skill-list>${skillRows || '<p class="summary">No skills are defined in this folder or its parents.</p>'}</div>
                        <form class="folder-skill-form" data-folder-skill-form>
                            <label>Name <input name="name" maxlength="48" pattern="[A-Za-z0-9][A-Za-z0-9\\-]*" placeholder="review-json" required></label>
                            <label>Description <input name="description" maxlength="160" placeholder="Review JSON metadata" required></label>
                            <label>Instructions <textarea name="instructions" rows="5" placeholder="Describe the guidance Kito should follow." required></textarea></label>
                            <div class="folder-skill-form-actions"><button type="submit" class="terminal-run" data-keyboard-action="save" data-keyboard-shortcut="primary+s">Save skill</button><button type="button" class="copy-btn" data-folder-skill-cancel hidden>Cancel</button></div>
                        </form>
                        <p class="folder-skill-feedback" data-folder-skill-feedback role="status" aria-live="polite"></p>
                    </section>`
            }] : []
            const copilotPanel = metaSupport.sendCopilotMessage ? [{
                key: 'chat',
                label: 'Chat',
                content: `
                    <section class="copilot-sidebar" data-file-copilot>
                        <div class="copilot-sidebar-conversation">
                            <p class="copilot-sidebar-empty" data-file-copilot-empty>Ask Kito about this item.</p>
                            <div class="copilot-history-layout copilot-sidebar-history-layout" data-file-copilot-history hidden>
                                <div class="copilot-messages copilot-sidebar-messages" data-file-copilot-messages role="log" aria-label="Kito conversation" aria-live="polite"></div>
                                <nav class="copilot-prompt-rail copilot-sidebar-prompt-rail" data-file-copilot-prompt-rail aria-label="Your prompts"></nav>
                            </div>
                        </div>
                        <form class="copilot-sidebar-form" data-file-copilot-form>
                            <div class="copilot-pending-changes" data-copilot-pending-changes aria-label="Changes made by Kito" hidden></div>
                            <div class="copilot-attachment-list" data-copilot-attachment-list aria-label="Attachments" hidden></div>
                            <input type="file" data-copilot-local-input multiple accept="image/png,image/jpeg,image/webp,.txt,.md,.markdown,.json,.jsonc,.js,.mjs,.cjs,.ts,.tsx,.jsx,.html,.htm,.css,.scss,.less,.yaml,.yml,.xml,.csv,.log,.py,.go,.java,.cs,.php,.rb,.sh,.ps1,.sql,.ini,.toml,.properties" hidden>
                            <div class="copilot-composer copilot-sidebar-composer">
                                <textarea name="message" rows="4" aria-label="Message Kito" placeholder="Ask about this item…" required></textarea>
                                <div class="copilot-composer-actions">
                                    <div class="copilot-composer-tools">
                                        <div class="copilot-attachment-menu" data-copilot-attachment-menu>
                                            <button type="button" class="copilot-attachment-menu-toggle" data-copilot-attachment-menu-toggle aria-expanded="false" aria-controls="file-copilot-attachment-options" aria-label="Add attachments" title="Add attachments">${tablerIcon('add')}</button>
                                            <div id="file-copilot-attachment-options" class="copilot-attachment-menu-panel" data-copilot-attachment-menu-panel role="group" aria-label="Attachment options" hidden>
                                                <div class="copilot-dropzone" data-copilot-dropzone tabindex="0" aria-label="Paste screenshots or files, or drop files here">
                                                    ${tablerIcon('attach')}<strong>Paste screenshots or files</strong><span>Drop files here, or focus this area and paste.</span>
                                                </div>
                                                <button type="button" class="copilot-attachment-option" data-copilot-local-button>${tablerIcon('file')} Upload file from local machine</button>
                                                <button type="button" class="copilot-attachment-option" data-copilot-workspace-button>${tablerIcon('folder')} Select a workspace file</button>
                                                <button type="button" class="copilot-attachment-option" data-copilot-link-button>${tablerIcon('link')} Add link from the web</button>
                                                <p>Web links are sent as references; page contents are not downloaded.</p>
                                            </div>
                                        </div>
                                        <div class="copilot-skill-picker" data-copilot-skill-picker>
                                            <button type="button" class="copilot-skill-toggle" data-copilot-skill-toggle aria-expanded="false" aria-label="Browse folder skills" aria-controls="file-copilot-skill-options"><span>${tablerIcon('lightbulb')}</span><span>Skills</span><span class="copilot-skill-count" data-copilot-skill-count>0</span></button>
                                            <div class="copilot-skill-menu" data-copilot-skill-menu hidden>
                                                <p class="copilot-skill-menu-title">Folder skills <span>Type / to search</span></p>
                                                <div id="file-copilot-skill-options" data-copilot-skill-options role="listbox" aria-label="Available folder skills"></div>
                                            </div>
                                        </div>
                                        <label class="copilot-mode-select-label">
                                            <select data-copilot-mode-select aria-label="Kito mode">
                                                <option value="plan" ${(metaSupport.getCopilotMode?.() || 'plan') === 'plan' ? 'selected' : ''}>Plan</option>
                                                <option value="execute" ${metaSupport.getCopilotMode?.() === 'execute' ? 'selected' : ''}>Execute</option>
                                            </select>
                                        </label>
                                    </div>
                                    <button class="copilot-sidebar-send" type="submit" data-keyboard-shortcut="primary+enter" aria-label="Send message" title="Send message">${tablerIcon('arrow-up')}</button>
                                </div>
                            </div>
                            <p class="copilot-skill-feedback" data-copilot-skill-feedback role="status" aria-live="polite"></p>
                            <p class="copilot-sidebar-disclosure">Messages, files, and screenshots go to the configured AI endpoint.</p>
                            <p class="copilot-sidebar-feedback" data-file-copilot-feedback role="status" aria-live="polite"></p>
                        </form>
                    </section>
                `
            }] : []
            const contextPanels = rootKind === 'assets'
                ? [
                    ...(hasChanges ? [{ key: 'changes', label: 'Uncommitted Changes', content: changesPanel }] : []),
                    ...folderSkillsPanel,
                    ...copilotPanel
                ] : rootKind === 'specs'
                ? [
                    ...(isFile ? [
                        { key: 'last-run', label: 'Last run', content: `<section class="detail-section"><h3>Last run result</h3><div data-spec-last-run data-spec-path="${escapeHtml(specPath)}">${renderSpecRunResult(specRunResult)}</div></section>` },
                        { key: 'curl', label: 'cURL', content: `<section class="detail-section"><h3>Resolved cURL</h3><p class="summary">Generate a command with the current context and request values. Unresolved values will be requested before the command is shown.</p><pre class="terminal-output config-output spec-curl-output" data-spec-curl-output aria-live="polite">No cURL command generated yet.</pre><footer class="schema-actions"><button type="button" class="copy-btn" data-spec-curl-generate>Generate cURL</button><button type="button" class="copy-btn" data-spec-curl-copy disabled>Copy cURL</button></footer></section>` }
                    ] : []),
                    ...folderSkillsPanel,
                    ...copilotPanel
                ]
                : [
                    { key: 'remote', label: 'Remote', content: remotePanel },
                    ...(isFile && rootKind === 'content' && entry.name.toLowerCase().endsWith('.json') ? [{ key: 'schema', label: 'Schema', content: schemaPanel }] : []),
                    ...(isFile && rootKind === 'content' && entry.name.toLowerCase().endsWith('.json') ? [{ key: 'logs', label: 'Logs', content: `<section class="detail-section remote-sync-logs"><h3>Remote operation logs</h3><div data-remote-sync-log-list>${renderRemoteSyncLogs(entry.path)}</div></section>` }] : []),
                    ...(hasChanges ? [{ key: 'changes', label: 'Uncommitted Changes', content: changesPanel }] : []),
                    ...folderSkillsPanel,
                    ...copilotPanel
                ]
            const contextTabIcons = {
                remote: 'cloud-download',
                schema: 'json',
                logs: 'output',
                changes: 'source-control',
                chat: 'comment',
                skills: 'lightbulb',
                'last-run': 'beaker',
                curl: 'terminal'
            }
            const contextSidebar = contextPanels.length ? `
                <aside class="file-detail-sidebar">
                    <div class="file-context-tabs" data-context-tabs>
                        <div class="file-context-tablist" role="tablist" aria-label="${isFile ? 'File context' : 'Folder context'}" data-context-tablist>
                            ${contextPanels.map((tab, index) => `<button type="button" class="file-context-tab${index === 0 ? ' is-active' : ''}" role="tab" id="file-context-tab-${tab.key}" aria-controls="file-context-panel-${tab.key}" aria-selected="${index === 0}" tabindex="${index === 0 ? '0' : '-1'}" data-context-tab="${tab.key}" title="${escapeHtml(tab.label)}"><span class="file-context-tab-icon" aria-hidden="true">${tablerIcon(contextTabIcons[tab.key])}</span><span>${escapeHtml(tab.label)}</span></button>`).join('')}
                        </div>
                        ${contextPanels.map((tab, index) => `<div class="file-context-tabpanel" role="tabpanel" id="file-context-panel-${tab.key}" aria-labelledby="file-context-tab-${tab.key}" data-context-panel="${tab.key}"${index === 0 ? '' : ' hidden'}>${tab.content}</div>`).join('')}
                    </div>
                </aside>
            ` : ''

            return `
                            <section class="file-detail-view" id="details-card">
                                ${isFile ? `
                                    <div class="file-detail-columns">
                                        <main class="file-detail-main">
                                            <p class="detail-feedback" data-meta-feedback aria-live="polite"></p>
                                            ${isImageFile ? `<div class="image-file-preview"><img src="/${String(entry.path || '').split('/').map(encodeURIComponent).join('/')}" alt="Preview of ${escapeHtml(entry.name)}" decoding="async"/><a href="/${String(entry.path || '').split('/').map(encodeURIComponent).join('/')}" target="_blank" rel="noopener">Open image in new tab</a></div>` : rootKind === 'content' && entry.name.toLowerCase().endsWith('.json') ? `<div class="diff-viewer-host" data-diff-host></div>${remoteError ? `<p class="diff-error" role="status">${escapeHtml(remoteError)}</p>` : remoteExists === false ? '<p class="diff-status" role="status">No remote resource exists for this mapping. Push the full local file to create it.</p>' : ''}` : `<form class="file-content-editor${isSpecFile ? ' spec-file-content-editor' : ''}${isCodeEditor && !isSpecFile ? ' code-file-content-editor' : ''}" data-file-content-form${isSpecFile ? ' id="spec-file-content-form"' : isEditableFile ? ' id="file-content-form"' : ''}>${isCodeEditor ? `<div class="spec-code-editor" data-spec-code-editor data-code-language="${escapeHtml(isHighlightedAsset ? codeLanguage : 'json')}"><div class="spec-code-gutter" data-code-gutter aria-hidden="true"></div><div class="spec-code-surface"><pre class="spec-code-highlight" data-code-highlight aria-hidden="true"></pre><textarea class="spec-code-input" name="fileContent" spellcheck="false" wrap="off" aria-label="Editable ${escapeHtml(isHighlightedAsset ? codeLanguage.toUpperCase() : 'JSON')} file">${escapeHtml(fileContent || '')}</textarea></div></div>` : `<textarea class="meta-json" name="fileContent" spellcheck="false" aria-label="File contents">${escapeHtml(fileContent || '')}</textarea>`}</form>`}
                                        </main>
                                        ${contextSidebar}
                                    </div>
                                ` : `
                                    <main class="folder-detail-main">
                                        <section class="folder-summary-card">
                                            <h3>Summary</h3>
                                            <p>${escapeHtml(entry.path || '')}</p>
                                            <span>${fileCount ?? 0} files · ${entries.filter((item) => item.type === 'directory').length} subfolders</span>
                                            ${rootKind === 'specs' ? renderSpecFolderSummary() : ''}
                                        </section>
                                        <p class="detail-feedback" data-meta-feedback aria-live="polite"></p>
                                        <div class="folder-detail-columns${rootKind === 'specs' ? ' specs-folder-columns' : rootKind === 'assets' ? ' assets-folder-columns' : ''}">
                                            <section class="folder-detail-column folder-local-column" aria-labelledby="folder-local-heading">
                                                ${rootKind === 'content' ? `<header><h3 id="folder-local-heading">Local</h3></header><div class="folder-entry-headings" aria-hidden="true"><span>Item</span><span>Local</span><span>Modified</span><span>Remote</span><span>Modified</span></div>` : ''}
                                                <div class="folder-entry-list" aria-label="Local folder contents">
                                                    ${folderEntries || '<p class="summary">This folder is empty.</p>'}
                                                </div>
                                            </section>
                                            ${rootKind === 'content' ? `<section class="folder-detail-column folder-remote-column" aria-labelledby="folder-remote-heading">
                                                <h3 id="folder-remote-heading">Remote</h3>
                                                ${activeRemoteListing?.remoteAvailable ? `<p class="folder-remote-refresh" role="status">Refreshed ${escapeHtml(new Date(activeRemoteListing.fetchedAt).toLocaleTimeString())}</p>` : `<p class="folder-remote-refresh" role="status">${escapeHtml(activeRemoteListing?.error || 'Remote listing unavailable. Mapped file metadata is shown where available.')}</p>`}
                                                ${remotePanel}
                                            </section>` : ''}
                                        </div>
                                    </main>
                                    ${contextSidebar}
                                `}
                            </section>
                        `
        }

        const directoryHtml = await renderSectionTemplate(rootKind === 'specs' ? 'specs' : 'data', {
            FOLDER_WEB_PATH: escapeHtml(folderWebPath),
            BROWSE_PATH: escapeHtml(path || ''),
            DIRECTORY_ROWS: renderRows(metaSupport.selectedPath || '') || '<p class="summary">This folder is empty.</p>',
            DETAILS_CARD: renderDetails(folderSummary, rootMeta || {}, '', folderSummary.fileCount)
        })
        if (renderVersion !== directoryRenderVersion) return
        mainContent.innerHTML = directoryHtml

        const directoryPane = mainContent.querySelector('#directory-list-pane')
        const detailsPane = mainContent.querySelector('#details-pane')
        const directorySplit = mainContent.querySelector('.directory-split')
        directorySplit?.insertAdjacentHTML('beforebegin', `<nav class="explorer-tabbar" data-root-kind="${rootKind}" data-explorer-tabbar aria-label="Open files and folders"></nav><div class="explorer-toolbar" data-explorer-toolbar></div>`)
        renderActionBar()
        const initialEntry = metaSupport.selectedPath
            ? entries.find((entry) => (path ? `${path}/${entry.name}` : entry.name) === metaSupport.selectedPath)
            : folderSummary
        if (initialEntry) updateExplorerTab({ ...initialEntry, path: metaSupport.selectedPath || path })
        else renderTabStrip()
        directorySplit?.classList.toggle('folder-selected', !metaSupport.selectedPath)

        const openInEditor = async (targetPath) => {
            const res = await fetch('/api/open-vscode', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: targetPath })
            })
            if (!res.ok) {
                const msg = await res.json().catch(() => ({ stderr: 'Unable to open VS Code.' }))
                alert(msg.stderr || 'Unable to open VS Code.')
            }
        }

        let activeEntry = folderSummary
        let activeContextTab = metaSupport.sendCopilotMessage ? 'chat' : 'remote'
        const startFileWatch = (entry, initialContent, diffViewer) => {
            stopFileWatch()
            if (entry.type !== 'file' || isImagePath(entry.name) || !metaSupport.loadFileContent) return

            const watchVersion = fileWatchVersion
            let diskContent = String(initialContent ?? '')
            let lastReadError = ''
            const checkForFileChanges = async () => {
                if (watchVersion !== fileWatchVersion) return
                try {
                    const latest = await metaSupport.loadFileContent(entry.path)
                    if (watchVersion !== fileWatchVersion) return
                    if (!latest?.ok) throw new Error(latest?.error || 'Unable to read the open file.')

                    const nextContent = String(latest.content ?? '')
                    if (nextContent !== diskContent) {
                        const editor = detailsPane.querySelector('[data-file-content-form] [name="fileContent"]')
                        const editorContent = diffViewer
                            ? diffViewer.getLocal()
                            : editor?.value
                        const hasUnsavedChanges = editorContent != null
                            && editorContent !== diskContent
                            && editorContent !== nextContent
                        diskContent = nextContent
                        if (hasUnsavedChanges) {
                            const feedback = detailsPane.querySelector('[data-meta-feedback]')
                            if (feedback) feedback.textContent = 'File changed on disk. Your unsaved edits were kept; save or reload to resolve the change.'
                        } else {
                            diffViewer?.destroy()
                            await selectEntry(entry, activeContextTab)
                            return
                        }
                    }
                    if (lastReadError) {
                        const feedback = detailsPane.querySelector('[data-meta-feedback]')
                        if (feedback?.dataset.fileWatchError === 'true') {
                            feedback.textContent = ''
                            delete feedback.dataset.fileWatchError
                        }
                    }
                    lastReadError = ''
                } catch (error) {
                    const message = error?.message || 'Unable to check the open file for changes.'
                    if (message !== lastReadError) {
                        const feedback = detailsPane.querySelector('[data-meta-feedback]')
                        if (feedback) {
                            feedback.textContent = `Unable to check the open file: ${message}`
                            feedback.dataset.fileWatchError = 'true'
                        }
                    }
                    lastReadError = message
                }
                if (watchVersion === fileWatchVersion) fileWatchTimer = setTimeout(checkForFileChanges, 2000)
            }
            fileWatchTimer = setTimeout(checkForFileChanges, 2000)
        }
        const bindDetailForms = (entry, metaPayload, state = {}) => {
            unregisterCopilotChatView?.()
            unregisterCopilotChatView = null
            const feedbackEl = detailsPane.querySelector('[data-meta-feedback]')
            const metaFileForm = detailsPane.querySelector('[data-meta-file-form]')
            const metaSectionForms = detailsPane.querySelectorAll('[data-meta-section-form]')
            const fileContentForm = detailsPane.querySelector('[data-file-content-form]')
            const specCodeEditor = detailsPane.querySelector('[data-spec-code-editor]')
            const copilotPanel = detailsPane.querySelector('[data-file-copilot]')
            if (copilotPanel && metaSupport.renderCopilotMessages && metaSupport.sendCopilotMessage) {
                const messageHost = copilotPanel.querySelector('[data-file-copilot-messages]')
                const historyLayout = copilotPanel.querySelector('[data-file-copilot-history]')
                const promptRail = copilotPanel.querySelector('[data-file-copilot-prompt-rail]')
                const emptyState = copilotPanel.querySelector('[data-file-copilot-empty]')
                const textarea = copilotPanel.querySelector('textarea[name="message"]')
                const form = copilotPanel.querySelector('[data-file-copilot-form]')
                const feedback = copilotPanel.querySelector('[data-file-copilot-feedback]')
                const attachmentList = copilotPanel.querySelector('[data-copilot-attachment-list]')
                const currentFileContext = { path: entry.path, name: entry.name, section: rootKind, type: entry.type }
                const copilotChatId = metaSupport.getCopilotChatId?.() || 'default'
                const fileContextDetached = isFileContextDetached(entry.path, copilotChatId)
                let currentFileAttached = fileContextDetached
                    ? false
                    : metaSupport.setCopilotFileContext?.(currentFileContext) ?? true
                const renderMessages = () => {
                    const messages = metaSupport.getCopilotMessages?.() || []
                    emptyState.hidden = messages.length > 0
                    historyLayout.hidden = messages.length === 0
                    metaSupport.renderCopilotPendingAttachments?.(attachmentList)
                    metaSupport.renderCopilotMessages(messageHost, messages, promptRail)
                }
                unregisterCopilotChatView = metaSupport.registerCopilotChatView?.(messageHost, renderMessages) || null
                metaSupport.bindCopilotAttachmentControls?.(form)
                attachmentList?.addEventListener('click', (event) => {
                    if (!event.target.closest('[data-remove-current-file-context]')) return
                    currentFileAttached = false
                    setFileContextDetached(entry.path, copilotChatId, true)
                    metaSupport.removeCopilotFileContext?.(entry.path)
                    metaSupport.renderCopilotPendingAttachments?.(attachmentList)
                })
                metaSupport.bindCopilotSkillControls?.(form, activeCopilotSkills, activeCopilotSkillsError)
                textarea?.addEventListener('keydown', (event) => {
                    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'enter') return
                    event.preventDefault()
                    form.querySelector('[data-keyboard-shortcut="primary+enter"]')?.click()
                })
                form?.addEventListener('submit', async (event) => {
                    event.preventDefault()
                    const message = textarea.value.trim()
                    if (!message) return
                    const skillCommand = metaSupport.resolveCopilotSkillCommand?.(message, activeCopilotSkills) || { skill: null, prompt: message }
                    if (skillCommand.skill && !skillCommand.prompt) {
                        copilotPanel.querySelector('[data-copilot-skill-feedback]').textContent = 'Add a request after selecting a skill.'
                        textarea.focus()
                        return
                    }
                    const send = form.querySelector('[type="submit"]')
                    textarea.value = ''
                    send.disabled = true
                    feedback.textContent = 'Working…'
                    try {
                        const mode = metaSupport.getCopilotMode?.() || 'plan'
                        const approved = metaSupport.confirmCopilotWrites?.(mode, message) || mode !== 'execute'
                        if (!currentFileAttached) setFileContextDetached(entry.path, copilotChatId, true)
                        const result = await metaSupport.sendCopilotMessage(message, currentFileAttached ? currentFileContext : null, mode, approved, skillCommand)
                        if (!result?.ok) {
                            feedback.textContent = result?.setupError ? 'Authentication failed. Open Kito to update AI settings.' : 'Request failed. See the response above for details.'
                        } else if (result.writeActionsBlocked) {
                            feedback.textContent = `Completed with ${result.model}; unapproved write, remote, test, or script actions were blocked.`
                        } else {
                            feedback.textContent = `Completed with ${result.model}.`
                        }
                    } catch (error) {
                        feedback.textContent = `Request failed: ${error?.message || 'Unable to contact Kito.'}`
                    } finally {
                        send.disabled = false
                        textarea.focus()
                    }
                })
                renderMessages()
            }
            const folderSkillForm = detailsPane.querySelector('[data-folder-skill-form]')
            const folderSkillFeedback = detailsPane.querySelector('[data-folder-skill-feedback]')
            const cancelSkillEdit = () => {
                folderSkillForm?.reset()
                const cancelButton = folderSkillForm?.querySelector('[data-folder-skill-cancel]')
                if (cancelButton) cancelButton.hidden = true
            }
            const saveFolderSkills = async (nextLocalSkills) => {
                const currentMeta = { ...(metaPayload?.meta || {}) }
                const copilotMeta = { ...(currentMeta.copilot || {}) }
                if (nextLocalSkills.length) copilotMeta.skills = nextLocalSkills
                else delete copilotMeta.skills
                if (Object.keys(copilotMeta).length) currentMeta.copilot = copilotMeta
                else delete currentMeta.copilot

                if (folderSkillFeedback) folderSkillFeedback.textContent = 'Saving folder skills…'
                const saved = await metaSupport.saveMeta({ path: entry.path, metaFile: 'index.json', meta: currentMeta })
                if (!saved?.ok) throw new Error(saved?.error || 'Unable to save folder skills.')
                await loadSkillsForEntry(entry)
                const fileCount = activeFolderContents.filter((item) => item.type === 'file').length
                detailsPane.innerHTML = renderDetails(entry, saved, '', fileCount, '', '', '', null)
                bindDetailForms(entry, saved, state)
                const feedback = detailsPane.querySelector('[data-folder-skill-feedback]')
                if (feedback) feedback.textContent = 'Folder skills saved.'
            }
            folderSkillForm?.addEventListener('submit', async (event) => {
                event.preventDefault()
                const formData = new FormData(folderSkillForm)
                const normalized = metaSupport.normalizeCopilotSkill?.({
                    name: formData.get('name'),
                    description: formData.get('description'),
                    instructions: formData.get('instructions')
                })
                if (!normalized?.ok) {
                    if (folderSkillFeedback) folderSkillFeedback.textContent = normalized?.error || 'Unable to validate this skill.'
                    return
                }
                try {
                    const localSkills = metaSupport.validateCopilotSkillList?.(metaPayload?.meta?.copilot?.skills) || []
                    const nextLocalSkills = localSkills.filter((skill) => skill.name !== normalized.skill.name)
                    nextLocalSkills.push(normalized.skill)
                    await saveFolderSkills(nextLocalSkills)
                } catch (error) {
                    if (folderSkillFeedback) folderSkillFeedback.textContent = `Unable to save folder skills: ${error?.message || 'Unknown error.'}`
                }
            })
            folderSkillForm?.querySelector('[data-folder-skill-cancel]')?.addEventListener('click', cancelSkillEdit)
            detailsPane.querySelectorAll('[data-folder-skill-edit], [data-folder-skill-override]').forEach((button) => {
                button.addEventListener('click', () => {
                    const skillName = button.dataset.folderSkillEdit || button.dataset.folderSkillOverride
                    const skill = activeCopilotSkills.find((candidate) => candidate.name === skillName)
                    if (!skill || !folderSkillForm) return
                    folderSkillForm.elements.name.value = skill.name
                    folderSkillForm.elements.description.value = skill.description
                    folderSkillForm.elements.instructions.value = skill.instructions
                    const cancelButton = folderSkillForm.querySelector('[data-folder-skill-cancel]')
                    if (cancelButton) cancelButton.hidden = false
                    folderSkillForm.elements.name.focus()
                })
            })
            detailsPane.querySelectorAll('[data-folder-skill-remove]').forEach((button) => {
                button.addEventListener('click', async () => {
                    const skillName = button.dataset.folderSkillRemove
                    try {
                        const localSkills = metaSupport.validateCopilotSkillList?.(metaPayload?.meta?.copilot?.skills) || []
                        if (!localSkills.some((skill) => skill.name === skillName)) throw new Error('That local skill is no longer available.')
                        await saveFolderSkills(localSkills.filter((skill) => skill.name !== skillName))
                    } catch (error) {
                        if (folderSkillFeedback) folderSkillFeedback.textContent = `Unable to remove folder skill: ${error?.message || 'Unknown error.'}`
                    }
                })
            })
            if (specCodeEditor) {
                const input = specCodeEditor.querySelector('.spec-code-input')
                const highlight = specCodeEditor.querySelector('[data-code-highlight]')
                const gutter = specCodeEditor.querySelector('[data-code-gutter]')
                const language = specCodeEditor.dataset.codeLanguage || 'json'
                const paint = () => {
                    const source = input.value
                    const tokens = language === 'html' || language === 'htm'
                        ? /<!--[\s\S]*?-->|\{\{[\s\S]*?\}\}|<\/?[A-Za-z][\w:-]*|\/?>|[A-Za-z_:][\w:.-]*(?=\s*=)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|=/g
                        : language === 'css'
                            ? /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@[\w-]+|#[\da-fA-F]{3,8}\b|[.#][A-Za-z_-][\w-]*|--?[\w-]+|(?:\d*\.)?\d+(?:px|rem|em|vh|vw|%|s|ms|deg)?\b|[{}:;,>+~()]|[A-Za-z_-][\w-]*/g
                            : /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}\[\],:]/g
                    let cursor = 0
                    let markup = ''
                    let cssBlockDepth = 0
                    let cssAfterColon = false
                    for (const match of source.matchAll(tokens)) {
                        const token = match[0]
                        const start = match.index
                        markup += escapeHtml(source.slice(cursor, start))
                        const following = source.slice(start + token.length)
                        let type
                        if (language === 'html' || language === 'htm') {
                            const objectVariable = /^\{\{\s*[A-Za-z_$][\w$]*(?:\.(?:[A-Za-z_$][\w$]*|\[\d+\]|\[['"][^'"\]]+['"]\]))+\s*\}\}$/.test(token)
                            type = token.startsWith('<!--') ? 'comment'
                                : token.startsWith('{{') ? (objectVariable ? 'variable' : 'template')
                                    : token.startsWith('<') ? 'tag'
                                        : token === '>' || token === '/>' || token === '=' ? 'punctuation'
                                            : /^[A-Za-z_:]/.test(token) && /^\s*=/.test(following) ? 'attribute'
                                                : 'string'
                        } else if (language === 'css') {
                            type = token.startsWith('/*') ? 'comment'
                                : token.startsWith('"') || token.startsWith("'") ? 'string'
                                    : token.startsWith('@') ? 'at-rule'
                                        : /^#[\da-fA-F]{3,8}$/.test(token) ? 'color'
                                            : /^[.#]/.test(token) ? 'selector'
                                                : /^--?[\w-]+$/.test(token) && cssBlockDepth > 0 && /^\s*:/.test(following) ? 'property'
                                                    : /^(?:\d|\.\d)/.test(token) ? 'number'
                                                        : /^[{}:;,>+~()]$/.test(token) ? 'punctuation'
                                                            : cssBlockDepth === 0 ? 'selector' : cssAfterColon ? 'value' : 'selector'
                            if (token === '{') cssBlockDepth += 1
                            else if (token === '}') cssBlockDepth = Math.max(0, cssBlockDepth - 1)
                            if (token === ':') cssAfterColon = cssBlockDepth > 0
                            else if (token === ';' || token === '{' || token === '}') cssAfterColon = false
                        } else {
                            type = token.startsWith('"') ? (/^\s*:/.test(following) ? 'property' : 'string')
                                : /^(true|false|null)$/.test(token) ? 'literal'
                                    : /^[{}\[\],:]$/.test(token) ? 'punctuation' : 'number'
                        }
                        markup += `<span class="spec-token-${type}">${escapeHtml(token)}</span>`
                        cursor = start + token.length
                    }
                    markup += escapeHtml(source.slice(cursor))
                    highlight.innerHTML = `${markup}${source.endsWith('\n') ? ' ' : ''}`
                    gutter.textContent = Array.from({ length: source.split('\n').length }, (_, index) => String(index + 1)).join('\n')
                    highlight.style.transform = `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`
                    gutter.style.transform = `translateY(${-input.scrollTop}px)`
                }
                input.addEventListener('input', paint)
                input.addEventListener('scroll', paint)
                input.addEventListener('keydown', (event) => {
                    if (event.key !== 'Tab') return
                    event.preventDefault()
                    const start = input.selectionStart
                    const end = input.selectionEnd
                    input.setRangeText('  ', start, end, 'end')
                    input.dispatchEvent(new Event('input', { bubbles: true }))
                })
                paint()
            }
            detailsPane.querySelector('[data-spec-test]')?.addEventListener('click', async (event) => {
                const button = event.currentTarget
                const command = button.dataset.specTest || ''
                button.disabled = true
                try {
                    const result = await onRunSpecCommand?.(command, button.dataset.specPath || entry.path)
                    if (!result) throw new Error('Unable to run this specification test.')
                } catch (error) {
                    const result = { code: 1, stdout: '', stderr: error.message || 'Unable to run this specification test.' }
                    const specRunResult = { command, ...result, at: new Date().toISOString() }
                    const specPath = normalizeSpecPath(button.dataset.specPath || entry.path)
                    specRunResults[specPath] = specRunResult
                    try { localStorage.setItem('oa.spec.lastRuns', JSON.stringify(specRunResults)) } catch { /* session-only if storage is unavailable */ }
                    const resultPanel = mainContent.querySelector('[data-spec-last-run]')
                    if (resultPanel?.dataset.specPath === specPath) resultPanel.innerHTML = renderSpecRunResult(specRunResult)
                } finally {
                    button.disabled = false
                }
            })
            const curlOutput = detailsPane.querySelector('[data-spec-curl-output]')
            const curlCopyButton = detailsPane.querySelector('[data-spec-curl-copy]')
            detailsPane.querySelector('[data-spec-curl-generate]')?.addEventListener('click', async (event) => {
                const button = event.currentTarget
                const source = detailsPane.querySelector('.spec-code-input')?.value || fileContent
                button.disabled = true
                try {
                    generatedCurlCommand = await buildSpecCurlCommand(source)
                    if (curlOutput) curlOutput.textContent = generatedCurlCommand
                    if (curlCopyButton) curlCopyButton.disabled = false
                } catch (error) {
                    window.alert(error.message || 'Unable to create the cURL command.')
                } finally {
                    button.disabled = false
                }
            })
            curlCopyButton?.addEventListener('click', async () => {
                if (generatedCurlCommand) await copyText(generatedCurlCommand, curlCopyButton)
            })
            detailsPane.querySelector('.spec-code-input')?.addEventListener('input', () => {
                generatedCurlCommand = ''
                if (curlOutput) curlOutput.textContent = 'The spec changed. Generate cURL again to refresh this command.'
                if (curlCopyButton) curlCopyButton.disabled = true
            })
            detailsPane.querySelector('[data-spec-folder-test]')?.addEventListener('click', async (event) => {
                const button = event.currentTarget
                button.disabled = true
                const feedback = detailsPane.querySelector('[data-meta-feedback]')
                if (feedback) feedback.textContent = `Testing ${activeSpecFiles.length} specifications…`
                for (const spec of activeSpecFiles) {
                    const command = `oa test --json --local ./${spec.cwdRelativePath}`
                    try {
                        const result = await onRunSpecCommand?.(command, spec.specPath)
                        if (!result) throw new Error('The test did not return a result.')
                    } catch (error) {
                        const result = { code: 1, stdout: '', stderr: error?.message || 'Unable to run this specification test.' }
                        specRunResults[spec.specPath] = { command, ...result, at: new Date().toISOString() }
                        try { localStorage.setItem('oa.spec.lastRuns', JSON.stringify(specRunResults)) } catch { /* session-only if storage is unavailable */ }
                    }
                    const summary = detailsPane.querySelector('[data-spec-folder-summary]')
                    if (summary) summary.outerHTML = renderSpecFolderSummary()
                }
                if (feedback) feedback.textContent = `Tested ${activeSpecFiles.length} specifications.`
                button.disabled = false
            })
            const commitFileForm = detailsPane.querySelector('[data-commit-file-form]')
            const contextTabList = detailsPane.querySelector('[data-context-tablist]')
            const contextTabButtons = [...(contextTabList?.querySelectorAll('[data-context-tab]') || [])]
            const contextTabPanels = [...(detailsPane.querySelectorAll('[data-context-panel]') || [])]
            const activateContextTab = (key, focus = false) => {
                const selected = contextTabButtons.find((button) => button.dataset.contextTab === key) || contextTabButtons[0]
                if (!selected) return
                activeContextTab = selected.dataset.contextTab
                contextTabButtons.forEach((button) => {
                    const active = button === selected
                    button.setAttribute('aria-selected', String(active))
                    button.tabIndex = active ? 0 : -1
                    button.classList.toggle('is-active', active)
                })
                contextTabPanels.forEach((panel) => {
                    panel.hidden = panel.dataset.contextPanel !== activeContextTab
                })
                if (focus) selected.focus()
            }
            activateContextTab(activeContextTab)
            contextTabList?.addEventListener('click', (event) => {
                const button = event.target.closest('[data-context-tab]')
                if (button) activateContextTab(button.dataset.contextTab)
            })
            contextTabList?.addEventListener('keydown', (event) => {
                const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
                if (!keys.includes(event.key) || !contextTabButtons.length) return
                event.preventDefault()
                const index = contextTabButtons.indexOf(event.target.closest('[data-context-tab]'))
                const nextIndex = event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                        ? contextTabButtons.length - 1
                        : (index + (event.key === 'ArrowRight' ? 1 : -1) + contextTabButtons.length) % contextTabButtons.length
                activateContextTab(contextTabButtons[nextIndex].dataset.contextTab, true)
            })
            const diffHost = detailsPane.querySelector('[data-diff-host]')
            let diffViewer = null
            if (diffHost && metaSupport.loadRemoteFile) {
                const viewModeControl = mainContent.querySelector('[data-file-view-mode-control]')
                diffViewer = createDiffViewer({
                    host: diffHost,
                    path: entry.path,
                    localText: state.fileContent ?? '',
                    remoteText: state.remoteContent ?? '',
                    viewModeControl,
                    initialViewMode: metaSupport.getFileViewMode?.() || 'local',
                    onViewModeChange: async (mode) => {
                        await metaSupport.saveFileViewMode?.(mode)
                    },
                    onSave: async (content) => {
                        const saved = await metaSupport.saveFileContent({ path: entry.path, content })
                        return saved?.ok ? saved : { ok: false, error: saved?.error || 'Unable to save local file.' }
                    }
                })
                const diffToolbar = diffHost.querySelector('.diff-toolbar')
                const diffFooter = diffHost.querySelector('.diff-footer')
                if (diffToolbar && diffFooter) diffFooter.prepend(diffToolbar)
            }
            mainContent.querySelectorAll('[data-viewer-action]').forEach((button) => button.addEventListener('click', () => {
                if (button.dataset.viewerAction === 'sidebar') diffViewer?.toggleSidebar()
                else if (button.dataset.viewerAction === 'save') diffViewer?.save()
            }))
            mainContent.querySelectorAll('[data-folder-sidebar-toggle]').forEach((button) => button.addEventListener('click', () => {
                const visible = metaSupport.toggleFileContextSidebar?.()
                if (typeof visible !== 'boolean') return
                const label = visible ? 'Hide sidebar' : 'Show sidebar'
                button.setAttribute('aria-pressed', String(visible))
                button.setAttribute('aria-label', label)
                button.title = label
                button.dataset.tooltip = label
            }))

            mainContent.querySelectorAll('[data-sync-action]').forEach((button) => button.addEventListener('click', async () => {
                const action = button.dataset.syncAction
                const message = action === 'pull'
                    ? 'Pull the full remote file and replace the local file?'
                    : 'Push the full local file and replace the remote resource?'
                if (!window.confirm(message)) return
                button.disabled = true
                if (feedbackEl) feedbackEl.textContent = action === 'pull' ? 'Pulling remote file…' : 'Pushing full local file…'
                if (action === 'push' && diffViewer) {
                    const savedLocal = await metaSupport.saveFileContent({ path: entry.path, content: diffViewer.getLocal() })
                    if (!savedLocal?.ok) {
                        const result = { ok: false, error: savedLocal?.error || 'Unable to save local file before pushing.' }
                        recordRemoteSyncLog(entry.path, action, result)
                        button.disabled = false
                        if (feedbackEl) feedbackEl.textContent = result.error
                        const logList = detailsPane.querySelector('[data-remote-sync-log-list]')
                        if (logList) logList.innerHTML = renderRemoteSyncLogs(entry.path)
                        detailsPane.querySelector('[data-context-tab="logs"]')?.click()
                        return
                    }
                }
                const result = await metaSupport.runSyncAction?.({ action, path: entry.path, cwdRelativePath: entry.cwdRelativePath })
                if (!result?.ok) {
                    recordRemoteSyncLog(entry.path, action, result || { ok: false, error: 'The remote action did not return a result.' })
                    button.disabled = false
                    if (feedbackEl) feedbackEl.textContent = result?.stderr || result?.error || 'The remote action failed.'
                    const logList = detailsPane.querySelector('[data-remote-sync-log-list]')
                    if (logList) logList.innerHTML = renderRemoteSyncLogs(entry.path)
                    detailsPane.querySelector('[data-context-tab="logs"]')?.click()
                    return
                }
                recordRemoteSyncLog(entry.path, action, result)
                diffViewer?.destroy()
                await selectEntry(entry, 'logs')
                const refreshedFeedback = detailsPane.querySelector('[data-meta-feedback]')
                if (refreshedFeedback) refreshedFeedback.textContent = action === 'pull' ? 'Remote file pulled; merge base saved.' : 'Full local file pushed.'
            }))

            commitFileForm?.addEventListener('submit', async (event) => {
                event.preventDefault()
                if (!metaSupport.commitFile) return
                const formData = new FormData(commitFileForm)
                const message = String(formData.get('commitMessage') || '').trim()
                if (!message) return
                if (feedbackEl) feedbackEl.textContent = 'Committing this file...'
                const result = await metaSupport.commitFile({ path: entry.path, message })
                if (!result?.ok) {
                    if (feedbackEl) feedbackEl.textContent = result?.stderr || 'Unable to commit this file.'
                    return
                }
                if (metaSupport.refreshDirectory) {
                    await metaSupport.refreshDirectory(entry.path)
                }
            })

            metaFileForm?.addEventListener('submit', async (event) => {
                event.preventDefault()
                if (!metaSupport.loadMeta) return
                const formData = new FormData(metaFileForm)
                const selected = String(formData.get('metaFile') || '')
                const nextMeta = await metaSupport.loadMeta(entry.path, selected)
                const diffRes = entry.type === 'file' && metaSupport.loadGitDiff ? await metaSupport.loadGitDiff(entry.path) : { diff: '' }
                const currentFile = entry.type === 'file' && !isImagePath(entry.name) && metaSupport.loadFileContent ? await metaSupport.loadFileContent(entry.path) : { ok: true, content: '' }
                const fileCount = entry.type === 'directory'
                    ? (entry.path === path ? folderSummary.fileCount : ((await metaSupport.loadEntries?.(entry.path)) || []).filter((item) => item.type === 'file').length)
                    : null
                detailsPane.innerHTML = renderDetails(entry, nextMeta, diffRes.diff || '', fileCount, currentFile?.content || '', state.remoteContent || '', state.remoteError || '', state.remoteExists)
                bindDetailForms(entry, nextMeta, { ...state, fileContent: currentFile?.content || '' })
            })

            metaSectionForms.forEach((metaSectionForm) => metaSectionForm.addEventListener('submit', async (event) => {
                event.preventDefault()
                if (!metaSupport.saveMeta || !metaSupport.loadMeta) return
                const formData = new FormData(metaSectionForm)
                const rawJson = String(formData.get('metaSection') || '{}').trim()
                let parsedSection
                try {
                    parsedSection = rawJson ? JSON.parse(rawJson) : {}
                } catch {
                    if (feedbackEl) feedbackEl.textContent = 'Metadata section JSON is invalid.'
                    return
                }
                if (!parsedSection || typeof parsedSection !== 'object') {
                    if (feedbackEl) feedbackEl.textContent = 'A metadata section must be a JSON object or array.'
                    return
                }
                const sectionKey = metaSectionForm.dataset.metaSection || '__attributes'
                const mergedMeta = { ...(metaPayload?.meta || {}) }
                if (sectionKey === '__attributes') {
                    for (const [key, value] of Object.entries(mergedMeta)) if (!value || typeof value !== 'object' || Array.isArray(value)) delete mergedMeta[key]
                    Object.assign(mergedMeta, parsedSection)
                } else if (sectionKey === 'remotes.origin') {
                    const remotes = { ...(mergedMeta.remotes || {}) }
                    if (Object.keys(parsedSection).length) remotes.origin = parsedSection
                    else delete remotes.origin
                    if (Object.keys(remotes).length) mergedMeta.remotes = remotes
                    else delete mergedMeta.remotes
                } else if (Object.keys(parsedSection).length) mergedMeta[sectionKey] = parsedSection
                else delete mergedMeta[sectionKey]
                if (feedbackEl) feedbackEl.textContent = 'Saving meta...'
                const saved = await metaSupport.saveMeta({
                    path: entry.path,
                    metaFile: metaPayload?.selectedMetaFile || 'meta.json',
                    meta: mergedMeta
                })
                const nextMeta = saved?.ok ? saved : await metaSupport.loadMeta(entry.path, metaPayload?.selectedMetaFile || '')
                const diffRes = entry.type === 'file' && metaSupport.loadGitDiff ? await metaSupport.loadGitDiff(entry.path) : { diff: '' }
                const currentFile = entry.type === 'file' && !isImagePath(entry.name) && metaSupport.loadFileContent ? await metaSupport.loadFileContent(entry.path) : { ok: true, content: '' }
                const fileCount = entry.type === 'directory'
                    ? (entry.path === path ? folderSummary.fileCount : ((await metaSupport.loadEntries?.(entry.path)) || []).filter((item) => item.type === 'file').length)
                    : null
                detailsPane.innerHTML = renderDetails(entry, nextMeta, diffRes.diff || '', fileCount, currentFile?.content || '', state.remoteContent || '', state.remoteError || '', state.remoteExists)
                bindDetailForms(entry, nextMeta, { ...state, fileContent: currentFile?.content || '' })
            }))

            fileContentForm?.addEventListener('submit', async (event) => {
                event.preventDefault()
                if (entry.type !== 'file' || !metaSupport.saveFileContent) return
                const formData = new FormData(fileContentForm)
                const nextContent = String(formData.get('fileContent') ?? '')
                if (feedbackEl) feedbackEl.textContent = 'Saving file...'
                const saved = await metaSupport.saveFileContent({ path: entry.path, content: nextContent })
                if (!saved?.ok) {
                    if (feedbackEl) feedbackEl.textContent = saved?.error || 'Unable to save file.'
                    return
                }
                const nextMeta = metaSupport.loadMeta ? await metaSupport.loadMeta(entry.path) : metaPayload
                const diffRes = entry.type === 'file' && metaSupport.loadGitDiff ? await metaSupport.loadGitDiff(entry.path) : { diff: '' }
                const currentFile = entry.type === 'file' && metaSupport.loadFileContent ? await metaSupport.loadFileContent(entry.path) : { ok: true, content: nextContent }
                const fileCount = entry.type === 'directory'
                    ? (entry.path === path ? folderSummary.fileCount : ((await metaSupport.loadEntries?.(entry.path)) || []).filter((item) => item.type === 'file').length)
                    : null
                if (feedbackEl) feedbackEl.textContent = 'File saved.'
                detailsPane.innerHTML = renderDetails(entry, nextMeta || {}, diffRes.diff || '', fileCount, currentFile?.content || '', state.remoteContent || '', state.remoteError || '', state.remoteExists)
                bindDetailForms(entry, nextMeta || {}, { ...state, fileContent: currentFile?.content || '' })
            })
            startFileWatch(entry, state.fileContent, diffViewer)
            metaSupport.onFileContextSidebarRendered?.(detailsPane)
        }

        const selectEntry = async (entry, contextTab = '') => {
            const selectionVersion = ++activeSelectionVersion
            stopFileWatch()
            activeEntry = entry
            activeWorkspaceContext = ['file', 'directory'].includes(entry.type)
                ? { path: entry.path, name: entry.name, section: metaSupport.section || 'data', type: entry.type }
                : null
            updateExplorerTab(entry)
            activeContextTab = contextTab || (metaSupport.sendCopilotMessage ? 'chat' : 'remote')
            const nextFolderContents = entry.type === 'directory' && entry.path !== path
                ? ((await metaSupport.loadEntries?.(entry.path)) || [])
                : entries
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            activeFolderContents = nextFolderContents
            metaSupport.onSelectPath?.(entry.type === 'file' || entry.path !== path ? entry.path : '')
            directorySplit?.classList.toggle('file-selected', entry.type === 'file')
            directorySplit?.classList.toggle('folder-selected', entry.type === 'directory')
            const selectedRows = mainContent.querySelectorAll('.dir-row.is-selected')
            selectedRows.forEach((node) => node.classList.remove('is-selected'))
            const selectedRow = mainContent.querySelector(`.dir-row[data-select-path="${CSS.escape(entry.path)}"]`)
            selectedRow?.classList.add('is-selected')
            const selectedFolderRows = mainContent.querySelectorAll('.folder-entry-row.is-selected')
            selectedFolderRows.forEach((node) => node.classList.remove('is-selected'))
            const selectedFolderRow = mainContent.querySelector(`.folder-entry-row[data-select-path="${CSS.escape(entry.path)}"]`)
            selectedFolderRow?.classList.add('is-selected')

            const metaPayload = isMetaEnabled && metaSupport.loadMeta
                ? await metaSupport.loadMeta(entry.path)
                : (rootMeta || {})
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            await loadSkillsForEntry(entry)
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            activeRemoteListing = entry.type === 'directory' && rootKind === 'content' && metaSupport.loadRemoteDirectory
                ? await metaSupport.loadRemoteDirectory(entry.path)
                : null
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            const diffRes = entry.type === 'file' && metaSupport.loadGitDiff
                ? await metaSupport.loadGitDiff(entry.path)
                : { diff: '' }
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            const fileContent = entry.type === 'file' && !isImagePath(entry.name) && metaSupport.loadFileContent
                ? await metaSupport.loadFileContent(entry.path)
                : { ok: true, content: '' }
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            const remoteResult = entry.type === 'file' && rootKind === 'content' && entry.name.toLowerCase().endsWith('.json') && metaSupport.loadRemoteFile
                ? await metaSupport.loadRemoteFile(entry.path)
                : null
            if (selectionVersion !== activeSelectionVersion || renderVersion !== directoryRenderVersion) return
            const comparisonState = {
                fileContent: fileContent?.content || '',
                remoteContent: remoteResult?.ok ? remoteResult.content : '',
                remoteError: remoteResult && !remoteResult.ok ? remoteResult.error || 'Remote comparison is unavailable.' : '',
                remoteExists: remoteResult?.ok ? remoteResult.exists !== false : null
            }
            const fileCount = entry.type === 'directory'
                ? activeFolderContents.filter((item) => item.type === 'file').length
                : null

            detailsPane.innerHTML = renderDetails(entry, metaPayload || {}, diffRes.diff || '', fileCount, fileContent?.content || '', comparisonState.remoteContent, comparisonState.remoteError, comparisonState.remoteExists)
            bindDetailForms(entry, metaPayload || {}, comparisonState)
        }

        mainContent.onclick = async (event) => {
            const tabPin = event.target.closest('[data-tab-pin]')
            if (tabPin) {
                const tab = explorerTabs.find((item) => item.id === tabPin.dataset.tabPin)
                if (tab) {
                    tab.pinned = !tab.pinned
                    saveExplorerTabs()
                    renderTabStrip()
                }
                return
            }

            const tabClose = event.target.closest('[data-tab-close]')
            if (tabClose) {
                const index = explorerTabs.findIndex((item) => item.id === tabClose.dataset.tabClose)
                if (index >= 0) {
                    const [closed] = explorerTabs.splice(index, 1)
                    if (closed.id === activeExplorerTab) {
                        const next = explorerTabs[Math.max(0, index - 1)]
                        activeExplorerTab = next?.id || ''
                        if (next) await metaSupport.activateTab?.(next)
                        else await metaSupport.activateTab?.({ path: closed.path.includes('/') ? closed.path.slice(0, closed.path.lastIndexOf('/')) : '', type: 'directory', section: closed.section })
                    }
                    saveExplorerTabs()
                    renderTabStrip()
                }
                return
            }

            const tabSelect = event.target.closest('[data-tab-select]')
            if (tabSelect) {
                const tab = explorerTabs.find((item) => item.id === tabSelect.dataset.tabSelect)
                if (tab) {
                    activeExplorerTab = tab.id
                    saveExplorerTabs()
                    renderTabStrip()
                    await metaSupport.activateTab?.(tab)
                }
                return
            }

            const tabAdd = event.target.closest('[data-tab-add]')
            if (tabAdd) {
                const tab = { id: `${rootKind}:${path}:new:${Date.now()}`, path, section: rootKind, type: 'directory', title: path.split('/').filter(Boolean).at(-1) || (rootKind === 'specs' ? '$specs' : rootKind === 'assets' ? 'assets' : '$content'), pinned: false }
                explorerTabs.push(tab)
                activeExplorerTab = tab.id
                saveExplorerTabs()
                renderTabStrip()
                metaSupport.onSelectPath?.('')
                await metaSupport.activateTab?.(tab)
                return
            }

            const addFile = event.target.closest('[data-add-file]')
            if (addFile) {
                if (!metaSupport.createFile) return
                const name = window.prompt('Enter a file name:', 'new-file.json')
                if (!name) return
                addFile.disabled = true
                const directory = activeEntry.type === 'directory' ? activeEntry.path : path
                try {
                    const created = await metaSupport.createFile({ directory, name: name.trim() })
                    if (!created?.ok) {
                        const feedback = detailsPane.querySelector('[data-meta-feedback]')
                        if (feedback) feedback.textContent = created?.error || 'Unable to create file.'
                        addFile.disabled = false
                        return
                    }
                    if (metaSupport.refreshDirectory) {
                        await metaSupport.refreshDirectory(created.path)
                    } else {
                        const feedback = detailsPane.querySelector('[data-meta-feedback]')
                        if (feedback) feedback.textContent = `${name.trim()} was created, but the folder could not be refreshed.`
                    }
                } catch (error) {
                    const feedback = detailsPane.querySelector('[data-meta-feedback]')
                    if (feedback) feedback.textContent = error?.message || 'The file could not be created. Please try again.'
                    addFile.disabled = false
                }
                return
            }

            const addFolder = event.target.closest('[data-add-folder]')
            if (addFolder) {
                if (!metaSupport.createFolder) return
                const name = window.prompt('Enter a folder name:')
                if (!name?.trim()) return
                addFolder.disabled = true
                const directory = activeEntry.type === 'directory' ? activeEntry.path : path
                try {
                    const created = await metaSupport.createFolder({ directory, name: name.trim() })
                    if (!created?.ok) {
                        const feedback = detailsPane.querySelector('[data-meta-feedback]')
                        if (feedback) feedback.textContent = created?.error || 'Unable to create folder.'
                        addFolder.disabled = false
                        return
                    }
                    if (metaSupport.refreshDirectory) await metaSupport.refreshDirectory()
                } catch (error) {
                    const feedback = detailsPane.querySelector('[data-meta-feedback]')
                    if (feedback) feedback.textContent = error?.message || 'The folder could not be created. Please try again.'
                    addFolder.disabled = false
                }
                return
            }

            const back = event.target.closest('[data-details-back]')
            if (back) {
                const pathToClose = activeEntry.path || ''
                const parentPath = pathToClose.includes('/') ? pathToClose.slice(0, pathToClose.lastIndexOf('/')) : ''
                await onOpenCrumb(parentPath)
                return
            }

            const fileLink = event.target.closest('.file-link')
            if (fileLink) event.preventDefault()

            const togglePin = event.target.closest('[data-toggle-pin]')
            if (togglePin) {
                if (!onTogglePin) return
                const pinned = await onTogglePin(togglePin.dataset.togglePin || '')
                togglePin.textContent = pinned ? 'Unpin' : 'Pin'
                togglePin.classList.toggle('is-pinned', pinned)
                return
            }

            const copyPath = event.target.closest('[data-copy-webpath]')
            if (copyPath) {
                await copyText(buildAbsoluteUrl(copyPath.dataset.copyWebpath), copyPath)
                return
            }

            const copyFolderPath = event.target.closest('[data-copy-folderwebpath]')
            if (copyFolderPath) {
                await copyText(buildAbsoluteUrl(copyFolderPath.dataset.copyFolderwebpath), copyFolderPath)
                return
            }

            const runCommandBtn = event.target.closest('[data-run-command]')
            if (runCommandBtn) {
                onUseCommand(runCommandBtn.dataset.runCommand || '')
                return
            }

            const openVsCode = event.target.closest('[data-open-vscode]')
            if (openVsCode) {
                await openInEditor(openVsCode.dataset.openVscode || '')
                return
            }

            const addLocal = event.target.closest('[data-add-local]')
            if (addLocal) {
                onAddLocalPath(addLocal.dataset.addLocal || '')
                return
            }

            const crumb = event.target.closest('[data-crumb-path]')
            if (crumb) {
                const next = crumb.dataset.crumbPath || ''
                onOpenCrumb(next)
                return
            }

            const openPath = event.target.closest('[data-open-path]')
            if (openPath) {
                const next = openPath.dataset.openPath
                onOpenFolder(next)
                onRefreshNav(next)
                return
            }

            const folderLink = event.target.closest('.folder-open-link')
            if (folderLink) {
                const next = folderLink.dataset.openPath
                onOpenFolder(next)
                onRefreshNav(next)
                return
            }

            const selectCard = event.target.closest('[data-select-path]')
            if (selectCard) {
                const selectPath = selectCard.dataset.selectPath || ''
                const entryType = selectCard.dataset.entryType || 'directory'
                const selectedEntry = {
                    type: entryType,
                    name: selectPath.split('/').filter(Boolean).at(-1) || '',
                    path: selectPath,
                    webPath: selectCard.dataset.webPath || '',
                    gitStatus: selectCard.dataset.gitStatus || 'clean',
                    cwdRelativePath: selectCard.dataset.cwdRelative || ''
                }
                await selectEntry(selectedEntry)
            }
        }

        bindDetailForms(folderSummary, rootMeta || {})
        const selectedEntry = metaSupport.selectedPath
            ? entries.find((entry) => {
                const entryPath = path ? `${path}/${entry.name}` : entry.name
                return entryPath === metaSupport.selectedPath
            })
            : null
        if (selectedEntry) {
            await selectEntry({ ...selectedEntry, path: metaSupport.selectedPath })
        }
    }

    const flattenConfig = (obj, prefix = '') => {
        if (obj == null || typeof obj !== 'object' || Array.isArray(obj)) {
            return [{ key: prefix || '(root)', value: obj }]
        }

        const keys = Object.keys(obj)
        if (!keys.length && prefix) {
            return [{ key: prefix, value: {} }]
        }

        return keys.flatMap((key) => {
            const nextKey = prefix ? `${prefix}.${key}` : key
            const value = obj[key]
            if (value != null && typeof value === 'object' && !Array.isArray(value)) {
                return flattenConfig(value, nextKey)
            }
            return [{ key: nextKey, value }]
        })
    }

    const toConfigValueString = (value) => {
        if (value == null) return ''
        if (typeof value === 'string') return value
        if (typeof value === 'number' || typeof value === 'boolean') return String(value)
        try {
            return JSON.stringify(value)
        } catch {
            return String(value)
        }
    }

    const renderConfig = async (configPayload, onRefresh, onSave, onRemove) => {
        const flattened = flattenConfig(configPayload?.data || {})
            .sort((a, b) => a.key.localeCompare(b.key))

        const configDescriptions = {
            logger: 'Control logging verbosity and module-specific debug details. Values: fatal, error, warn, info, debug, trace, silly.',
            application: 'Core configuration for host, theme, and application-specific settings.',
            services: 'Service endpoint definitions and resource-specific remote configurations.',
            auth: 'Management of sessions, user identity, and authentication tokens.',
            ux: 'User experience settings including interactive mode and display mode (cli/web).',
            navs: 'Custom navigation overrides and UI layout configuration extensions.',
            git: 'Optional repository settings for git-integrated flows.'
        }

        const groups = flattened.reduce((acc, item) => {
            const root = item.key.split('.')[0] || '(root)'
            if (!acc[root]) acc[root] = []
            acc[root].push(item)
            return acc
        }, {})

        const metaMap = await loadSettingsMeta()
        const settingTitles = {
            'ai.endpoint': 'AI endpoint',
            'ai.mode': 'AI mode',
            'ai.model': 'AI model',
            'ai.token': 'AI access token',
            'ai.type': 'AI provider type',
            'application.code': 'Application code',
            'application.host': 'Application host',
            'application.local': 'Local application settings file',
            'application.name': 'Application name',
            'application.title': 'Application title',
            'application.layout': 'Application layout',
            'logger.level': 'Logging level',
            'ux.copilot.position': 'Kito panel position',
            'ux.interactive': 'Interactive mode',
            'ux.layout.rightPaneWidth': 'Right pane width',
            'ux.mode': 'Workspace interface mode',
            'ux.progress.details': 'Progress details',
            'ux.progress.duration': 'Progress display duration',
            'ux.progress.position': 'Progress indicator position',
            'ux.progress.view': 'Progress indicator style',
            'ux.terminal.mode': 'Terminal display mode',
            'ux.terminal.position': 'Terminal panel position',
            'ux.theme.code': 'Theme',
            'ux.theme.mode': 'Theme appearance',
            'ux.theme.name': 'Theme name',
            'serve.folder': 'Web server folder',
            'serve.port': 'Web server port'
        }
        const humanizeSettingKey = (key) => key
            .split('.')
            .map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' '))
            .join(' · ')
            .replace(/\bai\b/gi, 'AI')
            .replace(/\bux\b/gi, 'UX')
            .replace(/\bapi\b/gi, 'API')
            .replace(/\bid\b/gi, 'ID')
            .replace(/\b\w/g, (letter) => letter.toUpperCase())

        const groupCards = Object.entries(groups).map(([root, items]) => {
            const description = configDescriptions[root.toLowerCase()] || ''
            const rows = items.map((item) => {
                const valueString = toConfigValueString(item.value)
                const meta = metaMap[item.key] || {}
                const type = meta.type || 'string'
                const displayName = settingTitles[item.key] || meta.label || humanizeSettingKey(item.key)

                let displayValue = valueString
                if (type === 'options' && meta.options) {
                    const choice = meta.options.find((c) => String(c.value) === String(item.value))
                    if (choice) {
                        displayValue = choice.name
                    }
                }

                let valDisplayHtml = `<code>${escapeHtml(displayValue)}</code>`
                if (type === 'boolean') {
                    const normalizedValue = String(item.value).toLowerCase()
                    const checked = (normalizedValue === 'true' || normalizedValue === '1' || item.value === true)
                    valDisplayHtml = `<input type="checkbox" class="config-checkbox" ${checked ? 'checked' : ''} disabled />`
                }

                return `
                  <tr class="config-pair">
                    <td><div class="config-key config-setting-title" title="${escapeHtml(displayName)}">${escapeHtml(displayName)}</div><code class="config-setting-key">${escapeHtml(item.key)}</code></td>
                    <td><div class="config-value" data-config-fill-key="${escapeHtml(item.key)}" data-config-fill-value="${escapeHtml(valueString)}">${valDisplayHtml}</div></td>
                    <td><button type="button" class="copy-btn config-remove-btn" data-config-remove-key="${escapeHtml(item.key)}" aria-label="Remove ${escapeHtml(item.key)}" title="Remove ${escapeHtml(item.key)}">Remove</button></td>
                  </tr>
                `
            }).join('')

            return `
              <section class="config-group-card" id="config-section-${escapeHtml(root)}">
                <header class="config-group-heading"><h3>${escapeHtml(root.toUpperCase())}</h3>${description ? `<p class="summary">${escapeHtml(description)}</p>` : ''}</header>
                <div class="config-table-wrap"><table class="config-settings-table"><thead><tr><th scope="col">Setting</th><th scope="col">Value</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>
              </section>
            `
        }).join('')

        const outputText = [configPayload?.output || '', configPayload?.error || '']
            .filter(Boolean)
            .join('\n')

        mainContent.innerHTML = await renderSectionTemplate('config', {
            CONFIG_OUTPUT: escapeHtml(outputText || '(No output)'),
            CONFIG_GROUPS: groupCards || '<section class="card"><p class="summary">No config values found.</p></section>'
        })

        const addBtn = mainContent.querySelector('#config-add-btn')
        addBtn?.addEventListener('click', async () => {
            const key = prompt('Enter configuration key (e.g., application.host):')
            if (!key) return
            const value = prompt(`Enter value for ${key}:`)
            if (value === null) return
            try {
                await onSave(key, value)
                const next = await onRefresh()
                await renderConfig(next, onRefresh, onSave, onRemove)
            } catch (err) {
                alert(`Error saving config: ${err.message}`)
            }
        })

        mainContent.onclick = async (event) => {
            const removeBtn = event.target.closest('[data-config-remove-key]')
            if (removeBtn) {
                const key = removeBtn.dataset.configRemoveKey
                if (!key || !window.confirm(`Remove ${key} from the active environment and default settings?`)) return
                removeBtn.disabled = true
                try {
                    await onRemove(key)
                    const next = await onRefresh()
                    await renderConfig(next, onRefresh, onSave, onRemove)
                } catch (err) {
                    removeBtn.disabled = false
                    alert(`Error removing config: ${err.message}`)
                }
                return
            }

            const fillBtn = event.target.closest('[data-config-fill-key]')
            if (fillBtn) {
                const key = fillBtn.dataset.configFillKey
                const pair = fillBtn.closest('.config-pair')
                if (!pair) return
                const valueContainer = pair.querySelector('.config-value')
                if (!valueContainer) return

                if (fillBtn.dataset.isEditing === 'true') {
                    // If already editing but blurred, re-focus
                    const input = valueContainer.querySelector('.inline-config-input, .config-checkbox')
                    if (input && input.style.display === 'none') {
                        valueContainer.dispatchEvent(new Event('focusin', { bubbles: true }))
                        input.focus()
                    }
                    return
                }

                const currentValue = fillBtn.dataset.configFillValue
                const isEncryptedInitial = currentValue === '******'

                const metaMap = await loadSettingsMeta()
                const meta = metaMap[key] || {}
                const type = meta.type || 'string'

                fillBtn.dataset.isEditing = 'true'
                fillBtn.classList.add('is-editing')

                let inputEl
                if (type === 'boolean') {
                    inputEl = document.createElement('input')
                    inputEl.className = 'config-checkbox'
                    inputEl.type = 'checkbox'
                    const normalizedValue = String(currentValue).toLowerCase()
                    inputEl.checked = (normalizedValue === 'true' || normalizedValue === '1')
                } else if (type === 'options' && meta.options) {
                    inputEl = document.createElement('select')
                    inputEl.className = 'terminal-input inline-config-input'
                    meta.options.forEach((choice) => {
                        const opt = document.createElement('option')
                        opt.value = choice.value
                        opt.textContent = choice.name
                        if (String(choice.value) === String(currentValue)) {
                            opt.selected = true
                        }
                        inputEl.appendChild(opt)
                    })
                } else {
                    inputEl = document.createElement('input')
                    inputEl.className = 'terminal-input inline-config-input'
                    inputEl.type = type === 'number' ? 'number' : 'text'
                    inputEl.value = isEncryptedInitial ? '' : currentValue
                    inputEl.placeholder = isEncryptedInitial ? '(Enter new secret)' : 'Value'
                }

                const encryptCheck = document.createElement('input')
                encryptCheck.type = 'checkbox'
                encryptCheck.className = 'config-checkbox'
                encryptCheck.checked = isEncryptedInitial

                const encryptLabel = document.createElement('label')
                encryptLabel.className = 'encrypt-label'
                encryptLabel.appendChild(encryptCheck)
                encryptLabel.appendChild(document.createTextNode('Encrypt'))

                const unsavedMark = document.createElement('span')
                unsavedMark.className = 'unsaved-mark'
                unsavedMark.textContent = '*'
                unsavedMark.style.display = 'none'

                const staticView = document.createElement('code')
                staticView.className = 'static-edit-view'
                staticView.style.display = 'none'

                const saveBtn = document.createElement('button')
                saveBtn.className = 'terminal-run inline-save'
                saveBtn.textContent = 'Save'

                const cancelBtn = document.createElement('button')
                cancelBtn.className = 'terminal-run inline-cancel'
                cancelBtn.textContent = 'Cancel'

                const actionArea = document.createElement('div')
                actionArea.className = 'inline-actions'
                actionArea.style.marginLeft = 'auto'
                actionArea.appendChild(saveBtn)
                actionArea.appendChild(cancelBtn)

                const editorWrapper = document.createElement('div')
                editorWrapper.className = 'inline-editor'
                editorWrapper.appendChild(inputEl)
                editorWrapper.appendChild(staticView)
                editorWrapper.appendChild(unsavedMark)
                editorWrapper.appendChild(encryptLabel)
                editorWrapper.appendChild(actionArea)

                const originalValueHtml = valueContainer.innerHTML
                valueContainer.innerHTML = ''
                valueContainer.appendChild(editorWrapper)

                const getInputValue = () => {
                    if (type === 'boolean') return String(inputEl.checked)
                    return inputEl.value
                }

                const checkChanges = () => {
                    const currentVal = getInputValue()
                    const hasChanged = String(currentVal) !== String(currentValue) || encryptCheck.checked !== isEncryptedInitial
                    unsavedMark.style.display = hasChanged ? 'inline-block' : 'none'
                    staticView.textContent = currentVal || (isEncryptedInitial ? '******' : '(empty)')
                }

                inputEl.addEventListener('input', checkChanges)
                inputEl.addEventListener('change', checkChanges)
                encryptCheck.addEventListener('change', checkChanges)

                let blurTimeout = null
                editorWrapper.addEventListener('focusin', () => {
                    if (blurTimeout) clearTimeout(blurTimeout)
                    inputEl.style.display = (type === 'boolean') ? 'inline-block' : 'inline-block'
                    encryptLabel.style.display = 'inline-flex'
                    actionArea.style.display = 'flex'
                    staticView.style.display = 'none'
                })

                editorWrapper.addEventListener('focusout', () => {
                    blurTimeout = setTimeout(() => {
                        if (!editorWrapper.contains(document.activeElement)) {
                            inputEl.style.display = 'none'
                            encryptLabel.style.display = 'none'
                            actionArea.style.display = 'none'
                            staticView.style.display = 'inline'
                            checkChanges()
                        }
                    }, 150)
                })

                inputEl.focus()

                const cleanup = () => {
                    fillBtn.dataset.isEditing = 'false'
                    fillBtn.classList.remove('is-editing')
                    valueContainer.innerHTML = originalValueHtml
                }

                cancelBtn.onclick = (e) => {
                    e.stopPropagation()
                    cleanup()
                }

                saveBtn.onclick = async (e) => {
                    e.stopPropagation()
                    const newValue = getInputValue()
                    const encryptValue = encryptCheck.checked
                    try {
                        await onSave(key, newValue, encryptValue)
                        const next = await onRefresh()
                        await renderConfig(next, onRefresh, onSave, onRemove)
                    } catch (err) {
                        alert(`Error: ${err.message}`)
                        cleanup()
                    }
                }
            }

            const refreshBtn = event.target.closest('[data-config-refresh]')
            if (refreshBtn) {
                const next = await onRefresh()
                await renderConfig(next, onRefresh, onSave, onRemove)
            }
        }

    }

    const renderHelp = async (documentPath = '') => {
        if (documentPath) {
            const normalizedPath = String(documentPath).replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
            mainContent.innerHTML = `<section class="docs-index docs-index-standalone"><div class="docs-index-document-toolbar"><button type="button" class="docs-index-back" data-help-overview>← Back to Help</button><span>${escapeHtml(normalizedPath)}</span></div><article class="docs-markdown" aria-live="polite"><p class="summary">Loading guide…</p></article></section>`
            const markdownPane = mainContent.querySelector('.docs-markdown')
            try {
                const response = await fetch(`/api/docs?${new URLSearchParams({ path: normalizedPath })}`)
                const markdown = await response.text()
                if (!response.ok) throw new Error('Documentation guide is unavailable.')
                markdownPane.innerHTML = renderDocumentationMarkdown(markdown, normalizedPath)
            } catch (error) {
                markdownPane.innerHTML = '<p class="summary">This guide could not be loaded.</p>'
            }
            mainContent.onclick = (event) => {
                if (event.target.closest('[data-help-overview]')) {
                    renderHelp()
                    return
                }
                const linkedDocument = event.target.closest('[data-docs-file]')
                if (linkedDocument) {
                    event.preventDefault()
                    renderHelp(linkedDocument.dataset.docsFile || '')
                }
            }
            return
        }
        mainContent.innerHTML = await renderSectionTemplate('help')
        const docsSection = document.createElement('section')
        docsSection.className = 'docs-index'
        docsSection.innerHTML = '<header><h2>Workspace documentation</h2><p class="summary">Guides and feature references from this project’s <code>docs/</code> folder.</p></header><nav class="docs-index-navigation" aria-label="Documentation folder path"></nav><div class="docs-index-grid" aria-live="polite"><p class="summary">Loading workspace docs…</p></div>'
        mainContent.querySelector('.help-grid')?.append(docsSection)
        const docsGrid = docsSection.querySelector('.docs-index-grid')
        const docsNavigation = docsSection.querySelector('.docs-index-navigation')
        let docsRequestVersion = 0
        const renderDocsBreadcrumbs = (folderPath = '', documentName = '') => {
            const segments = folderPath ? folderPath.split('/') : []
            docsNavigation.innerHTML = [
                '<button type="button" class="docs-index-crumb" data-docs-path="">docs</button>',
                ...segments.map((segment, index) => {
                    const segmentPath = segments.slice(0, index + 1).join('/')
                    return `<span aria-hidden="true">/</span><button type="button" class="docs-index-crumb" data-docs-path="${escapeHtml(segmentPath)}">${escapeHtml(segment)}</button>`
                }),
                ...(documentName ? [`<span aria-hidden="true">/</span><span class="docs-index-current" aria-current="page">${escapeHtml(documentName)}</span>`] : [])
            ].join('')
        }
        const renderDocsFolder = async (folderPath = '') => {
            const requestVersion = ++docsRequestVersion
            const normalizedPath = String(folderPath || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
            docsGrid.innerHTML = '<p class="summary">Loading folder…</p>'
            try {
                const query = normalizedPath ? `?${new URLSearchParams({ path: normalizedPath })}` : ''
                const response = await fetch(`/api/docs${query}`)
                const result = await response.json()
                if (!response.ok || !Array.isArray(result.directories) || !Array.isArray(result.documents)) throw new Error('Documentation folder is unavailable.')
                if (requestVersion !== docsRequestVersion) return

                renderDocsBreadcrumbs(normalizedPath)
                const folders = result.directories.map((directory) => `<article class="docs-index-item docs-index-folder"><h3>${escapeHtml(directory.name)}</h3><p>Folder</p><button type="button" class="docs-index-open-folder" data-docs-path="${escapeHtml(directory.path)}">Open folder</button></article>`)
                const documents = result.documents.map((doc) => `<article class="docs-index-item"><h3>${escapeHtml(doc.title)}</h3><p>${escapeHtml(doc.excerpt || 'Open this guide for details.')}</p><button type="button" class="docs-index-open-document" data-docs-file="${escapeHtml(doc.path)}">Read guide</button><span class="docs-index-document-path">${escapeHtml(doc.path)}</span></article>`)
                docsGrid.innerHTML = folders.concat(documents).join('') || '<p class="summary">This folder contains no subfolders or Markdown guides.</p>'
            } catch (error) {
                if (requestVersion !== docsRequestVersion) return
                docsNavigation.innerHTML = ''
                docsGrid.innerHTML = '<p class="summary">Documentation folder is temporarily unavailable.</p>'
            }
        }
        const renderDocsDocument = async (documentPath = '') => {
            const normalizedPath = String(documentPath || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
            if (!normalizedPath) return
            const requestVersion = ++docsRequestVersion
            const parentPath = normalizedPath.includes('/') ? normalizedPath.slice(0, normalizedPath.lastIndexOf('/')) : ''
            const documentName = normalizedPath.split('/').pop()
            docsGrid.innerHTML = '<p class="summary">Loading guide…</p>'
            renderDocsBreadcrumbs(parentPath, documentName)
            try {
                const response = await fetch(`/api/docs?${new URLSearchParams({ path: normalizedPath })}`)
                const markdown = await response.text()
                if (!response.ok) throw new Error('Documentation guide is unavailable.')
                if (requestVersion !== docsRequestVersion) return
                docsGrid.innerHTML = `<article class="docs-index-document"><div class="docs-index-document-toolbar"><button type="button" class="docs-index-back" data-docs-path="${escapeHtml(parentPath)}">← Back to ${escapeHtml(parentPath.split('/').pop() || 'docs')}</button><span>${escapeHtml(normalizedPath)}</span></div><div class="docs-markdown">${renderDocumentationMarkdown(markdown, normalizedPath)}</div></article>`
            } catch (error) {
                if (requestVersion !== docsRequestVersion) return
                docsGrid.innerHTML = '<p class="summary">This guide could not be loaded.</p>'
            }
        }
        docsSection.addEventListener('click', (event) => {
            const documentButton = event.target.closest('[data-docs-file]')
            if (documentButton) {
                if (documentButton.tagName === 'A') event.preventDefault()
                renderDocsDocument(documentButton.dataset.docsFile || '')
                return
            }
            const navigationButton = event.target.closest('[data-docs-path]')
            if (navigationButton) renderDocsFolder(navigationButton.dataset.docsPath || '')
        })
        try {
            await renderDocsFolder()
            if (documentPath) await renderDocsDocument(documentPath)
        } catch (error) {
            docsGrid.innerHTML = '<p class="summary">Documentation folder is temporarily unavailable.</p>'
        }
        mainContent.onclick = null
    }

    const renderChangelog = (markdown) => {
        const inline = (text) => escapeHtml(text)
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
        const blocks = []
        let paragraph = []
        let listItems = []

        const flushParagraph = () => {
            if (!paragraph.length) return
            blocks.push(`<p>${inline(paragraph.join(' '))}</p>`)
            paragraph = []
        }
        const flushList = () => {
            if (!listItems.length) return
            blocks.push(`<ul>${listItems.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`)
            listItems = []
        }

        String(markdown || '').split(/\r?\n/).forEach((line) => {
            const heading = line.match(/^(#{1,3})\s+(.+)$/)
            if (heading) {
                flushParagraph()
                flushList()
                const level = Math.min(4, heading[1].length)
                blocks.push(`<h${level}>${inline(heading[2])}</h${level}>`)
                return
            }
            if (/^[-*]\s+/.test(line)) {
                flushParagraph()
                listItems.push(line.replace(/^[-*]\s+/, ''))
                return
            }
            if (!line.trim()) {
                flushParagraph()
                flushList()
                return
            }
            paragraph.push(line.trim())
        })

        flushParagraph()
        flushList()
        const releases = []
        const introduction = []
        let release = null
        blocks.forEach((block) => {
            if (/^<h2>(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}<\/h2>$/.test(block)) return
            const versionHeading = block.match(/^<h[23]>\[([^<]+)\](?:\s+-\s+([^<]+))?<\/h[23]>$/)
            if (versionHeading) {
                const version = versionHeading[1].trim()
                const dateAndDescription = (versionHeading[2] || '').trim()
                const dateMatch = dateAndDescription.match(/^(\d{4}-\d{2}-\d{2})(?:\s+[—–-]\s+(.+))?$/)
                release = {
                    version,
                    date: dateMatch?.[1] || dateAndDescription,
                    description: dateMatch?.[2] || '',
                    content: []
                }
                releases.push(release)
            } else if (release) release.content.push(block)
            else introduction.push(block)
        })
        const titleBlock = introduction.find((block) => /^<h1>/.test(block))
        const introContent = introduction.filter((block) => block !== titleBlock)
        const title = titleBlock?.replace(/^<h1>/, '').replace(/<\/h1>$/, '') || 'OA CLI Changelog'
        releases.forEach((item, index) => {
            const typeIndex = item.content.findIndex((block) => /^<p><strong>Release type:<\/strong>\s*(Major|Minor|Patch)<\/p>$/i.test(block))
            if (typeIndex >= 0) {
                item.type = item.content[typeIndex].match(/(Major|Minor|Patch)<\/p>$/i)?.[1] || ''
                item.content.splice(typeIndex, 1)
            }
            const summaryIndex = item.content.findIndex((block) => /^<p><strong>Summary:<\/strong>/.test(block))
            if (summaryIndex >= 0) {
                item.description = item.content[summaryIndex].replace(/^<p><strong>Summary:<\/strong>\s*/, '').replace(/<\/p>$/, '')
                item.content.splice(summaryIndex, 1)
            }
            const currentVersion = item.version.match(/^(\d+)\.(\d+)\.(\d+)/)
            const previousVersion = releases[index + 1]?.version.match(/^(\d+)\.(\d+)\.(\d+)/)
            if (!item.type && currentVersion && previousVersion) {
                const [, major, minor, patch] = currentVersion.map(Number)
                const [, previousMajor, previousMinor, previousPatch] = previousVersion.map(Number)
                item.type = major !== previousMajor ? 'Major' : minor !== previousMinor ? 'Minor' : patch !== previousPatch ? 'Patch' : ''
            }
            const legacySummaryIndex = item.content.findIndex((block) => /^<p>/.test(block))
            const firstCategoryIndex = item.content.findIndex((block) => /^<h[34]>/.test(block))
            if (!item.description && legacySummaryIndex >= 0 && legacySummaryIndex < (firstCategoryIndex < 0 ? item.content.length : firstCategoryIndex)) {
                item.description = item.content[legacySummaryIndex].replace(/^<p>/, '').replace(/<\/p>$/, '')
                item.content.splice(legacySummaryIndex, 1)
            }
        })
        mainContent.innerHTML = `<article class="changelog-view"><header class="changelog-intro"><h1>${title}</h1>${introContent.join('')}</header><ol class="changelog-timeline">${releases.map((item) => {
            const date = item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
                ? `<time class="changelog-release-date" datetime="${escapeHtml(item.date)}">${escapeHtml(item.date)}</time>`
                : item.date ? `<span class="changelog-release-date">${escapeHtml(item.date)}</span>` : ''
            const type = item.type ? `<p class="changelog-release-type">${escapeHtml(item.type)} release</p>` : ''
            const description = item.description ? `<p class="changelog-release-description">${item.description}</p>` : ''
            return `<li class="changelog-release"><div class="changelog-release-meta">${date}</div><div class="changelog-release-content"><h2 class="changelog-release-version">${escapeHtml(item.version)}</h2>${type}${description}${item.content.join('')}</div></li>`
        }).join('')}</ol></article>`
        mainContent.onclick = null
    }

    const renderContext = async (contextData) => {
        mainContent.innerHTML = await renderSectionTemplate('context', {
            ENV: escapeHtml(contextData.env),
            TENANT: escapeHtml(contextData.tenant),
            ORGANIZATION: escapeHtml(contextData.organization),
            APPLICATION: escapeHtml(contextData.application),
            USER_NAME: escapeHtml(contextData.user),
            USER_ROLE: escapeHtml(contextData.role),
            SESSION_TOKEN: escapeHtml(contextData.session?.token ? `${contextData.session.token.slice(0, 10)}...` : 'N/A'),
            SESSION_EXPIRES: escapeHtml(contextData.session?.expiresAt || 'N/A'),
            SESSION_REMAINING: escapeHtml(contextData.session?.remainingMs != null ? `${Math.floor(contextData.session.remainingMs / 1000)}s` : 'N/A')
        })

        const groups = mainContent.querySelectorAll('.config-group-card')
        const contextVariables = {
            SESSION: {
                Token: 'context.session.token',
                Expires: 'context.session.expiresAt',
                Remaining: 'context.session.remainingMs'
            },
            WORKSPACE: {
                Environment: 'context.env',
                Tenant: 'context.tenant.code',
                Organization: 'context.organization.code',
                Application: 'context.application.code'
            },
            USER: {
                Name: 'context.user',
                Role: 'context.role'
            }
        }
        groups.forEach((group) => {
            const h3 = group.querySelector('h3')
            const groupVariables = contextVariables[h3?.textContent?.trim()]
            group.querySelectorAll('.config-pair').forEach((pair) => {
                const label = pair.querySelector('.config-key')?.textContent?.replace(/:\s*$/, '').trim()
                const variable = groupVariables?.[label]
                if (!variable) return

                const btn = document.createElement('button')
                btn.type = 'button'
                btn.className = 'copy-btn context-variable-copy'
                btn.textContent = 'Copy variable'
                btn.setAttribute('aria-label', `Copy {{${variable}}}`)
                btn.title = `Copy {{${variable}}}`
                btn.onclick = async () => { await copyText(`{{${variable}}}`, btn) }
                pair.appendChild(btn)
            })

            const footer = document.createElement('section')
            footer.className = 'details-footer'
            footer.style.marginTop = '1rem'
            footer.style.borderTop = '1px solid var(--border-color)'
            footer.style.paddingTop = '1rem'

            const actionDiv = document.createElement('div')
            actionDiv.className = 'example-actions'

            const addCopyUrl = (label, segment) => {
                const btn = document.createElement('button')
                btn.type = 'button'
                btn.className = 'copy-btn'
                btn.textContent = `Copy ${label} JSON URL`
                btn.onclick = async () => {
                    const url = `${window.location.origin}/$context/${segment}`
                    await copyText(url, btn)
                }
                actionDiv.appendChild(btn)
            }

            if (h3.textContent === 'SESSION') {
                addCopyUrl('Session', 'session')
            } else if (h3.textContent === 'WORKSPACE') {
                addCopyUrl('Env', 'env')
                addCopyUrl('Tenant', 'tenant')
                addCopyUrl('Org', 'organization')
                addCopyUrl('App', 'application')
            } else if (h3.textContent === 'USER') {
                addCopyUrl('User', 'user')
                addCopyUrl('Role', 'role')
            }

            footer.appendChild(actionDiv)
            group.appendChild(footer)
        })

        mainContent.onclick = null
    }

    return {
        renderHome,
        renderDirectoryContent,
        getOpenWorkspaceContext: () => activeWorkspaceContext ? { ...activeWorkspaceContext } : null,
        recordSpecRunResult: (command, result, selectedSpecPath = '') => {
            if (!/^\s*oa\s+test\b/i.test(String(command || ''))) return
            const specPath = normalizeSpecPath(selectedSpecPath || specPathFromCommand(command))
            if (!specPath) return
            let stdout = String(result.stdout || '')
            let responseData
            const responseMatch = stdout.match(/(?:^|\r?\n)__OA_SPEC_RESPONSE_JSON__(\{[^\r\n]*\})(?=\r?\n|$)/)
            if (responseMatch) {
                try { responseData = JSON.parse(responseMatch[1]).data } catch { /* keep raw command output when marker JSON is invalid */ }
                stdout = stdout.replace(responseMatch[0], '').trim()
            }
            const specRunResult = { command: String(command), ...result, stdout, ...(responseData !== undefined ? { responseData } : {}), at: new Date().toISOString() }
            specRunResults[specPath] = specRunResult
            try { localStorage.setItem('oa.spec.lastRuns', JSON.stringify(specRunResults)) } catch { /* session-only if storage is unavailable */ }
            const resultPanel = mainContent.querySelector('[data-spec-last-run]')
            if (resultPanel?.dataset.specPath === specPath) resultPanel.innerHTML = renderSpecRunResult(specRunResult)
        },
        renderConfig,
        renderHelp,
        renderChangelog,
        renderContext
    }
}
