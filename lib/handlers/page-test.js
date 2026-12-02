import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import * as context from '../../src/providers/context.js'
import { settings } from '../helpers/data.js'

const controls = (node, control) => {
    if (!node || typeof node !== 'object') return false
    if (Array.isArray(node)) return node.some(item => controls(item, control))
    if (node.control === control) return true
    return Object.values(node).some(value => controls(value, control))
}

const validatePageMetadata = async (page, schemaPath) => {
    const required = ['code', 'title', 'url', 'meta']
    const missing = required.filter(key => page[key] === undefined || page[key] === null || page[key] === '')
    if (missing.length) {
        throw new Error(`Navigation metadata is missing required fields: ${missing.join(', ')}`)
    }
    if (typeof page.url !== 'string') {
        throw new Error('Navigation metadata field "url" must be a string.')
    }
    if (!Array.isArray(page.meta?.layout?.sections)) {
        throw new Error('Navigation metadata must define meta.layout.sections as an array.')
    }
    if (!fs.existsSync(schemaPath)) {
        throw new Error(`Navigation schema not found: ${path.relative(context.paths('$cwd'), schemaPath)}`)
    }

    const Ajv2020 = (await import('ajv/dist/2020.js')).default
    const ajv = new Ajv2020({ allErrors: true, strict: false })
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'))
    const validate = ajv.compile(schema)
    if (!validate(page.meta)) {
        const messages = (validate.errors || []).map(error => `${error.instancePath || '(root)'} ${error.message || 'is invalid'}`)
        throw new Error(`Navigation metadata failed schema validation:\n${messages.join('\n')}`)
    }
}

const fulfillJson = (route, body) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body)
})

const mockSignupApi = async (page, calls) => {
    const sessionId = `oa-playwright-${Date.now()}`
    await page.route('**/sessions**', async route => {
        const request = route.request()
        const pathname = new URL(request.url()).pathname.replace(/\/+$/, '')
        if (request.method() === 'POST' && /\/sessions\/[^/]+\/activate$/.test(pathname)) {
            calls.add('activate-session')
            return fulfillJson(route, { id: sessionId, token: 'oa-playwright-test-token' })
        }
        if (request.method() === 'POST' && pathname.endsWith('/sessions')) {
            calls.add('create-session')
            return fulfillJson(route, { id: sessionId })
        }
        return route.continue()
    })
    await page.route('**/users/my**', async route => {
        if (route.request().method() === 'PUT') {
            calls.add('set-password')
            return fulfillJson(route, {})
        }
        return route.continue()
    })
    await page.route('**/roles**', async route => {
        if (route.request().method() === 'POST' && new URL(route.request().url()).pathname.replace(/\/+$/, '').endsWith('/roles')) {
            calls.add('create-role')
            return fulfillJson(route, { id: 'oa-playwright-test-role' })
        }
        return route.continue()
    })
}

const clickPrimary = async (page) => {
    const button = page.locator('oa-signup button.primary-button').first()
    await button.waitFor({ state: 'visible' })
    if (await button.isDisabled()) throw new Error(`Signup action "${await button.textContent()}" is disabled.`)
    await button.click()
}

const assertAlertContains = async (page, expected) => {
    const alert = page.locator('oa-signup [role="alert"]')
    await alert.waitFor({ state: 'visible' })
    const actual = (await alert.textContent()) || ''
    if (!actual.includes(expected)) throw new Error(`Expected signup validation message "${expected}", received "${actual.trim()}".`)
}

