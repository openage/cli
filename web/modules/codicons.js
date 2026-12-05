const spriteUrl = new URL('../icons/codicons.svg', import.meta.url).href

export const codicon = (name, className = '') => {
    const iconName = String(name || '')
    const classes = String(className || '').split(/\s+/).filter(Boolean)

    if (!/^[a-z0-9-]+$/.test(iconName) || classes.some((value) => !/^[a-zA-Z0-9_-]+$/.test(value))) {
        throw new TypeError('Invalid Codicon name or class.')
    }

    return `<svg class="codicon${classes.length ? ` ${classes.join(' ')}` : ''}" aria-hidden="true"><use href="${spriteUrl}#codicon-${iconName}"></use></svg>`
}