const runSignupFlow = async (page, pageMetadata) => {
    const signup = controls(pageMetadata.meta, 'signup')
    if (!signup) return

    const signupControl = (() => {
        const find = (node) => {
            if (!node || typeof node !== 'object') return null
            if (Array.isArray(node)) {
                for (const item of node) {
                    const match = find(item)
                    if (match) return match
                }
                return null
            }
            if (node.control === 'signup') return node
            for (const value of Object.values(node)) {
                const match = find(value)
                if (match) return match
            }
            return null
        }
        return find(pageMetadata.meta)
    })()
    const steps = signupControl?.options?.steps || []
    const userStep = steps.find(step => step.code === 'user')
    const identityType = userStep?.identityTypes?.[0]
    if (!identityType?.verify?.action?.label) {
        throw new Error('Signup metadata must configure a verifiable identity type with an OTP action.')
    }

    await page.locator('oa-signup').waitFor({ state: 'visible' })
    await page.locator('#signup-first-name').fill('Playwright')
    await page.locator('#signup-last-name').fill('Test')

    const identity = page.locator('#signup-identity')
    const invalidIdentity = identityType.validators?.pattern ? 'invalid' : ''
    await identity.fill(invalidIdentity)
    await clickPrimary(page)
    const validationMessage = identityType.validators?.pattern?.message || identityType.validators?.required?.message
    if (!validationMessage) throw new Error('Signup identity metadata must define a required or pattern validation message.')
    await assertAlertContains(page, validationMessage)

    const uniqueId = `${Date.now()}`
    const validIdentity = identityType.code === 'mobile'
        ? `555${uniqueId.slice(-7).padStart(7, '0')}`
        : `oa-playwright-${uniqueId}@example.test`
    await identity.fill(validIdentity)
    await clickPrimary(page)

    await page.locator('#signup-otp').waitFor({ state: 'visible' })
    await page.locator('#signup-otp').fill('123456')
    await page.getByRole('button', { name: identityType.verify.action.label, exact: true }).click()

    const credentialsStep = steps.find(step => step.code === 'credentials')
    const passwordMethod = credentialsStep?.methods?.find(method => method.code === 'password') || credentialsStep?.methods?.[0]
    if (!passwordMethod) throw new Error('Signup metadata must configure a credential method.')
    await page.locator('#signup-password').waitFor({ state: 'visible' })
    const password = 'Playwright123!'
    await page.locator('#signup-password').fill(password)
    await page.locator('#signup-confirm-password').fill(`${password}mismatch`)
    await clickPrimary(page)
    if (passwordMethod.validators?.match?.message) {
        await assertAlertContains(page, passwordMethod.validators.match.message)
    }
    await page.locator('#signup-confirm-password').fill(password)
    await clickPrimary(page)

    const roles = page.getByRole('listbox', { name: 'Available roles' })
    await roles.waitFor({ state: 'visible' })
    const firstRole = roles.getByRole('button').first()
    await firstRole.waitFor({ state: 'visible' })
    await firstRole.click()
    await clickPrimary(page)

    const organizationCode = page.locator('#signup-organization-code')
    if (await organizationCode.count() && await organizationCode.isVisible()) {
        await organizationCode.fill(`oa-test-${uniqueId}`)
        const organizationName = page.locator('#signup-organization-name')
        if (await organizationName.isVisible()) await organizationName.fill('OA Playwright Test')
    }
    const tenantCode = page.locator('#signup-tenant-code')
    if (await tenantCode.count() && await tenantCode.isVisible()) {
        await tenantCode.fill(`oa-test-${uniqueId}`)
        const tenantName = page.locator('#signup-tenant-name')
        if (await tenantName.isVisible()) await tenantName.fill('OA Playwright Test')
    }
    const teamStepLabel = steps.find(step => step.code === 'team')?.label
    const currentStepLabel = (await page.locator('oa-signup .wizard-step').textContent()) || ''
    if (teamStepLabel && currentStepLabel.includes(teamStepLabel)) {
        await clickPrimary(page)
    }

    await page.locator('oa-signup .signup-summary').waitFor({ state: 'visible' })
    await clickPrimary(page)
    await page.locator('oa-signup .signup-complete').waitFor({ state: 'visible' })
}

const cssEscape = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')

const getInputLocator = async (page, key) => {
    const escaped = cssEscape(key)
    const candidates = [
        page.getByRole('textbox', { name: key, exact: false }),
        page.getByLabel(key, { exact: false }),
        page.getByPlaceholder(key, { exact: false }),
        page.locator(`[name="${escaped}"]`),
        page.locator(`#${escaped}`)
    ]

    for (const candidate of candidates) {
        if (await candidate.count()) return candidate.first()
    }

    throw new Error(`Input "${key}" was not found by accessible name, label, placeholder, name, or id.`)
}

const getSelectorLocator = async (page, selector, { clickable = false } = {}) => {
    if (!selector || typeof selector !== 'object') {
        throw new Error('A selector object is required.')
    }
    if (selector.key) return getInputLocator(page, selector.key)
    if (selector.label) return page.getByLabel(selector.label, { exact: false }).first()
    if (selector.text) {
        if (clickable) {
            const button = page.getByRole('button', { name: selector.text, exact: true })
            if (await button.count()) return button.first()
        }
        return page.getByText(selector.text, { exact: true }).first()
    }

    throw new Error('Selector must define text, label, or key.')
}

const getWaitLocator = async (page, wait) => {
    if (wait.for === 'text') {
        if (typeof wait.value !== 'string' || !wait.value) {
            throw new Error('Text waits must define a non-empty value.')
        }
        return page.getByText(wait.value, { exact: false }).first()
    }
    if (wait.for === 'selector') {
        return getSelectorLocator(page, wait.selector)
    }
    throw new Error(`Unsupported wait type "${wait.for}".`)
}

const formatValidationResult = (passed, field, actual, expected) => ({
    result: passed ? 'pass' : 'fail',
    field,
    actual: String(actual ?? ''),
    expected: String(expected ?? '')
})

const validateAssertion = async (page, validation, targetUrl) => {
    switch (validation.type) {
        case 'page': {
            const actual = new URL(page.url()).pathname
            const expected = new URL(validation.path, targetUrl).pathname
            return formatValidationResult(actual === expected, 'Page route', actual, expected)
        }
        case 'text': {
            const locator = page.getByText(validation.value, { exact: false })
            const count = await locator.count()
            let visibleText = ''
            for (let index = 0; index < count; index++) {
                const candidate = locator.nth(index)
                if (await candidate.isVisible()) {
                    visibleText = (await candidate.innerText()).trim()
                    break
                }
            }
            const state = validation.state || 'visible'
            const passed = state === 'hidden' ? !visibleText : Boolean(visibleText)
            return formatValidationResult(
                passed,
                `Text "${validation.value}"`,
                visibleText ? `visible: ${visibleText}` : 'not visible',
                state
            )
        }
        case 'value': {
            const locator = validation.key
                ? await getInputLocator(page, validation.key)
                : await getSelectorLocator(page, validation.selector)
            const actual = await locator.inputValue()
            const sensitive = /password|otp|secret/i.test(validation.key || validation.selector?.key || '')
            return formatValidationResult(
                actual === validation.value,
                `Value "${validation.key || validation.selector?.key || 'input'}"`,
                sensitive ? (actual === validation.value ? '[MATCH]' : '[MISMATCH]') : actual,
                sensitive ? '[MATCH]' : validation.value
            )
        }
        case 'visible':
        case 'hidden': {
            const locator = await getSelectorLocator(page, validation.selector)
            const count = await locator.count()
            const visible = count > 0 && await locator.isVisible()
            const expectedVisible = validation.type === 'visible'
            return formatValidationResult(
                visible === expectedVisible,
                `Selector ${validation.type}`,
                visible ? 'visible' : 'not visible',
                validation.type
            )
        }
        default:
            throw new Error(`Unsupported validation type "${validation.type}".`)
    }
}

const runConfiguredSteps = async (page, steps, targetUrl, results) => {
    for (const step of steps) {
        try {
            for (const [key, value] of Object.entries(step.inputs || {})) {
                const locator = await getInputLocator(page, key)
                await locator.fill(String(value))
            }
            for (const action of step.actions || []) {
                if (action.type !== 'click') {
                    throw new Error(`Unsupported action type "${action.type}".`)
                }
                const locator = await getSelectorLocator(page, action.selector, { clickable: true })
                await locator.click()
            }
            if (step.wait) {
                const locator = await getWaitLocator(page, step.wait)
                await locator.waitFor({
                    state: step.wait.state,
                    timeout: step.wait.timeout ?? 10000
                })
            }
        } catch (error) {
            results.push(formatValidationResult(
                false,
                `Step "${step.name}"`,
                error.message,
                'inputs, actions, and wait completed'
            ))
            break
        }

        for (const validation of step.validations || []) {
            try {
                const result = await validateAssertion(page, validation, targetUrl)
                results.push({
                    ...result,
                    field: `Step "${step.name}": ${result.field}`
                })
            } catch (error) {
                results.push(formatValidationResult(
                    false,
                    `Step "${step.name}": ${validation.type}`,
                    error.message,
                    'validation completed'
                ))
            }
        }
    }
}

export const execute = async ({ path: inputPath, page: pageMetadata, spec = {} }) => {
    const absolutePath = path.resolve(context.paths('$cwd'), inputPath)
    let targetUrl
    let browser
    const validations = []
    let phase = 'page metadata schema'
    try {
        const baseUrl = settings.get('pages.web')
        if (!baseUrl) throw new Error('Set pages.web in .oa/settings before running a navigation page test.')

        const schemasFolder = path.join(context.paths('$oa'), 'schemas')
        const schemaIndexPath = path.join(schemasFolder, 'index.json')
        let schemaPath = path.join(schemasFolder, 'system.navs.schema.json')
        if (fs.existsSync(schemaIndexPath)) {
            const schemaIndex = JSON.parse(fs.readFileSync(schemaIndexPath, 'utf8'))
            const navSchema = schemaIndex.items?.find(item => item.code === 'nav')
            if (navSchema?.path) schemaPath = path.resolve(schemasFolder, navSchema.path)
        }
        if (!fs.existsSync(schemaPath)) schemaPath = path.join(schemasFolder, 'nav.schema.json')
        if (!fs.existsSync(schemaPath)) {
            schemaPath = fileURLToPath(new URL('../../setup/.oa/schemas/nav.schema.json', import.meta.url))
        }
        await validatePageMetadata(pageMetadata, schemaPath)
        validations.push(formatValidationResult(true, 'Page metadata schema', 'valid', 'valid'))

        targetUrl = new URL(pageMetadata.url, `${baseUrl.replace(/\/+$/, '')}/`).toString()
        const { chromium } = await import('playwright')
        browser = await chromium.launch({ headless: true })

        const browserPage = await browser.newPage()
        const calls = new Set()
        const pageErrors = []
        browserPage.on('pageerror', error => pageErrors.push(error.message))
        if (controls(pageMetadata.meta, 'signup')) await mockSignupApi(browserPage, calls)

        phase = 'Page response'
        const response = await browserPage.goto(targetUrl, { waitUntil: 'domcontentloaded' })
        if (!response || response.status() >= 400) {
            throw new Error(`Page request failed for ${targetUrl} (HTTP ${response?.status() ?? 'no response'}).`)
        }
        validations.push(formatValidationResult(true, 'Page response', response.status(), '2xx'))

        phase = 'Page route'
        if (new URL(browserPage.url()).pathname !== new URL(targetUrl).pathname) {
            throw new Error(`Page redirected to ${browserPage.url()} instead of ${targetUrl}.`)
        }
        validations.push(formatValidationResult(true, 'Page route', new URL(browserPage.url()).pathname, new URL(targetUrl).pathname))

        phase = 'Page render'
        await browserPage.locator('body').waitFor({ state: 'visible' })
        await browserPage.locator('body').filter({ hasText: /\S/ }).waitFor({ state: 'visible', timeout: 10000 })
        const bodyText = (await browserPage.locator('body').innerText()).trim()
        if (!bodyText) throw new Error(`Page rendered no visible text at ${targetUrl}.`)
        validations.push(formatValidationResult(true, 'Page render', 'visible text', 'visible text'))

        const steps = spec.request?.steps
        if (Array.isArray(steps)) {
            phase = 'Configured page steps'
            await runConfiguredSteps(browserPage, steps, targetUrl, validations)
        } else if (controls(pageMetadata.meta, 'signup')) {
            phase = 'Signup flow'
            await runSignupFlow(browserPage, pageMetadata)
            validations.push(formatValidationResult(true, 'Signup flow', 'completed', 'completed'))
        }

        if (!Array.isArray(steps) && controls(pageMetadata.meta, 'signup')) {
            const expectedCalls = ['create-session', 'activate-session', 'set-password', 'create-role']
            const missingCalls = expectedCalls.filter(call => !calls.has(call))
            if (missingCalls.length) throw new Error(`Signup flow did not call expected API operations: ${missingCalls.join(', ')}.`)
        }
        validations.push(formatValidationResult(
            pageErrors.length === 0,
            'Browser page errors',
            pageErrors.length ? pageErrors.join('; ') : 'none',
            'none'
        ))

        phase = 'Final page validations'
        for (const validation of spec.validations || []) {
            try {
                validations.push(await validateAssertion(browserPage, validation, targetUrl))
            } catch (error) {
                validations.push(formatValidationResult(false, validation.type, error.message, 'validation completed'))
            }
        }
    } catch (error) {
        const message = error.message?.includes('Executable doesn\'t exist') || error.message?.includes('browserType.launch')
            ? `Unable to launch Playwright Chromium. Install it with "npx playwright install chromium". ${error.message}`
            : error.message
        validations.push(formatValidationResult(false, phase, message, 'successful'))
    } finally {
        if (browser) await browser.close()
    }

    return {
        status: validations.some(validation => validation.result === 'fail') ? 'failing' : 'passing',
        type: 'page',
        path: absolutePath,
        url: targetUrl,
        validations
    }
}
